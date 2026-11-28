/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
   If a copy of the MPL was not distributed with this file, You can obtain one at
   https://mozilla.org/MPL/2.0/. SPDX-License-Identifier: MPL-2.0 */

import { ChatRoom } from "./ChatRoom";
import { json, normalizeId, preflight, safeRoomId } from "./http";
import type { Env } from "./types";

export { ChatRoom };

async function body(request: Request): Promise<Record<string, unknown>> {
  try {
    const value = (await request.json()) as unknown;
    if (value && typeof value === "object") return value as Record<string, unknown>;
  } catch {
    // fall through
  }
  return {};
}

function text(value: unknown, max = 128): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function roomStub(env: Env, roomId: string): DurableObjectStub {
  return env.ROOMS.get(env.ROOMS.idFromName(roomId));
}

/** URL.pathname is percent-encoded, so decode before validating a Unicode ID. */
function roomIdFromPath(raw: string): string | null {
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  return safeRoomId(decoded);
}

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    const origin = env.APP_ORIGIN || "*";
    const url = new URL(request.url);

    if (request.method === "OPTIONS") return preflight(origin);

    if (url.pathname === "/api/health") {
      return json({ ok: true, service: "1ly-edge", ts: Date.now() }, 200, origin);
    }

    if (url.pathname === "/api/config") {
      return json(
        {
          appOrigin: origin,
          capabilities: {
            text: true,
            persistence: true,
            pwa: true,
            presence: true,
            buzz: true,
            push: false,
            calls: false,
            files: false,
            e2ee: false,
            federation: false,
          },
          phase: "2",
        },
        200,
        origin,
      );
    }

    if (url.pathname === "/api/rooms" && request.method === "POST") {
      const input = await body(request);
      const userId = normalizeId(text(input.userId) ?? "");
      const peerId = normalizeId(text(input.peerId) ?? "");
      const kind = input.kind === "group" ? "group" : "direct";

      if (!userId) return json({ error: "invalid_userId" }, 400, origin);
      if (kind === "direct" && !peerId) return json({ error: "invalid_peerId" }, 400, origin);

      const roomId =
        kind === "direct"
          ? `dm_${[userId, peerId!].sort().join("_")}`
          : `grp_${crypto.randomUUID()}`;
      if (!safeRoomId(roomId)) return json({ error: "room_id_too_long" }, 400, origin);

      const now = Date.now();
      const title = text(input.title, 120) ?? null;
      await env.DB.prepare(
        "INSERT OR IGNORE INTO rooms (id, kind, title, created_by, created_at) VALUES (?, ?, ?, ?, ?)",
      )
        .bind(roomId, kind, title, userId, now)
        .run();

      await env.DB.prepare(
        "INSERT OR IGNORE INTO room_members (room_id, user_id, joined_at) VALUES (?, ?, ?)",
      )
        .bind(roomId, userId, now)
        .run();

      if (kind === "direct") {
        await env.DB.prepare(
          "INSERT OR IGNORE INTO room_members (room_id, user_id, joined_at) VALUES (?, ?, ?)",
        )
          .bind(roomId, peerId!, now)
          .run();
      }

      return json({ roomId, kind }, 201, origin);
    }

    const wsMatch = url.pathname.match(/^\/api\/rooms\/([^/]+)\/ws$/);
    if (wsMatch && request.method === "GET") {
      const roomId = roomIdFromPath(wsMatch[1]);
      if (!roomId) return json({ error: "invalid_roomId" }, 400, origin);
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return new Response(null, { status: 426, headers: { upgrade: "websocket" } });
      }
      // Validate in the Worker so bad upgrades never reach (and bill) the DO.
      const forwarded = new Request(`https://room/ws?roomId=${encodeURIComponent(roomId)}`, request);
      return roomStub(env, roomId).fetch(forwarded);
    }

    const messagesMatch = url.pathname.match(/^\/api\/rooms\/([^/]+)\/messages$/);
    if (messagesMatch && request.method === "GET") {
      const roomId = roomIdFromPath(messagesMatch[1]);
      if (!roomId) return json({ error: "invalid_roomId" }, 400, origin);
      const limit = url.searchParams.get("limit") ?? "50";
      return roomStub(env, roomId).fetch(`https://room/messages?limit=${encodeURIComponent(limit)}`);
    }

    if (url.pathname === "/api/push/register" && request.method === "POST") {
      const input = await body(request);
      const userId = normalizeId(text(input.userId) ?? "");
      const token = text(input.token, 512);
      const platform = input.platform === "android" ? "android" : "web";
      if (!userId || !token) return json({ error: "invalid_payload" }, 400, origin);
      await env.DB.prepare(
        "INSERT INTO push_tokens (user_id, token, platform, updated_at) VALUES (?, ?, ?, ?) \
         ON CONFLICT(user_id, token) DO UPDATE SET platform = excluded.platform, updated_at = excluded.updated_at",
      )
        .bind(userId, token, platform, Date.now())
        .run();
      return json({ ok: true }, 200, origin);
    }

    if (url.pathname === "/api/turn" && request.method === "GET") {
      return json(
        {
          error: "not_implemented",
          note: "Cloudflare Realtime TURN credentials are added in Phase 4.",
        },
        501,
        origin,
      );
    }

    return json({ error: "not_found" }, 404, origin);
  },
} satisfies ExportedHandler<Env>;
