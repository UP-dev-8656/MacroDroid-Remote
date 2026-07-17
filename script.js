/* ==========================================================================
   MacroDroid Remote — application logic
   100% client-side. All state lives in localStorage under the "mdr_" prefix.
   No webhook URL is ever hardcoded — every trigger is user-supplied.
   ========================================================================== */

"use strict";

/* ---------------------------------------------------------------------- */
/*  Storage layer                                                          */
/* ---------------------------------------------------------------------- */
const STORE_KEYS = {
  triggers: "mdr_triggers",
  currentTrigger: "mdr_current_trigger",
  commands: "mdr_commands",
  history: "mdr_history",
  termHistory: "mdr_terminal_history",
  settings: "mdr_settings",
  pin: "mdr_pin",
};

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) {
    console.error("Failed to parse localStorage key", key, e);
    return fallback;
  }
}
function saveJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

/* Default quick-command set, per spec */
const DEFAULT_COMMANDS = [
  { label: "Lock", value: "Lock", icon: "fa-lock", color: "#2563EB" },
  { label: "Permanent Lock", value: "Permanent Lock", icon: "fa-lock-open", color: "#2563EB" },
  { label: "Light", value: "Light", icon: "fa-lightbulb", color: "#F59E0B" },
  { label: "Lost Mode", value: "Lost Mode", icon: "fa-map-location-dot", color: "#EF4444" },
  { label: "Touch Block", value: "Touch Block", icon: "fa-hand", color: "#A855F7" },
  { label: "Mute", value: "Mute", icon: "fa-volume-xmark", color: "#5B6579" },
  { label: "Unmute", value: "Unmute", icon: "fa-volume-high", color: "#22C55E" },
  { label: "Beep", value: "Beep", icon: "fa-bell", color: "#F59E0B" },
  { label: "Ring", value: "Ring", icon: "fa-phone-volume", color: "#22C55E" },
  { label: "Vibrate", value: "Vibrate", icon: "fa-mobile-screen-button", color: "#A855F7" },
  { label: "Find Phone", value: "Find Phone", icon: "fa-magnifying-glass-location", color: "#2563EB" },
  { label: "Camera", value: "Camera", icon: "fa-camera", color: "#EC4899" },
  { label: "Flash On", value: "Flash On", icon: "fa-bolt", color: "#F59E0B" },
  { label: "Flash Off", value: "Flash Off", icon: "fa-bolt-lightning", color: "#5B6579" },
  { label: "Volume Up", value: "Volume Up", icon: "fa-volume-high", color: "#22C55E" },
  { label: "Volume Down", value: "Volume Down", icon: "fa-volume-low", color: "#5B6579" },
  { label: "Battery", value: "Battery", icon: "fa-battery-three-quarters", color: "#22C55E" },
  { label: "Location", value: "Location", icon: "fa-location-dot", color: "#2563EB" },
].map((c) => ({ id: uid(), ...c }));

const ICON_CHOICES = [
  "fa-lock","fa-lock-open","fa-lightbulb","fa-map-location-dot","fa-hand","fa-volume-xmark",
  "fa-volume-high","fa-bell","fa-phone-volume","fa-mobile-screen-button","fa-magnifying-glass-location",
  "fa-camera","fa-bolt","fa-bolt-lightning","fa-volume-low","fa-battery-three-quarters","fa-location-dot",
  "fa-wifi","fa-bluetooth","fa-power-off","fa-rotate","fa-gear","fa-shield","fa-key","fa-plane",
  "fa-video","fa-microphone","fa-microphone-slash","fa-alarm-clock","fa-house","fa-car",
];

const DEFAULT_SETTINGS = {
  theme: "dark",
  accent: "#22C55E",
  fontSize: 14,
  animSpeed: 1,          // 0 = fast, 1 = normal, 2 = slow/off
  appLock: false,
  lockTimeout: 0,
};

/* ---------------------------------------------------------------------- */
/*  State                                                                  */
/* ---------------------------------------------------------------------- */
const State = {
  triggers: loadJSON(STORE_KEYS.triggers, []),
  currentTriggerId: loadJSON(STORE_KEYS.currentTrigger, null),
  commands: loadJSON(STORE_KEYS.commands, null) || DEFAULT_COMMANDS,
  history: loadJSON(STORE_KEYS.history, []),
  termHistory: loadJSON(STORE_KEYS.termHistory, []),
  settings: Object.assign({}, DEFAULT_SETTINGS, loadJSON(STORE_KEYS.settings, {})),
  editingCommands: false,
  termHistIndex: -1,
};
if (!loadJSON(STORE_KEYS.commands, null)) saveJSON(STORE_KEYS.commands, State.commands);

