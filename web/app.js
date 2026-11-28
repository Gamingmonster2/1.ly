/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
   If a copy of the MPL was not distributed with this file, You can obtain one at
   https://mozilla.org/MPL/2.0/. SPDX-License-Identifier: MPL-2.0 */

const $ = (id) => document.getElementById(id);
const edge = (window.EDGE_ORIGIN || window.location.origin).replace(/\/$/, "");
const ID_HINT = "استخدم 3 أحرف على الأقل (عربية أو لاتينية) أو بريدًا إلكترونيًا. تتحول المسافات إلى `-`.";
const CONTACTS_KEY = "1ly.contacts";

function normalizeId(value) {
  const id = String(value ?? "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  if (id.length < 3 || id.length > 64 || !/^[\p{L}\p{N}@._-]+$/u.test(id)) return null;
  return id;
}

let socket = null;
let reconnectTimer = null;
let reconnectAttempts = 0;
let shouldReconnect = false;
let deferredInstallPrompt = null;
let toastTimer = null;
let onlineUsers = new Set();
const sentIds = new Set();

const state = {
  userId: localStorage.getItem("1ly.userId") || "",
  peerId: localStorage.getItem("1ly.peerId") || "",
  roomId: localStorage.getItem("1ly.roomId") || "",
  contacts: [],
};

function setStatus(text, kind = "muted") {
  const el = $("edge-status");
  el.textContent = text;
  el.className = `pill ${kind === "muted" ? "pill-muted" : kind}`;
}

function toast(text) {
  const el = $("toast");
  el.textContent = text;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 2400);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

function appendMessage(message, mine = false, silent = false) {
  $("messages").querySelector(".bubble.system.empty")?.remove();
  const kind = message.kind === "buzz" ? "buzz" : "text";
  const wrap = document.createElement("div");
  wrap.className = `bubble${mine ? " mine" : ""}${kind === "buzz" ? " buzz" : ""}`;
  if (message.id) wrap.dataset.id = message.id;

  const who = mine ? "أنت" : escapeHtml(message.sender || "الطرف الآخر");
  const time = message.ts
    ? new Date(message.ts).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" })
    : "";
  const read = message.read_by ? " · مقروء" : "";
  wrap.innerHTML = `${escapeHtml(message.body)}<span class="meta">${who} · ${time}${read}</span>`;
  $("messages").appendChild(wrap);
  $("messages").scrollTop = $("messages").scrollHeight;

  if (kind === "buzz" && !mine && !silent && navigator.vibrate) navigator.vibrate([120, 60, 120]);
}

function appendSystem(text, kind = "") {
  const el = document.createElement("div");
  el.className = `bubble system ${kind}`.trim();
  el.textContent = text;
  $("messages").appendChild(el);
  $("messages").scrollTop = $("messages").scrollHeight;
}

function markRead(id) {
  const bubble = Array.from($("messages").querySelectorAll(".bubble[data-id]"))
    .find((el) => el.dataset.id === id);
  const meta = bubble?.querySelector(".meta");
  if (meta && !meta.textContent.includes("مقروء")) meta.textContent += " · مقروء";
}

function updatePresence() {
  const connected = socket?.readyState === WebSocket.OPEN;
  const online = onlineUsers.has(state.peerId);
  const link = connected ? "متصل بالخادم" : "انقطع الاتصال — إعادة المحاولة";
  $("chat-sub").textContent = `${link} · ${state.peerId}${online ? " · متصل الآن" : " · غير متصل"}`;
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
    $("setup-error").textContent = "تعذّر الاتصال بالـ Worker. تأكد من اتصال الإنترنت أو من تشغيل wrangler dev.";
    return false;
  }
}

