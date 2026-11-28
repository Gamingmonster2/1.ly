/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
   If a copy of the MPL was not distributed with this file, You can obtain one at
   https://mozilla.org/MPL/2.0/. SPDX-License-Identifier: MPL-2.0 */

import { DurableObject } from "cloudflare:workers";
import { corsHeaders, json, normalizeId } from "./http";
import type { ClientFrame, Env, StoredMessage } from "./types";

/**
 * One instance per conversation. Uses the Hibernation WebSocket API so the
 * object sleeps when idle — mandatory under the free-plan duration quota.
 *
 * Message bodies are NOT end-to-end encrypted in Phases 1-5. The UI must say so.
 * In Phase 6 this store becomes a read-only archive behind Synapse.
 */
export class ChatRoom extends DurableObject<Env> {
  private sql: SqlStorage;
  private maxBytes: number;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.maxBytes = Number(env.MAX_MESSAGE_BYTES ?? 4096);

    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS messages (
        id       TEXT PRIMARY KEY,
        sender   TEXT NOT NULL,
        body     TEXT NOT NULL,
        kind     TEXT NOT NULL DEFAULT 'text',
        ts       INTEGER NOT NULL,
        read_by  TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_messages_ts ON messages(ts);
    `);

    // Rooms created during Phase 1 do not have the kind column yet.
    try {
      this.sql.exec("ALTER TABLE messages ADD COLUMN kind TEXT NOT NULL DEFAULT 'text'");
    } catch {
      // Duplicate-column error means the column is already there.
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/messages" && request.method === "GET") {
      const rawLimit = Number(url.searchParams.get("limit") ?? 50);
      const limit = Math.max(1, Math.min(Number.isFinite(rawLimit) ? rawLimit : 50, 100));
      const messages = this.sql
        .exec<StoredMessage>(
          "SELECT id, sender, body, COALESCE(kind, 'text') AS kind, ts, read_by FROM messages ORDER BY ts DESC LIMIT ?",
          limit,
        )
        .toArray()
        .reverse();
      return json({ messages }, 200, this.env.APP_ORIGIN);
    }

    if (url.pathname === "/ws" && request.method === "GET") {
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return new Response(null, {
          status: 426,
          headers: { ...corsHeaders(this.env.APP_ORIGIN), upgrade: "websocket" },
        });
      }

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair) as [WebSocket, WebSocket];

      // Hibernation API — do NOT use server.accept() here.
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({
        roomId: url.searchParams.get("roomId") ?? "unknown",
        joinedAt: Date.now(),
      });
      server.send(JSON.stringify({ type: "ready", ts: Date.now() }));

      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response("Not found", { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== "string") return;

    let frame: ClientFrame;
    try {
      frame = JSON.parse(raw) as ClientFrame;
    } catch {
      ws.send(JSON.stringify({ type: "error", reason: "invalid_json" }));
      return;
    }

    if (frame.type === "ping") {
      ws.send(JSON.stringify({ type: "pong", ts: Date.now() }));
      return;
    }

    if (frame.type === "hello") {
      const userId = normalizeId(String(frame.userId ?? ""));
      if (!userId) {
        ws.send(JSON.stringify({ type: "error", reason: "invalid_userId" }));
        return;
      }
      const attachment = (ws.deserializeAttachment() ?? {}) as Record<string, unknown>;
      ws.serializeAttachment({ ...attachment, userId });
      ws.send(JSON.stringify({ type: "presence:list", users: this.onlineUsers(), ts: Date.now() }));
      this.broadcast({ type: "presence", userId, state: "online", ts: Date.now() });
      return;
    }

    if (frame.type === "read") {
      const id = String(frame.id ?? "").slice(0, 128);
      const by = String(frame.by ?? "anonymous").slice(0, 128);
      if (!id) return;
      this.sql.exec("UPDATE messages SET read_by = ? WHERE id = ? AND read_by IS NULL", by, id);
      this.broadcast({ type: "read", id, by, ts: Date.now() });
      return;
    }

    if (frame.type !== "message") {
      ws.send(JSON.stringify({ type: "error", reason: "unsupported_frame" }));
      return;
    }

    const kind = frame.kind === "buzz" ? "buzz" : "text";
    const body = String(frame.body ?? "").slice(0, kind === "buzz" ? 200 : this.maxBytes);
    if (!body.trim()) return;

    const id = String(frame.id ?? crypto.randomUUID()).slice(0, 128);
    const sender = String(frame.sender ?? "anonymous").slice(0, 128);
    const ts = Date.now();

    this.sql.exec(
      "INSERT OR IGNORE INTO messages (id, sender, body, kind, ts) VALUES (?, ?, ?, ?, ?)",
      id,
      sender,
      body,
      kind,
      ts,
    );

    this.broadcast({ type: "message", id, roomId: frame.roomId, sender, body, kind, ts });
  }

  async webSocketClose(
    ws: WebSocket,
    code: number,
    reason: string,
    _wasClean: boolean,
  ): Promise<void> {
    const attachment = ws.deserializeAttachment() as { userId?: string } | null;
    if (attachment?.userId) {
      this.broadcast({ type: "presence", userId: attachment.userId, state: "offline", ts: Date.now() });
    }
    try {
      if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
        ws.close(code, reason);
      } else {
        ws.close();
      }
    } catch {
      // Already closed by the runtime; nothing to do.
    }
  }

  private onlineUsers(): string[] {
    const users = new Set<string>();
    for (const peer of this.ctx.getWebSockets()) {
      const attachment = peer.deserializeAttachment() as { userId?: string } | null;
      if (attachment?.userId) users.add(attachment.userId);
    }
    return [...users];
  }

  private broadcast(payload: Record<string, unknown>): void {
    const text = JSON.stringify(payload);
    for (const peer of this.ctx.getWebSockets()) {
      try {
        peer.send(text);
      } catch {
        // A dead socket is dropped by the runtime; other peers still get the frame.
      }
    }
  }
}