function persistTriggers() { saveJSON(STORE_KEYS.triggers, State.triggers); }
function persistCommands() { saveJSON(STORE_KEYS.commands, State.commands); }
function persistHistory() { saveJSON(STORE_KEYS.history, State.history); }
function persistTermHistory() { saveJSON(STORE_KEYS.termHistory, State.termHistory); }
function persistSettings() { saveJSON(STORE_KEYS.settings, State.settings); }

/* ---------------------------------------------------------------------- */
/*  DOM shortcuts                                                          */
/* ---------------------------------------------------------------------- */
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

/* ---------------------------------------------------------------------- */
/*  Toasts                                                                  */
/* ---------------------------------------------------------------------- */
function toast(message, type = "info") {
  const host = $("#toastHost");
  const icon = type === "success" ? "fa-circle-check" : type === "error" ? "fa-circle-xmark" : "fa-circle-info";
  const el = document.createElement("div");
  el.className = `app-toast ${type}`;
  el.innerHTML = `<i class="fa-solid ${icon}"></i><span>${escapeHTML(message)}</span>`;
  host.appendChild(el);
  setTimeout(() => {
    el.classList.add("leaving");
    setTimeout(() => el.remove(), 260);
  }, 2600);
}

function escapeHTML(str) {
  const d = document.createElement("div");
  d.textContent = str ?? "";
  return d.innerHTML;
}

/* ---------------------------------------------------------------------- */
/*  Confirm dialog (reusable)                                              */
/* ---------------------------------------------------------------------- */
let confirmModalInstance;
function confirmDialog({ title, body, okLabel = "Confirm", danger = true }) {
  return new Promise((resolve) => {
    $("#confirmTitle").textContent = title;
    $("#confirmBody").textContent = body;
    const okBtn = $("#confirmOkBtn");
    okBtn.textContent = okLabel;
    okBtn.className = danger ? "btn btn-danger-solid" : "btn btn-accent";

    confirmModalInstance = confirmModalInstance || new bootstrap.Modal("#confirmModal");
    let settled = false;

    const onOk = () => {
      settled = true;
      confirmModalInstance.hide();
      resolve(true);
      cleanup();
    };
    const onHidden = () => {
      if (!settled) resolve(false);
      cleanup();
    };
    function cleanup() {
      okBtn.removeEventListener("click", onOk);
      $("#confirmModal").removeEventListener("hidden.bs.modal", onHidden);
    }
    okBtn.addEventListener("click", onOk);
    $("#confirmModal").addEventListener("hidden.bs.modal", onHidden);
    confirmModalInstance.show();
  });
}

/* ========================================================================
   THEME / SETTINGS APPLICATION
   ======================================================================== */
function applySettingsToDOM() {
  const s = State.settings;
  document.documentElement.setAttribute("data-theme", s.theme);
  document.documentElement.style.setProperty("--accent", s.accent);
  document.documentElement.style.setProperty("--term-font-size", s.fontSize + "px");
  const speedMap = { 0: "0.08s", 1: "0.22s", 2: "0.45s" };
  document.documentElement.style.setProperty("--speed", speedMap[s.animSpeed] ?? "0.22s");

  $("#themeIcon").className = "fa-solid " + (s.theme === "dark" ? "fa-moon" : "fa-sun");
  $$("#themeSeg .seg-btn").forEach((b) => b.classList.toggle("active", b.dataset.val === s.theme));
  $$("#accentSwatches .swatch").forEach((b) => b.classList.toggle("active", b.dataset.color.toLowerCase() === s.accent.toLowerCase()));
  $("#fontSizeRange").value = s.fontSize;
  $("#fontSizeSub").textContent = s.fontSize + "px";
  $("#animSpeedRange").value = s.animSpeed;
  $("#animSpeedSub").textContent = ["Fast", "Normal", "Slow"][s.animSpeed];
  $("#appLockToggle").checked = s.appLock;
  $("#setPinRow").style.display = s.appLock ? "flex" : "none";
  $("#lockTimeoutRow").style.display = s.appLock ? "flex" : "none";
  $("#lockTimeoutSelect").value = String(s.lockTimeout);
}

/* ========================================================================
   NAVIGATION
   ======================================================================== */
function showView(viewId) {
  $$(".view").forEach((v) => v.classList.add("d-none"));
  const v = document.getElementById(viewId);
  if (v) v.classList.remove("d-none");
  $$(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === viewId));
  if (viewId === "triggersView") renderTriggersList();
  if (viewId === "historyView") renderHistoryList();
}

function checkFirstRun() {
  const hasBottomNav = State.triggers.length > 0;
  if (!hasBottomNav) {
    $("#welcomeView").classList.remove("d-none");
    $("#bottomNav").classList.add("d-none");
    ["homeView", "triggersView", "historyView", "settingsView"].forEach((id) => document.getElementById(id).classList.add("d-none"));
  } else {
    $("#welcomeView").classList.add("d-none");
    $("#bottomNav").classList.remove("d-none");
    showView("homeView");
  }
}