async function checkConfig() {
  try {
    const res = await fetch(`${edge}/api/config`);
    if (!res.ok) return;
    const data = await res.json();
    for (const [feature, enabled] of Object.entries(data.capabilities || {})) {
      document.querySelector(`[data-feature="${feature}"]`)?.classList.toggle("on", Boolean(enabled));
    }
  } catch {
    // Health check already reports the network problem.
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

async function loadHistory(silent = true) {
  try {
    const res = await fetch(`${edge}/api/rooms/${encodeURIComponent(state.roomId)}/messages?limit=50`);
    if (!res.ok) return;
    const data = await res.json();
    $("messages").innerHTML = "";
    for (const message of data.messages || []) {
      appendMessage(message, message.sender === state.userId, silent);
    }
    if (!data.messages?.length) appendSystem("لا توجد رسائل سابقة. أرسل أول رسالة.", "empty");
  } catch {
    appendSystem("تعذّر تحميل السجل؛ ستبقى الرسائل الجديدة ظاهرة.");
  }
}

function connect() {
  if (!state.roomId || !state.userId) return;
  shouldReconnect = true;
  clearTimeout(reconnectTimer);
  if (socket && socket.readyState < WebSocket.CLOSING) {
    const previous = socket;
    shouldReconnect = false;
    previous.close();
    shouldReconnect = true;
  }

  const wsBase = edge.replace(/^http/, "ws");
  socket = new WebSocket(`${wsBase}/api/rooms/${encodeURIComponent(state.roomId)}/ws`);

  socket.addEventListener("open", () => {
    const wasReconnect = reconnectAttempts > 0;
    reconnectAttempts = 0;
    socket?.send(JSON.stringify({ type: "hello", userId: state.userId }));
    updatePresence();
    if (wasReconnect) loadHistory();
  });

  socket.addEventListener("message", (event) => {
    let frame;
    try { frame = JSON.parse(event.data); } catch { return; }
    if (frame.type === "ready" || frame.type === "pong") return;

    if (frame.type === "error") {
      appendSystem("خطأ من الخادم: " + frame.reason);
      return;
    }

    if (frame.type === "presence:list") {
      onlineUsers = new Set((frame.users || []).filter((id) => typeof id === "string"));
      updatePresence();
      return;
    }

    if (frame.type === "presence") {
      if (frame.state === "online") onlineUsers.add(frame.userId);
      else onlineUsers.delete(frame.userId);
      updatePresence();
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

    if (frame.type === "read") markRead(frame.id);
  });

  socket.addEventListener("close", () => {
    updatePresence();
    if (!shouldReconnect || $("chat").classList.contains("hidden")) return;
    if (reconnectAttempts === 0) appendSystem("انقطع الاتصال. ستتم إعادة المحاولة تلقائيًا.");
    const delay = Math.min(15000, 1000 * 2 ** reconnectAttempts);
    reconnectAttempts += 1;
    reconnectTimer = setTimeout(() => {
      if (shouldReconnect && !$("chat").classList.contains("hidden")) connect();
    }, delay);
  });

  socket.addEventListener("error", () => appendSystem("تعذّر فتح WebSocket."));
}

function showChat() {
  if (!state.roomId) return;
  shouldReconnect = true;
  $("setup").classList.add("hidden");
  $("chat").classList.remove("hidden");
  $("chat-title").textContent = `محادثة مع ${state.peerId}`;
  onlineUsers.clear();
  updatePresence();
  loadHistory();
  connect();
  $("message-input").focus();
}

function startNewChat() {
  shouldReconnect = false;
  clearTimeout(reconnectTimer);
  socket?.close();
  socket = null;
  onlineUsers.clear();
  $("chat").classList.add("hidden");
  $("setup").classList.remove("hidden");
  $("setup-error").textContent = "";
  $("user-id").value = state.userId;
  $("peer-id").value = "";
  history.replaceState(null, "", location.pathname);
  $("user-id").focus();
}

function loadContacts() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CONTACTS_KEY) || "[]");
    state.contacts = Array.isArray(parsed)
      ? parsed.filter((item) => item?.userId && item?.peerId && item?.roomId).slice(0, 20)
      : [];
  } catch {
    state.contacts = [];
  }
}

function saveContact() {
  const existing = state.contacts.find((item) => item.roomId === state.roomId);
  if (existing) {
    existing.peerId = state.peerId;
    existing.userId = state.userId;
    existing.ts = Date.now();
  } else {
    state.contacts.unshift({
      userId: state.userId,
      peerId: state.peerId,
      roomId: state.roomId,
      ts: Date.now(),
    });
  }
  state.contacts = state.contacts.slice(0, 20);
  localStorage.setItem(CONTACTS_KEY, JSON.stringify(state.contacts));
  renderContacts();
}

function renderContacts() {
  const box = $("contacts");
  box.innerHTML = "";
  $("clear-contacts").hidden = state.contacts.length === 0;
  for (const contact of state.contacts) {
    const wrap = document.createElement("div");
    wrap.className = "contact";

    const open = document.createElement("button");
    open.type = "button";
    open.className = "contact-main";
    open.textContent = contact.peerId;
    open.title = `${contact.peerId} · ${contact.roomId}`;
    open.addEventListener("click", () => {
      Object.assign(state, {
        userId: state.userId || contact.userId,
        peerId: contact.peerId,
        roomId: contact.roomId,
      });
      localStorage.setItem("1ly.userId", state.userId);
      localStorage.setItem("1ly.peerId", state.peerId);
      localStorage.setItem("1ly.roomId", state.roomId);
      showChat();
    });

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "contact-remove";
    remove.textContent = "×";
    remove.title = "حذف من القائمة";
    remove.setAttribute("aria-label", `حذف ${contact.peerId}`);
    remove.addEventListener("click", () => {
      state.contacts = state.contacts.filter((item) => item.roomId !== contact.roomId);
      localStorage.setItem(CONTACTS_KEY, JSON.stringify(state.contacts));
      renderContacts();
    });

    wrap.append(open, remove);
    box.appendChild(wrap);
  }
}

