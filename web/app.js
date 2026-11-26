/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
   If a copy of the MPL was not distributed with this file, You can obtain one at
   https://mozilla.org/MPL/2.0/. SPDX-License-Identifier: MPL-2.0 */

const $ = (id) => document.getElementById(id);
const edge = (window.EDGE_ORIGIN || "http://localhost:8787").replace(/\/$/, "");
const ID_HINT = "استخدم 3 أحرف على الأقل (عربية أو لاتينية) أو بريدًا إلكترونيًا. تتحول المسافات إلى `-`.";

function normalizeId(value) {
  const id = value.trim().replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  if (id.length < 3 || id.length > 64 || !/^[\p{L}\p{N}@._-]+$/u.test(id)) return null;
  return id;
}

let socket = null;
const sentIds = new Set();
let state = {
  userId: localStorage.getItem("1ly.userId") || "",
  peerId: localStorage.getItem("1ly.peerId") || "",
  roomId: localStorage.getItem("1ly.roomId") || "",
};

function setStatus(text, kind = "muted") {
  const el = $("edge-status");
  el.textContent = text;
  el.className = `pill ${kind === "muted" ? "pill-muted" : kind}`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

function appendMessage(message, mine = false) {
  $("messages").querySelector(".bubble.system.empty")?.remove();
  const wrap = document.createElement("div");
  wrap.className = `bubble${mine ? " mine" : ""}`;
  const who = mine ? "أنت" : escapeHtml(message.sender || "الطرف الآخر");
  const time = message.ts ? new Date(message.ts).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" }) : "";
  wrap.innerHTML = `${escapeHtml(message.body)}<span class="meta">${who} · ${time}${message.read_by ? " · مقروء" : ""}</span>`;
  $("messages").appendChild(wrap);
  $("messages").scrollTop = $("messages").scrollHeight;
}

function appendSystem(text, kind = "") {
  const el = document.createElement("div");
  el.className = `bubble system ${kind}`.trim();
  el.textContent = text;
  $("messages").appendChild(el);
}

async function checkHealth() {
  try {
    const res = await fetch(`${edge}/api/health`);
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    setStatus(data.ok ? "الخادم متصل" : "استجابة غير متوقعة", data.ok ? "good" : "bad");
    return true;
  } catch {
    setStatus("الخادم غير متاح", "bad");
    $("setup-error").textContent = "تعذّر الاتصال بالـ Worker. تأكد من تشغيل wrangler dev أو تعديل config.js.";
    return false;
  }
}

async function createRoom(userId, peerId) {
  const res = await fetch(`${edge}/api/rooms`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userId, peerId, kind: "direct" }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "room_create_failed");
  return data.roomId;
}

async function loadHistory() {
  try {
    const res = await fetch(`${edge}/api/rooms/${encodeURIComponent(state.roomId)}/messages?limit=50`);
    if (!res.ok) return;
    const data = await res.json();
    $("messages").innerHTML = "";
    for (const message of data.messages || []) appendMessage(message, message.sender === state.userId);
    if (!data.messages?.length) appendSystem("لا توجد رسائل سابقة. أرسل أول رسالة.", "empty");
  } catch {
    appendSystem("تعذّر تحميل السجل؛ ستبقى الرسائل الجديدة ظاهرة.");
  }
}

function connect() {
  if (socket && socket.readyState < WebSocket.CLOSING) socket.close();

  const wsBase = edge.replace(/^http/, "ws");
  socket = new WebSocket(`${wsBase}/api/rooms/${encodeURIComponent(state.roomId)}/ws`);

  socket.addEventListener("open", () => {
    $("chat-sub").textContent = "متصل · " + state.peerId;
  });

  socket.addEventListener("message", (event) => {
    let frame;
    try { frame = JSON.parse(event.data); } catch { return; }
    if (frame.type === "ready") return;
    if (frame.type === "pong") return;
    if (frame.type === "error") {
      appendSystem("خطأ من الخادم: " + frame.reason);
      return;
    }
    if (frame.type === "message") {
      // The hub echoes to every socket, including the sender. Skip our own
      // optimistic copy so a message is never rendered twice.
      if (frame.id && sentIds.has(frame.id)) return;
      appendMessage(frame, frame.sender === state.userId);
      if (frame.sender !== state.userId && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: "read", id: frame.id, by: state.userId }));
      }
      return;
    }
    if (frame.type === "read") appendSystem(`تمت قراءة الرسالة ${frame.id}`);
  });

  socket.addEventListener("close", () => {
    $("chat-sub").textContent = "انقطع الاتصال — ستتم إعادة المحاولة";
    appendSystem("انقطع الاتصال. أعد فتح المحادثة لإعادة الاتصال.");
  });

  socket.addEventListener("error", () => appendSystem("تعذّر فتح WebSocket."));
}

function showChat() {
  $("setup").classList.add("hidden");
  $("chat").classList.remove("hidden");
  $("chat-title").textContent = `محادثة مع ${state.peerId}`;
  loadHistory();
  connect();
  $("message-input").focus();
}

$("setup-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("setup-error").textContent = "";
  const userId = normalizeId($("user-id").value);
  const peerId = normalizeId($("peer-id").value);
  if (!userId || !peerId) {
    $("setup-error").textContent = ID_HINT;
    return;
  }
  if (userId === peerId) {
    $("setup-error").textContent = "أدخل معرّفك ومعرّف طرف مختلف.";
    return;
  }
  $("connect-btn").disabled = true;
  $("connect-btn").textContent = "جارٍ الفتح…";
  try {
    const roomId = await createRoom(userId, peerId);
    Object.assign(state, { userId, peerId, roomId });
    localStorage.setItem("1ly.userId", userId);
    localStorage.setItem("1ly.peerId", peerId);
    localStorage.setItem("1ly.roomId", roomId);
    showChat();
  } catch (error) {
    const hints = {
      invalid_userId: "معرّفك غير صالح. " + ID_HINT,
      invalid_peerId: "معرّف الطرف الآخر غير صالح. " + ID_HINT,
      room_id_too_long: "المعرّفان طويلان جدًا. استخدم معرّفين أقصر.",
    };
    $("setup-error").textContent = "فشل إنشاء الغرفة: " + (hints[error.message] || error.message);
  } finally {
    $("connect-btn").disabled = false;
    $("connect-btn").textContent = "افتح المحادثة";
  }
});

$("send-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = $("message-input");
  const value = input.value.trim();
  if (!value || !socket || socket.readyState !== WebSocket.OPEN) return;
  const id = crypto.randomUUID();
  sentIds.add(id);
  socket.send(JSON.stringify({ type: "message", id, roomId: state.roomId, sender: state.userId, body: value }));
  appendMessage({ id, body: value, sender: state.userId, ts: Date.now() }, true);
  input.value = "";
});

window.addEventListener("beforeunload", () => socket?.close());

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

$("user-id").value = state.userId;
$("peer-id").value = state.peerId;
checkHealth();
if (state.userId && state.peerId && state.roomId) showChat();