/* ========================================================================
   TRIGGERS
   ======================================================================== */
function getCurrentTrigger() {
  return State.triggers.find((t) => t.id === State.currentTriggerId) || null;
}

function updateTopbarTrigger() {
  const t = getCurrentTrigger();
  $("#currentTriggerLabel").textContent = t ? t.name : "No trigger selected";
  const dot = $("#connDot");
  dot.className = "conn-dot" + (t ? " connected" : "");
}

function renderTriggerPicker() {
  const list = $("#triggerPickerList");
  if (State.triggers.length === 0) {
    list.innerHTML = `<div class="empty-state"><i class="fa-solid fa-satellite-dish"></i>No triggers yet. Add one from the Triggers tab.</div>`;
    return;
  }
  list.innerHTML = State.triggers
    .map(
      (t) => `
      <div class="picker-item ${t.id === State.currentTriggerId ? "active" : ""}" data-id="${t.id}">
        <i class="fa-solid fa-satellite-dish"></i>
        <span>${escapeHTML(t.name)}</span>
        ${t.isDefault ? '<span class="default-badge">Default</span>' : ""}
        ${t.id === State.currentTriggerId ? '<i class="fa-solid fa-check check"></i>' : ""}
      </div>`
    )
    .join("");
  $$(".picker-item", list).forEach((el) =>
    el.addEventListener("click", () => {
      State.currentTriggerId = el.dataset.id;
      saveJSON(STORE_KEYS.currentTrigger, State.currentTriggerId);
      updateTopbarTrigger();
      renderTriggerPicker();
      bootstrap.Modal.getInstance($("#triggerPickerModal"))?.hide();
      toast(`Switched to "${getCurrentTrigger().name}"`, "success");
    })
  );
}

function renderTriggersList() {
  const list = $("#triggersList");
  const q = $("#triggerSearch").value.trim().toLowerCase();
  let items = State.triggers.filter((t) => t.name.toLowerCase().includes(q));
  if (list.dataset.sorted === "1") items = items.slice().sort((a, b) => a.name.localeCompare(b.name));

  if (items.length === 0) {
    list.innerHTML = `<div class="empty-state"><i class="fa-solid fa-satellite-dish"></i>${
      State.triggers.length ? "No triggers match your search." : "No triggers yet — tap New to add one."
    }</div>`;
    return;
  }

  list.innerHTML = items
    .map(
      (t) => `
    <div class="trigger-card" data-id="${t.id}">
      <div class="t-icon"><i class="fa-solid fa-satellite-dish"></i></div>
      <div class="t-body">
        <div class="t-name">${escapeHTML(t.name)} ${t.isDefault ? '<span class="default-badge">Default</span>' : ""}</div>
        <div class="t-url">${escapeHTML(t.url)}</div>
      </div>
      <div class="t-actions">
        <button data-act="star" title="Set default"><i class="fa-${t.isDefault ? "solid" : "regular"} fa-star"></i></button>
        <button data-act="dup" title="Duplicate"><i class="fa-regular fa-copy"></i></button>
        <button data-act="edit" title="Edit"><i class="fa-solid fa-pen"></i></button>
        <button data-act="del" title="Delete"><i class="fa-solid fa-trash"></i></button>
      </div>
    </div>`
    )
    .join("");

  $$(".trigger-card", list).forEach((card) => {
    const id = card.dataset.id;
    card.querySelector('[data-act="star"]').addEventListener("click", () => {
      State.triggers.forEach((t) => (t.isDefault = t.id === id ? !t.isDefault : false));
      persistTriggers();
      renderTriggersList();
      toast("Default trigger updated", "success");
    });
    card.querySelector('[data-act="dup"]').addEventListener("click", () => {
      const src = State.triggers.find((t) => t.id === id);
      const copy = { ...src, id: uid(), name: src.name + " (copy)", isDefault: false };
      State.triggers.push(copy);
      persistTriggers();
      renderTriggersList();
      toast("Trigger duplicated", "success");
    });
    card.querySelector('[data-act="edit"]').addEventListener("click", () => openTriggerForm(id));
    card.querySelector('[data-act="del"]').addEventListener("click", async () => {
      const t = State.triggers.find((tr) => tr.id === id);
      const ok = await confirmDialog({ title: "Delete trigger?", body: `"${t.name}" will be removed permanently.` });
      if (!ok) return;
      State.triggers = State.triggers.filter((tr) => tr.id !== id);
      persistTriggers();
      if (State.currentTriggerId === id) {
        State.currentTriggerId = State.triggers[0]?.id || null;
        saveJSON(STORE_KEYS.currentTrigger, State.currentTriggerId);
        updateTopbarTrigger();
      }
      renderTriggersList();
      checkFirstRun();
      toast("Trigger deleted", "success");
    });
  });
}