async function copyText(value) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const input = document.createElement("textarea");
  input.value = value;
  input.style.position = "fixed";
  input.style.opacity = "0";
  document.body.appendChild(input);
  input.select();
  document.execCommand("copy");
  input.remove();
}

function setupInstallPrompt() {
  const button = $("install-btn");
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (standalone) {
    button.textContent = "مثبّت بالفعل";
    button.disabled = true;
    button.classList.remove("hidden");
    return;
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    button.classList.remove("hidden");
  });

  button.addEventListener("click", async () => {
    if (!deferredInstallPrompt) {
      toast("استخدم زر تثبيت التطبيق من قائمة المتصفح.");
      return;
    }
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    button.classList.add("hidden");
  });

  window.addEventListener("appinstalled", () => {
    button.textContent = "مثبّت";
    button.disabled = true;
    button.classList.remove("hidden");
  });
}

$("clear-contacts").addEventListener("click", () => {
  state.contacts = [];
  localStorage.removeItem(CONTACTS_KEY);
  renderContacts();
});

$("new-chat").addEventListener("click", startNewChat);

$("buzz-btn").addEventListener("click", () => {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  const id = crypto.randomUUID();
  const body = "أرسلتَ نبزة";
  sentIds.add(id);
  socket.send(JSON.stringify({
    type: "message", id, roomId: state.roomId, sender: state.userId, body, kind: "buzz",
  }));
  appendMessage({ id, body, sender: state.userId, ts: Date.now(), kind: "buzz" }, true, true);
  toast("أُرسلت النبزة");
});

$("copy-invite").addEventListener("click", async () => {
  const link = `${location.origin}${location.pathname}?p=${encodeURIComponent(state.userId)}`;
  try {
    if (navigator.share) {
      await navigator.share({
        title: "1.ly",
        text: "افتح الرابط وأدخل معرّفك لفتح المحادثة.",
        url: link,
      });
    } else {
      await copyText(link);
      toast("نُسخ رابط الدعوة");
    }
  } catch (error) {
    if (error?.name !== "AbortError") toast("تعذّر نسخ الرابط");
  }
});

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
    history.replaceState(
      null,
      "",
      `${location.pathname}?u=${encodeURIComponent(userId)}&p=${encodeURIComponent(peerId)}`,
    );
    saveContact();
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
  socket.send(JSON.stringify({
    type: "message", id, roomId: state.roomId, sender: state.userId, body: value, kind: "text",
  }));
  appendMessage({ id, body: value, sender: state.userId, ts: Date.now(), kind: "text" }, true, true);
  input.value = "";
});

window.addEventListener("beforeunload", () => {
  shouldReconnect = false;
  clearTimeout(reconnectTimer);
  socket?.close();
});

window.addEventListener("offline", () => setStatus("لا يوجد اتصال إنترنت", "bad"));
window.addEventListener("online", () => checkHealth());

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !$("chat").classList.contains("hidden")) {
    if (!socket || socket.readyState === WebSocket.CLOSED) connect();
  }
});

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

loadContacts();
renderContacts();
$("user-id").value = state.userId;
$("peer-id").value = state.peerId;
setupInstallPrompt();
checkHealth();
checkConfig();

const params = new URLSearchParams(location.search);
if (params.get("new") === "1") {
  startNewChat();
} else {
  const urlUserId = normalizeId(params.get("u") || "");
  const urlPeerId = normalizeId(params.get("p") || "");
  if (urlUserId) {
    state.userId = urlUserId;
    localStorage.setItem("1ly.userId", urlUserId);
    $("user-id").value = urlUserId;
  }
  if (urlPeerId) $("peer-id").value = urlPeerId;

  if (urlUserId && urlPeerId && urlUserId !== urlPeerId) {
    $("connect-btn").disabled = true;
    $("connect-btn").textContent = "جارٍ الفتح…";
    createRoom(urlUserId, urlPeerId)
      .then((roomId) => {
        Object.assign(state, { userId: urlUserId, peerId: urlPeerId, roomId });
        localStorage.setItem("1ly.peerId", urlPeerId);
        localStorage.setItem("1ly.roomId", roomId);
        saveContact();
        showChat();
      })
      .catch((error) => {
        $("setup-error").textContent = "تعذّر فتح الرابط: " + error.message;
      })
      .finally(() => {
        $("connect-btn").disabled = false;
        $("connect-btn").textContent = "افتح المحادثة";
      });
  } else if (state.userId && state.peerId && state.roomId) {
    showChat();
  }
}
