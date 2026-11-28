/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
   If a copy of the MPL was not distributed with this file, You can obtain one at
   https://mozilla.org/MPL/2.0/. SPDX-License-Identifier: MPL-2.0 */

/** Smoke test for Phase 2: create a room, check presence, buzz, read and history. */
const base = process.env.ONLYLY_ORIGIN || "https://1ly-edge.safealigoog.workers.dev";
const suffix = Date.now().toString(36);
const userId = `فحص_سيف_${suffix}`;
const peerId = `فحص_علي_${suffix}`;

function waitFor(socket, predicate, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.removeEventListener("message", onMessage);
      reject(new Error("timeout waiting for frame"));
    }, timeoutMs);
    function onMessage(event) {
      let frame;
      try { frame = JSON.parse(event.data); } catch { return; }
      if (!predicate(frame)) return;
      clearTimeout(timer);
      socket.removeEventListener("message", onMessage);
      resolve(frame);
    }
    socket.addEventListener("message", onMessage);
  });
}

function openSocket(roomId) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`${base.replace(/^http/, "ws")}/api/rooms/${encodeURIComponent(roomId)}/ws`);
    socket.addEventListener("open", () => resolve(socket), { once: true });
    socket.addEventListener("error", () => reject(new Error("WebSocket failed")), { once: true });
  });
}

const created = await fetch(`${base}/api/rooms`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ userId, peerId, kind: "direct" }),
});
if (!created.ok) throw new Error(`room create failed: ${await created.text()}`);
const { roomId } = await created.json();

const a = await openSocket(roomId);
const b = await openSocket(roomId);
const onlineFromB = waitFor(b, (f) => f.type === "presence" && f.userId === userId && f.state === "online");
a.send(JSON.stringify({ type: "hello", userId }));
await onlineFromB;

const incoming = waitFor(b, (f) => f.type === "message" && f.kind === "buzz");
const id = crypto.randomUUID();
a.send(JSON.stringify({
  type: "message", id, roomId, sender: userId, body: "أرسلتَ نبزة", kind: "buzz",
}));
const message = await incoming;
if (message.id !== id || message.sender !== userId || message.body !== "أرسلتَ نبزة") {
  throw new Error("buzz frame was not relayed intact");
}

const readSeen = waitFor(a, (f) => f.type === "read" && f.id === id);
b.send(JSON.stringify({ type: "read", id, by: peerId }));
await readSeen;

const history = await fetch(`${base}/api/rooms/${encodeURIComponent(roomId)}/messages?limit=10`);
const { messages } = await history.json();
if (!messages.some((m) => m.id === id && m.kind === "buzz")) {
  throw new Error("buzz was not persisted with kind=buzz");
}

const offlineFromB = waitFor(b, (f) => f.type === "presence" && f.userId === userId && f.state === "offline");
a.close();
await offlineFromB;
b.close();

console.log(`PASS phase2 room=${roomId} presence+buzz+read+history+offline`);