let triggerFormModal;
function openTriggerForm(id = null) {
  triggerFormModal = triggerFormModal || new bootstrap.Modal("#triggerFormModal");
  const t = id ? State.triggers.find((tr) => tr.id === id) : null;
  $("#triggerFormTitle").textContent = t ? "Edit Trigger" : "New Trigger";
  $("#triggerFormId").value = id || "";
  $("#triggerFormName").value = t ? t.name : "";
  $("#triggerFormUrl").value = t ? t.url : "";
  $("#triggerFormDefault").checked = t ? !!t.isDefault : State.triggers.length === 0;
  triggerFormModal.show();
}

function saveTriggerForm() {
  const id = $("#triggerFormId").value;
  const name = $("#triggerFormName").value.trim();
  const url = $("#triggerFormUrl").value.trim();
  const isDefault = $("#triggerFormDefault").checked;

  if (!name) { toast("Give this trigger a name", "error"); return; }
  if (!/^https?:\/\/.+/i.test(url)) { toast("Enter a valid webhook URL", "error"); return; }

  if (isDefault) State.triggers.forEach((t) => (t.isDefault = false));

  if (id) {
    const t = State.triggers.find((tr) => tr.id === id);
    Object.assign(t, { name, url, isDefault });
  } else {
    const t = { id: uid(), name, url, isDefault };
    State.triggers.push(t);
    if (isDefault || State.triggers.length === 1) {
      State.currentTriggerId = t.id;
      saveJSON(STORE_KEYS.currentTrigger, State.currentTriggerId);
    }
  }
  persistTriggers();
  updateTopbarTrigger();
  renderTriggersList();
  checkFirstRun();
  bootstrap.Modal.getInstance($("#triggerFormModal"))?.hide();
  toast("Trigger saved", "success");
}

function exportTriggersJSON() {
  const blob = new Blob([JSON.stringify(State.triggers, null, 2)], { type: "application/json" });
  downloadBlob(blob, "macrodroid-remote-triggers.json");
  toast("Triggers exported", "success");
}
function importTriggersJSON(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!Array.isArray(data)) throw new Error("Invalid format");
      const imported = data
        .filter((t) => t && t.name && t.url)
        .map((t) => ({ id: uid(), name: String(t.name), url: String(t.url), isDefault: false }));
      State.triggers.push(...imported);
      persistTriggers();
      renderTriggersList();
      checkFirstRun();
      toast(`Imported ${imported.length} trigger(s)`, "success");
    } catch (e) {
      toast("That file isn't valid trigger JSON", "error");
    }
  };
  reader.readAsText(file);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/* ========================================================================
   QUICK COMMANDS
   ======================================================================== */
function renderQuickCommands() {
  const grid = $("#quickCommandsGrid");
  grid.classList.toggle("editing", State.editingCommands);
  grid.innerHTML = State.commands
    .map(
      (c, i) => `
    <button class="cmd-tile" data-id="${c.id}" draggable="${State.editingCommands}" style="border-color:${State.editingCommands ? c.color : ""}">
      <span class="cmd-edit-dot"><i class="fa-solid fa-grip-vertical"></i></span>
      <span class="cmd-icon" style="background:${c.color}"><i class="fa-solid ${c.icon}"></i></span>
      <span class="cmd-label">${escapeHTML(c.label)}</span>
    </button>`
    )
    .join("");

  $$(".cmd-tile", grid).forEach((tile) => {
    const id = tile.dataset.id;
    tile.addEventListener("click", (e) => {
      if (State.editingCommands) {
        openCommandForm(id);
      } else {
        rippleEffect(tile, e);
        const cmd = State.commands.find((c) => c.id === id);
        sendCommand(cmd.value, cmd.label);
      }
    });
    // Drag reorder (desktop) — simple swap on dragover
    tile.addEventListener("dragstart", (e) => e.dataTransfer.setData("text/plain", id));
    tile.addEventListener("dragover", (e) => e.preventDefault());
    tile.addEventListener("drop", (e) => {
      e.preventDefault();
      const draggedId = e.dataTransfer.getData("text/plain");
      reorderCommands(draggedId, id);
    });
  });
}

function reorderCommands(draggedId, targetId) {
  if (draggedId === targetId) return;
  const from = State.commands.findIndex((c) => c.id === draggedId);
  const to = State.commands.findIndex((c) => c.id === targetId);
  if (from === -1 || to === -1) return;
  const [item] = State.commands.splice(from, 1);
  State.commands.splice(to, 0, item);
  persistCommands();
  renderQuickCommands();
}

function rippleEffect(el, evt) {
  const rect = el.getBoundingClientRect();
  const r = document.createElement("span");
  const size = Math.max(rect.width, rect.height);
  r.className = "ripple";
  r.style.width = r.style.height = size + "px";
  const x = (evt.clientX ?? rect.left + rect.width / 2) - rect.left - size / 2;
  const y = (evt.clientY ?? rect.top + rect.height / 2) - rect.top - size / 2;
  r.style.left = x + "px";
  r.style.top = y + "px";
  el.style.position = "relative";
  el.appendChild(r);
  setTimeout(() => r.remove(), 620);
}

let commandFormModal;
function openCommandForm(id = null) {
  commandFormModal = commandFormModal || new bootstrap.Modal("#commandFormModal");
  const c = id ? State.commands.find((x) => x.id === id) : null;
  $("#commandFormTitle").textContent = c ? "Edit Command" : "New Command";
  $("#commandFormId").value = id || "";
  $("#commandFormLabel").value = c ? c.label : "";
  $("#commandFormValue").value = c ? c.value : "";
  $("#deleteCommandBtn").classList.toggle("d-none", !c);

  const iconPicker = $("#iconPicker");
  iconPicker.innerHTML = ICON_CHOICES.map(
    (ic) => `<button type="button" class="icon-opt ${c && c.icon === ic ? "active" : ""}" data-icon="${ic}"><i class="fa-solid ${ic}"></i></button>`
  ).join("");
  iconPicker.dataset.selected = c ? c.icon : ICON_CHOICES[0];
  $$(".icon-opt", iconPicker).forEach((b) =>
    b.addEventListener("click", () => {
      iconPicker.dataset.selected = b.dataset.icon;
      $$(".icon-opt", iconPicker).forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
    })
  );

  const colorRow = $("#commandColorSwatches");
  const selColor = c ? c.color : "#2563EB";
  colorRow.dataset.selected = selColor;
  $$(".swatch", colorRow).forEach((s) => s.classList.toggle("active", s.dataset.color === selColor));
  $$(".swatch", colorRow).forEach((s) =>
    s.addEventListener("click", () => {
      colorRow.dataset.selected = s.dataset.color;
      $$(".swatch", colorRow).forEach((x) => x.classList.remove("active"));
      s.classList.add("active");
    })
  );

  commandFormModal.show();
}

function saveCommandForm() {
  const id = $("#commandFormId").value;
  const label = $("#commandFormLabel").value.trim();
  const value = $("#commandFormValue").value.trim();
  const icon = $("#iconPicker").dataset.selected || "fa-bolt";
  const color = $("#commandColorSwatches").dataset.selected || "#2563EB";

  if (!label) { toast("Give this button a label", "error"); return; }
  if (!value) { toast("Enter the command value to send", "error"); return; }

  if (id) {
    Object.assign(State.commands.find((c) => c.id === id), { label, value, icon, color });
  } else {
    State.commands.push({ id: uid(), label, value, icon, color });
  }
  persistCommands();
  renderQuickCommands();
  commandFormModal.hide();
  toast("Command saved", "success");
}

async function deleteCommandForm() {
  const id = $("#commandFormId").value;
  const ok = await confirmDialog({ title: "Delete button?", body: "This quick command button will be removed." });
  if (!ok) return;
  State.commands = State.commands.filter((c) => c.id !== id);
  persistCommands();
  renderQuickCommands();
  commandFormModal.hide();
  toast("Command deleted", "success");
}

/* ========================================================================
   TERMINAL + SENDING COMMANDS
   ======================================================================== */
function renderTerminalFromHistory() {
  const out = $("#terminalOutput");
  out.innerHTML = "";
  State.termHistory.slice(-100).forEach((entry) => appendTermLine(entry, false));
  out.scrollTop = out.scrollHeight;
  if (State.termHistory.length === 0) {
    out.innerHTML = `<div class="term-line term-hint">// Commands sent will appear here. Try "Lock" or "Beep".</div>`;
  }
}

function appendTermLine(entry, scroll = true) {
  const out = $("#terminalOutput");
  if (out.querySelector(".term-hint")) out.innerHTML = "";
  const time = new Date(entry.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const line = document.createElement("div");
  line.className = "term-line";
  line.innerHTML = `<span class="term-time">${time}</span><span class="term-cmd">${escapeHTML(entry.command)}</span>`;
  out.appendChild(line);

  const statusLine = document.createElement("div");
  statusLine.className = "term-line";
  statusLine.innerHTML = entry.status === "ok"
    ? `<span class="term-time">&nbsp;</span><span class="term-status-ok"><i class="fa-solid fa-check"></i> Sent</span>`
    : `<span class="term-time">&nbsp;</span><span class="term-status-err"><i class="fa-solid fa-xmark"></i> ${escapeHTML(entry.errorMsg || "Failed")}</span>`;
  out.appendChild(statusLine);

  if (scroll) out.scrollTop = out.scrollHeight;
}

async function sendCommand(command, displayLabel = null) {
  const trigger = getCurrentTrigger();
  const label = displayLabel || command;
  const time = Date.now();

  if (!trigger) {
    toast("Select a trigger first", "error");
    const entry = { time, command: label, status: "err", errorMsg: "No trigger selected" };
    State.termHistory.push(entry);
    persistTermHistory();
    appendTermLine(entry);
    logHistory(entry, null);
    return;
  }

  const dot = $("#connDot");
  dot.className = "conn-dot connected";

  let status = "ok", errorMsg = "";
  try {
    const url = trigger.url + (trigger.url.includes("?") ? "&" : "?") + "web_hook_value=" + encodeURIComponent(command);
    await fetch(url, { method: "GET", mode: "no-cors" });
  } catch (err) {
    status = "err";
    errorMsg = "Network error";
    dot.className = "conn-dot error";
    setTimeout(() => (dot.className = "conn-dot connected"), 1500);
  }

  const entry = { time, command: label, status, errorMsg };
  State.termHistory.push(entry);
  if (State.termHistory.length > 300) State.termHistory = State.termHistory.slice(-300);
  persistTermHistory();
  appendTermLine(entry);
  logHistory(entry, trigger.name);

  if (status === "ok") toast(`"${label}" sent`, "success");
  else toast(`"${label}" failed to send`, "error");
}

function logHistory(entry, triggerName) {
  State.history.unshift({
    id: uid(),
    time: entry.time,
    trigger: triggerName || "—",
    command: entry.command,
    status: entry.status,
  });
  if (State.history.length > 500) State.history = State.history.slice(0, 500);
  persistHistory();
}

/* ---- Terminal input handling: Enter to send, Up/Down for history ---- */
function initTerminalInput() {
  const input = $("#terminalInput");
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const val = input.value.trim();
      if (!val) return;
      sendCommand(val);
      input.value = "";
      State.termHistIndex = -1;
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const cmds = State.termHistory.map((h) => h.command);
      if (cmds.length === 0) return;
      State.termHistIndex = State.termHistIndex < 0 ? cmds.length - 1 : Math.max(0, State.termHistIndex - 1);
      input.value = cmds[State.termHistIndex] || "";
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      const cmds = State.termHistory.map((h) => h.command);
      if (State.termHistIndex === -1) return;
      State.termHistIndex = State.termHistIndex + 1;
      if (State.termHistIndex >= cmds.length) {
        State.termHistIndex = -1;
        input.value = "";
      } else {
        input.value = cmds[State.termHistIndex];
      }
    }
  });
}

/* ========================================================================
   HISTORY VIEW
   ======================================================================== */
function renderHistoryList() {
  const list = $("#historyList");
  const q = $("#historySearch").value.trim().toLowerCase();
  const items = State.history.filter(
    (h) => h.command.toLowerCase().includes(q) || h.trigger.toLowerCase().includes(q)
  );
  if (items.length === 0) {
    list.innerHTML = `<div class="empty-state"><i class="fa-solid fa-clock-rotate-left"></i>No history yet.</div>`;
    return;
  }
  list.innerHTML = items
    .map(
      (h) => `
    <div class="history-item" data-id="${h.id}">
      <span class="h-status ${h.status}"></span>
      <div class="h-main">
        <div class="h-cmd">${escapeHTML(h.command)}</div>
        <div class="h-meta">${new Date(h.time).toLocaleString()} · ${escapeHTML(h.trigger)}</div>
      </div>
      <button class="h-del" data-act="del"><i class="fa-solid fa-xmark"></i></button>
    </div>`
    )
    .join("");
  $$(".history-item", list).forEach((row) => {
    row.querySelector('[data-act="del"]').addEventListener("click", () => {
      State.history = State.history.filter((h) => h.id !== row.dataset.id);
      persistHistory();
      renderHistoryList();
    });
  });
}

/* ========================================================================
   SETTINGS ACTIONS
   ======================================================================== */
function initSettingsHandlers() {
  $$("#themeSeg .seg-btn").forEach((btn) =>
    btn.addEventListener("click", () => {
      State.settings.theme = btn.dataset.val;
      persistSettings();
      applySettingsToDOM();
    })
  );
  $("#themeToggle").addEventListener("click", () => {
    State.settings.theme = State.settings.theme === "dark" ? "light" : "dark";
    persistSettings();
    applySettingsToDOM();
  });
  $$("#accentSwatches .swatch").forEach((btn) =>
    btn.addEventListener("click", () => {
      State.settings.accent = btn.dataset.color;
      persistSettings();
      applySettingsToDOM();
    })
  );
  $("#fontSizeRange").addEventListener("input", (e) => {
    State.settings.fontSize = Number(e.target.value);
    persistSettings();
    applySettingsToDOM();
  });
  $("#animSpeedRange").addEventListener("input", (e) => {
    State.settings.animSpeed = Number(e.target.value);
    persistSettings();
    applySettingsToDOM();
  });

  $("#appLockToggle").addEventListener("change", (e) => {
    if (e.target.checked && !loadJSON(STORE_KEYS.pin, null)) {
      e.target.checked = false;
      openSetPinFlow(() => {
        State.settings.appLock = true;
        persistSettings();
        applySettingsToDOM();
      });
      return;
    }
    State.settings.appLock = e.target.checked;
    persistSettings();
    applySettingsToDOM();
  });
  $("#changePinBtn").addEventListener("click", () => openSetPinFlow());
  $("#lockTimeoutSelect").addEventListener("change", (e) => {
    State.settings.lockTimeout = Number(e.target.value);
    persistSettings();
  });

  $("#backupSettingsBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(State.settings, null, 2)], { type: "application/json" });
    downloadBlob(blob, "macrodroid-remote-settings.json");
    toast("Settings backed up", "success");
  });
  $("#restoreSettingsBtn").addEventListener("click", () => $("#restoreSettingsInput").click());
  $("#restoreSettingsInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        State.settings = Object.assign({}, DEFAULT_SETTINGS, data);
        persistSettings();
        applySettingsToDOM();
        toast("Settings restored", "success");
      } catch {
        toast("Invalid settings file", "error");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  });

  $("#clearCacheBtn").addEventListener("click", async () => {
    if ("caches" in window) {
      const names = await caches.keys();
      await Promise.all(names.map((n) => caches.delete(n)));
    }
    toast("Offline cache cleared", "success");
  });

  $("#resetAppBtn").addEventListener("click", async () => {
    const ok = await confirmDialog({ title: "Reset app?", body: "This permanently erases all triggers, buttons, history and settings on this device." });
    if (!ok) return;
    Object.values(STORE_KEYS).forEach((k) => localStorage.removeItem(k));
    location.reload();
  });
}

/* ---- Set / change PIN flow, reused by lock screen settings ---- */
let setPinModal, setPinStageBuffer = "", setPinFirstEntry = null, setPinOnDone = null;
function openSetPinFlow(onDone = null) {
  setPinModal = setPinModal || new bootstrap.Modal("#setPinModal");
  setPinStageBuffer = "";
  setPinFirstEntry = null;
  setPinOnDone = onDone;
  $("#setPinPrompt").textContent = "Enter a new 4-digit PIN";
  updatePinDots("#setPinDots", "");
  setPinModal.show();
}
function initSetPinPad() {
  $("#setPinPad").addEventListener("click", (e) => {
    const btn = e.target.closest(".pin-key");
    if (!btn) return;
    const key = btn.dataset.key;
    if (key === "del") {
      setPinStageBuffer = setPinStageBuffer.slice(0, -1);
    } else if (setPinStageBuffer.length < 4) {
      setPinStageBuffer += key;
    }
    updatePinDots("#setPinDots", setPinStageBuffer);

    if (setPinStageBuffer.length === 4) {
      if (setPinFirstEntry === null) {
        setPinFirstEntry = setPinStageBuffer;
        setPinStageBuffer = "";
        $("#setPinPrompt").textContent = "Confirm your PIN";
        setTimeout(() => updatePinDots("#setPinDots", ""), 150);
      } else {
        if (setPinFirstEntry === setPinStageBuffer) {
          saveJSON(STORE_KEYS.pin, setPinStageBuffer);
          toast("PIN saved", "success");
          setPinModal.hide();
          if (setPinOnDone) setPinOnDone();
        } else {
          $("#setPinPrompt").textContent = "PINs didn't match — try again";
          setPinFirstEntry = null;
          setPinStageBuffer = "";
          setTimeout(() => updatePinDots("#setPinDots", ""), 150);
        }
      }
    }
  });
}
function updatePinDots(sel, buffer) {
  $$(`${sel} .pin-dot`).forEach((dot, i) => dot.classList.toggle("filled", i < buffer.length));
}

/* ========================================================================
   LOCK SCREEN (unlock on app open)
   ======================================================================== */
let unlockBuffer = "";
function initLockScreen() {
  const savedPin = loadJSON(STORE_KEYS.pin, null);
  if (State.settings.appLock && savedPin) {
    $("#lockScreen").classList.remove("d-none");
  }
  $("#pinDots"); // ensure exists
  document.querySelector(".lock-card .pin-pad").addEventListener("click", (e) => {
    const btn = e.target.closest(".pin-key");
    if (!btn) return;
    const key = btn.dataset.key;
    if (key === "del") unlockBuffer = unlockBuffer.slice(0, -1);
    else if (unlockBuffer.length < 4) unlockBuffer += key;
    updatePinDots("#pinDots", unlockBuffer);

    if (unlockBuffer.length === 4) {
      const pin = loadJSON(STORE_KEYS.pin, null);
      if (unlockBuffer === pin) {
        $("#lockScreen").classList.add("d-none");
        unlockBuffer = "";
        resetIdleTimer();
      } else {
        $("#lockMessage").textContent = "Incorrect PIN, try again";
        $("#pinDots").classList.add("shake");
        setTimeout(() => {
          $("#pinDots").classList.remove("shake");
          unlockBuffer = "";
          updatePinDots("#pinDots", "");
        }, 400);
      }
    }
  });
}

let idleTimer = null;
function resetIdleTimer() {
  if (idleTimer) clearTimeout(idleTimer);
  const timeout = State.settings.lockTimeout;
  if (!State.settings.appLock || !timeout) return;
  idleTimer = setTimeout(() => {
    if (loadJSON(STORE_KEYS.pin, null)) {
      $("#lockScreen").classList.remove("d-none");
      $("#lockMessage").textContent = "Enter your PIN to continue";
    }
  }, timeout * 1000);
}
["click", "keydown", "touchstart", "mousemove"].forEach((ev) =>
  document.addEventListener(ev, () => resetIdleTimer(), { passive: true })
);

/* ========================================================================
   INIT
   ======================================================================== */
function initNav() {
  $$(".nav-btn").forEach((btn) =>
    btn.addEventListener("click", () => showView(btn.dataset.view))
  );
}

function initHomeHandlers() {
  $("#addFirstTriggerBtn").addEventListener("click", () => openTriggerForm());
  $("#newTriggerBtn").addEventListener("click", () => openTriggerForm());
  $("#saveTriggerBtn").addEventListener("click", saveTriggerForm);

  $("#editButtonsBtn").addEventListener("click", () => {
    State.editingCommands = !State.editingCommands;
    $("#editButtonsBtn").innerHTML = State.editingCommands
      ? '<i class="fa-solid fa-check"></i> Done'
      : '<i class="fa-solid fa-pen"></i> Edit';
    renderQuickCommands();
  });
  $("#addCommandBtn").addEventListener("click", () => openCommandForm());
  $("#saveCommandBtn").addEventListener("click", saveCommandForm);
  $("#deleteCommandBtn").addEventListener("click", deleteCommandForm);

  $("#clearTerminalBtn").addEventListener("click", async () => {
    const ok = await confirmDialog({ title: "Clear terminal?", body: "This clears the on-screen terminal log (command history is kept separately)." });
    if (!ok) return;
    State.termHistory = [];
    persistTermHistory();
    renderTerminalFromHistory();
  });

  $("#triggerSearch").addEventListener("input", renderTriggersList);
  $("#sortTriggersBtn").addEventListener("click", () => {
    const list = $("#triggersList");
    list.dataset.sorted = list.dataset.sorted === "1" ? "0" : "1";
    $("#sortTriggersBtn").classList.toggle("chip-btn-accent", list.dataset.sorted === "1");
    renderTriggersList();
  });

  $("#importJsonBtn").addEventListener("click", () => $("#importJsonInput").click());
  $("#importJsonInput").addEventListener("change", (e) => {
    if (e.target.files[0]) importTriggersJSON(e.target.files[0]);
    e.target.value = "";
  });
  $("#exportJsonBtn").addEventListener("click", exportTriggersJSON);
  $("#clearAllTriggersBtn").addEventListener("click", async () => {
    const ok = await confirmDialog({ title: "Clear all triggers?", body: "Every saved trigger will be permanently deleted." });
    if (!ok) return;
    State.triggers = [];
    State.currentTriggerId = null;
    persistTriggers();
    saveJSON(STORE_KEYS.currentTrigger, null);
    updateTopbarTrigger();
    renderTriggersList();
    checkFirstRun();
    toast("All triggers cleared", "success");
  });

  $("#historySearch").addEventListener("input", renderHistoryList);
  $("#clearHistoryBtn").addEventListener("click", async () => {
    const ok = await confirmDialog({ title: "Delete history?", body: "This clears the entire command history log." });
    if (!ok) return;
    State.history = [];
    persistHistory();
    renderHistoryList();
  });
  $("#exportHistoryBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(State.history, null, 2)], { type: "application/json" });
    downloadBlob(blob, "macrodroid-remote-history.json");
    toast("History exported", "success");
  });
}

function init() {
  applySettingsToDOM();
  initLockScreen();
  initNav();
  initHomeHandlers();
  initSettingsHandlers();
  initSetPinPad();
  initTerminalInput();

  updateTopbarTrigger();
  renderQuickCommands();
  renderTerminalFromHistory();
  renderTriggersList();
  renderHistoryList();
  checkFirstRun();

  $("#triggerPickerModal").addEventListener("show.bs.modal", renderTriggerPicker);
  resetIdleTimer();

  // Register service worker for offline support (works when served over http/https)
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    navigator.serviceWorker.register("service-worker.js").catch(() => {
      /* Silently ignore — app still works fully without SW when opened via file:// */
    });
  }
}

document.addEventListener("DOMContentLoaded", init);
