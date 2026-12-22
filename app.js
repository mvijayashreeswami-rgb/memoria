const STICKERS = [
  "A little memory", "Never forget this", "Dear future me", "One for the archives",
  "Currently obsessed", "A special day", "Just because", "A moment worth keeping"
];
const PROMPTS = [
  "What small detail from today deserves to survive ten years?",
  "Which version of yourself are you slowly outgrowing?",
  "Describe a quiet moment that felt unexpectedly heavy or warm.",
  "What would you tell yourself on a day you wanted to give up?",
  "What song, scent, or light defines this week?"
];
const QUOTES = [
  "“Memory is the diary that we all carry about with us.”",
  "“One day you will thank yourself for keeping the quiet moments.”",
  "“We do not remember days; we remember moments.”",
  "“Everything we love leaves an echo.”"
];

let records = [];
let prefs = { name: "Archivist", theme: "dark", accent: "#c8a263", fontSize: 15, autoLockMin: 10, avatar: "" };
let activeView = "home";
let mediaRecorder = null;
let recordedChunks = [];
let inactivityTimer = null;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const byType = (t) => records.filter((r) => r.type === t).sort((a, b) => new Date(b.date || b.updatedAt) - new Date(a.date || a.updatedAt));

function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 2200);
}

function fileToDataUrl(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });
}

function applyPrefs() {
  document.documentElement.setAttribute("data-theme", prefs.theme || "dark");
  document.documentElement.style.setProperty("--accent", prefs.accent || "#c8a263");
  document.documentElement.style.setProperty("--base-size", `${prefs.fontSize || 15}px`);
  $("sidebarName").textContent = prefs.name || "Archivist";
  if (prefs.avatar) $("sidebarAvatar").src = prefs.avatar;
  else $("sidebarAvatar").removeAttribute("src");
}

function resetInactivity() {
  clearTimeout(inactivityTimer);
  const mins = Number(prefs.autoLockMin || 10);
  if (mins > 0 && MemoriaVault.isUnlocked()) {
    inactivityTimer = setTimeout(() => lockApp("Locked after inactivity."), mins * 60000);
  }
}

["click", "keydown", "mousemove", "touchstart"].forEach((ev) => document.addEventListener(ev, resetInactivity));

async function saveAndRefresh(type, data, msg = "Saved to vault") {
  const saved = await MemoriaVault.saveRecord(type, data);
  const i = records.findIndex((r) => r.id === saved.id);
  if (i >= 0) records[i] = saved;
  else records.push(saved);
  toast(msg);
  renderView();
}

async function removeAndRefresh(id) {
  await MemoriaVault.deleteRecord(id);
  records = records.filter((r) => r.id !== id);
  toast("Removed");
  renderView();
}

async function openLockGate() {
  const exists = await MemoriaVault.hasVault();
  $("openingScreen").classList.add("hidden");
  $("lockScreen").classList.remove("hidden");
  $("lockError").textContent = "";
  $("lockPassInput").value = "";
  $("lockConfirmInput").value = "";
  if (!exists) {
    $("lockModeLabel").textContent = "FIRST-TIME SEAL";
    $("lockHeading").textContent = "Create Your Passphrase";
    $("lockConfirmInput").classList.remove("hidden");
    $("lockSubmitBtn").textContent = "Seal & Enter Vault";
  } else {
    $("lockModeLabel").textContent = "ARCHIVE SEALED";
    $("lockHeading").textContent = "Enter Your Passphrase";
    $("lockConfirmInput").classList.add("hidden");
    $("lockSubmitBtn").textContent = "Unlock Archive";
  }
}

function lockApp(msg) {
  MemoriaVault.lock();
  records = [];
  $("appShell").classList.add("hidden");
  openLockGate();
  if (msg) toast(msg);
}

$("enterWorldBtn").onclick = openLockGate;
$("manualLockBtn").onclick = () => lockApp("Archive locked");
$("mobileLockBtn").onclick = () => lockApp("Archive locked");

$("lockSubmitBtn").onclick = async () => {
  const pass = $("lockPassInput").value;
  const exists = await MemoriaVault.hasVault();
  if (!exists) {
    const confirm = $("lockConfirmInput").value;
    if (pass.length < 6) { $("lockError").textContent = "Use at least 6 characters."; return; }
    if (pass !== confirm) { $("lockError").textContent = "Passphrases do not match."; return; }
    await MemoriaVault.setup(pass);
  } else {
    const ok = await MemoriaVault.unlock(pass);
    if (!ok) { $("lockError").textContent = "Incorrect passphrase."; return; }
  }
  records = await MemoriaVault.loadAllRecords();
  const savedPrefs = records.find((r) => r.type === "prefs");
  if (savedPrefs) prefs = { ...prefs, ...savedPrefs };
  applyPrefs();
  $("lockScreen").classList.add("hidden");
  $("appShell").classList.remove("hidden");
  resetInactivity();
  renderView();
};

// Navigation
document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
  btn.onclick = () => {
    activeView = btn.dataset.view;
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    $("sidebar").classList.remove("open");
    renderView();
  };
});
$("collapseSidebarBtn").onclick = () => $("sidebar").classList.toggle("collapsed");
$("mobileMenuBtn").onclick = () => $("sidebar").classList.toggle("open");

// Universal Search
$("globalSearchInput").oninput = (e) => {
  const q = e.target.value.trim().toLowerCase();
  const panel = $("searchResultsPanel");
  if (!q) { panel.classList.add("hidden"); return; }
  const hits = records.filter((r) => r.type !== "prefs" && JSON.stringify(r).toLowerCase().includes(q));
  panel.classList.remove("hidden");
  $("searchResultsList").innerHTML = hits.length
    ? hits.slice(0, 20).map((h) => `
      <div class="row-between" style="padding:8px;border-bottom:1px solid var(--border);">
        <div>
          <span class="badge">${esc(h.type)}</span>
          <strong style="margin-left:8px;">${esc(h.title || h.text || h.song || h.prediction || "Entry")}</strong>
        </div>
        <button class="btn-ghost tiny" onclick="jumpTo('${esc(h.type)}')">Open</button>
      </div>`).join("")
    : `<p class="muted small">No matches in your archive.</p>`;
};
$("closeSearchBtn").onclick = () => { $("globalSearchInput").value = ""; $("searchResultsPanel").classList.add("hidden"); };
window.jumpTo = (type) => {
  const map = { letter: "letters", keepsake: "gallery", little: "little", voice: "voice", version: "versions", dream: "dreams", prediction: "future", portrait: "portrait", world: "world", milestone: "milestones", memory: "archive", echo: "echoes" };
  activeView = map[type] || "home";
  $("searchResultsPanel").classList.add("hidden");
  renderView();
};

function renderCalendar() {
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth(), today = now.getDate();
  const first = new Date(y, m, 1).getDay();
  const days = new Date(y, m + 1, 0).getDate();
  let html = ["S","M","T","W","T","F","S"].map((d) => `<div class="tiny muted">${d}</div>`).join("");
  for (let i = 0; i < first; i++) html += `<div></div>`;
  for (let d = 1; d <= days; d++) html += `<div class="cal-day ${d === today ? "today" : ""}">${d}</div>`;
  return `<div class="cal-grid">${html}</div>`;
}

function stickerPickerHtml() {
  return `<div class="row">${STICKERS.map((s) => `<label class="sticker"><input type="checkbox" name="stickerPick" value="${esc(s)}" hidden />${esc(s)}</label>`).join("")}</div>`;
}

function getPickedStickers(form) {
  return [...form.querySelectorAll('input[name="stickerPick"]:checked')].map((x) => x.value);
}

function renderView() {
  const c = $("viewContainer");
  if (activeView === "home") return renderHome(c);
  if (activeView === "letters") return renderLetters(c);
  if (activeView === "gallery") return renderGallery(c);
  if (activeView === "little") return renderLittle(c);
  if (activeView === "voice") return renderVoice(c);
  if (activeView === "versions") return renderVersions(c);
  if (activeView === "dreams") return renderDreams(c);
  if (activeView === "future") return renderFuture(c);
  if (activeView === "portrait") return renderPortrait(c);
  if (activeView === "world") return renderWorld(c);
  if (activeView === "milestones") return renderMilestones(c);
  if (activeView === "archive") return renderArchive(c);
  if (activeView === "echoes") return renderEchoes(c);
  if (activeView === "settings") return renderSettings(c);
}

function renderHome(c) {
  const now = new Date();
  const memories = byType("memory").concat(byType("keepsake"), byType("little"));
  const randMem = memories.length ? memories[Math.floor(Math.random() * memories.length)] : null;
  const echoes = byType("echo");
  const featured = echoes[0] || null;
  c.innerHTML = `
    <div class="page-header">
      <div>
        <p class="eyebrow">${now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</p>
        <h2 class="serif-h2">Welcome back, ${esc(prefs.name)}.</h2>
        <p class="muted small">${QUOTES[Math.floor(Math.random() * QUOTES.length)]}</p>
      </div>
      <div class="row">
        <button class="btn-ghost" onclick="jumpTo('letter')">+ Letter</button>
        <button class="btn-ghost" onclick="jumpTo('little')">+ Little Thing</button>
        <button class="btn-solid" onclick="jumpTo('memory')">+ Memory</button>
      </div>
    </div>
    <div class="grid-4" style="margin-bottom:16px;">
      <div class="card"><p class="eyebrow">Entries</p><p class="serif-h2">${records.filter((r) => r.type !== "prefs").length}</p></div>
      <div class="card"><p class="eyebrow">Memories</p><p class="serif-h2">${memories.length}</p></div>
      <div class="card"><p class="eyebrow">Voice Notes</p><p class="serif-h2">${byType("voice").length}</p></div>
      <div class="card"><p class="eyebrow">Milestones</p><p class="serif-h2">${byType("milestone").length}</p></div>
    </div>
    <div class="grid-2">
      <div class="stack">
        <div class="card">
          <p class="eyebrow">Daily Prompt</p>
          <p class="serif-h3" style="margin-top:6px;">${PROMPTS[now.getDate() % PROMPTS.length]}</p>
        </div>
        <div class="card">
          <p class="eyebrow">Random Saved Memory</p>
          ${randMem ? `<h3 class="serif-h3">${esc(randMem.title || randMem.caption || "Untitled")}</h3><p class="muted small">${esc(randMem.body || randMem.text || "")}</p>` : `<p class="muted small">Save a memory or little thing to see it resurface here.</p>`}
        </div>
        <div class="card">
          <p class="eyebrow">Echoes · Featured Track</p>
          ${featured ? `<h3 class="serif-h3">${esc(featured.song)} — ${esc(featured.artist)}</h3>${featured.link ? `<a href="${esc(featured.link)}" target="_blank" rel="noopener" class="btn-ghost small" style="margin-top:8px;display:inline-block;">Open Track ↗</a>` : ""}` : `<p class="muted small">Add a song in Echoes to pin your soundtrack here.</p>`}
        </div>
      </div>
      <div class="stack">
        <div class="card">
          <p class="eyebrow">${now.toLocaleString(undefined, { month: "long", year: "numeric" })}</p>
          ${renderCalendar()}
        </div>
        <div class="card">
          <p class="eyebrow">Recent Timeline</p>
          <div class="stack-sm" style="margin-top:8px;">
            ${byType("memory").concat(byType("milestone")).slice(0, 4).map((x) => `<div class="row-between"><span>${esc(x.title)}</span><span class="tiny muted">${esc(x.date || "")}</span></div>`).join("") || `<p class="muted small">Your story begins here.</p>`}
          </div>
        </div>
      </div>
    </div>`;
}

function renderLetters(c) {
  const list = byType("letter");
  const today = new Date().toISOString().slice(0, 10);
  c.innerHTML = `
    <div class="page-header"><div><p class="eyebrow">01 · Time Capsule</p><h2 class="serif-h2">Letters Forward</h2></div></div>
    <form id="letterForm" class="card stack" style="margin-bottom:18px;">
      <div class="grid-2">
        <input class="input" name="title" placeholder="Letter title" required />
        <input class="input" type="date" name="openDate" required />
      </div>
      <textarea name="body" placeholder="Dear future me..." required></textarea>
      <div class="row-between">
        <input type="file" name="photo" accept="image/*" class="input" style="max-width:260px;" />
        <button class="btn-solid" type="submit">Seal Letter</button>
      </div>
    </form>
    <div class="grid-2">
      ${list.map((l) => {
        const locked = l.openDate > today;
        const daysLeft = Math.max(0, Math.ceil((new Date(l.openDate) - new Date()) / 86400000));
        return `<div class="card stack-sm">
          <div class="row-between"><span class="badge">${locked ? `Opens in ${daysLeft}d (${esc(l.openDate)})` : `Opened · ${esc(l.openDate)}`}</span><button class="btn-danger" onclick="removeAndRefresh('${l.id}')">Delete</button></div>
          <h3 class="serif-h3">${esc(l.title)}</h3>
          ${locked ? `<p class="muted small">This letter remains sealed until ${esc(l.openDate)}.</p>` : `<p>${esc(l.body)}</p>${l.photo ? `<img src="${l.photo}" style="max-width:100%;border-radius:8px;margin-top:8px;" />` : ""}`}
        </div>`;
      }).join("")}
    </div>`;
  $("letterForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const photoFile = f.photo.files[0];
    await saveAndRefresh("letter", {
      title: f.title.value, openDate: f.openDate.value, body: f.body.value,
      date: today, photo: photoFile ? await fileToDataUrl(photoFile) : ""
    }, "Letter sealed");
  };
}

function renderGallery(c) {
  const list = byType("keepsake");
  c.innerHTML = `
    <div class="page-header"><div><p class="eyebrow">02 · Scrapbook</p><h2 class="serif-h2">The Keepsake Gallery</h2></div></div>
    <form id="galForm" class="card stack" style="margin-bottom:18px;">
      <div class="grid-3">
        <input class="input" name="caption" placeholder="Caption" required />
        <input class="input" name="album" placeholder="Album (e.g. Summer)" />
        <input class="input" name="location" placeholder="Location" />
      </div>
      <div class="grid-2">
        <input class="input" name="people" placeholder="People tagged" />
        <input class="input" type="file" name="media" accept="image/*,video/*" required />
      </div>
      ${stickerPickerHtml()}
      <div class="row-between"><span class="tiny muted">Click stickers to attach</span><button class="btn-solid" type="submit">Add Keepsake</button></div>
    </form>
    <div class="grid-3">
      ${list.map((k) => `<div class="polaroid">
        ${k.mediaType?.startsWith("video/") ? `<video src="${k.media}" controls></video>` : `<img src="${k.media}" alt="" />`}
        <p style="font-family:var(--font-serif);font-size:1.1rem;margin-top:8px;">${esc(k.caption)}</p>
        <p class="tiny" style="color:#6b5f52;">${esc(k.album || "Archive")} · ${esc(k.location || "")}</p>
        <div>${(k.stickers || []).map((s) => `<span class="sticker" style="color:#5c4520;border-color:#8c6a32;">${esc(s)}</span>`).join("")}</div>
        <button class="btn-danger" style="margin-top:8px;" onclick="removeAndRefresh('${k.id}')">Remove</button>
      </div>`).join("")}
    </div>`;
  $("galForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const file = f.media.files[0];
    if (!file) return;
    await saveAndRefresh("keepsake", {
      caption: f.caption.value, album: f.album.value, location: f.location.value,
      people: f.people.value, media: await fileToDataUrl(file), mediaType: file.type,
      stickers: getPickedStickers(f), date: new Date().toISOString().slice(0, 10)
    });
  };
}

function renderLittle(c) {
  const list = byType("little");
  c.innerHTML = `
    <div class="page-header">
      <div><p class="eyebrow">03 · The Jar</p><h2 class="serif-h2">Little Things</h2></div>
      <button id="shakeJarBtn" class="btn-gold">Pull Random Note</button>
    </div>
    <form id="littleForm" class="card stack" style="margin-bottom:18px;">
      <textarea name="text" placeholder="A tiny moment, overheard quote, or fleeting joy..." required></textarea>
      <div class="row-between">
        <select name="category" style="max-width:200px;"><option>Moment</option><option>Conversation</option><option>Observation</option><option>Gratitude</option></select>
        <button class="btn-solid" type="submit">Drop in Jar</button>
      </div>
    </form>
    <div class="grid-3">
      ${list.map((n) => `<div class="card stack-sm"><div class="row-between"><span class="badge">${esc(n.category)}</span><span class="tiny muted">${esc(n.date)}</span></div><p>${esc(n.text)}</p><button class="btn-danger" onclick="removeAndRefresh('${n.id}')">Delete</button></div>`).join("")}
    </div>`;
  $("shakeJarBtn").onclick = () => {
    if (!list.length) return toast("Your jar is empty.");
    const r = list[Math.floor(Math.random() * list.length)];
    alert(`From ${r.date} (${r.category}):\n\n"${r.text}"`);
  };
  $("littleForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    await saveAndRefresh("little", { text: f.text.value, category: f.category.value, date: new Date().toISOString().slice(0, 10) });
  };
}

function renderVoice(c) {
  const list = byType("voice");
  c.innerHTML = `
    <div class="page-header"><div><p class="eyebrow">04 · Audio Diary</p><h2 class="serif-h2">Voice Notes</h2></div></div>
    <div class="card stack" style="margin-bottom:18px;">
      <div class="grid-2">
        <input id="voiceTitle" class="input" placeholder="Recording title" />
        <input id="voiceDesc" class="input" placeholder="Short note..." />
      </div>
      <div class="row">
        <button id="recStartBtn" class="btn-solid">● Record Audio</button>
        <button id="recStopBtn" class="btn-danger hidden">■ Stop & Save</button>
        <input id="voiceUpload" type="file" accept="audio/*" class="input" style="max-width:260px;" />
      </div>
    </div>
    <div class="stack">
      ${list.map((v) => `<div class="card stack-sm"><div class="row-between"><div><h3 class="serif-h3">${esc(v.title)}</h3><p class="tiny muted">${esc(v.date)} · ${esc(v.desc || "")}</p></div><button class="btn-danger" onclick="removeAndRefresh('${v.id}')">Delete</button></div><audio controls src="${v.audio}" style="width:100%;"></audio></div>`).join("")}
    </div>`;
  $("recStartBtn").onclick = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordedChunks = [];
      mediaRecorder = new MediaRecorder(stream);
      mediaRecorder.ondataavailable = (ev) => recordedChunks.push(ev.data);
      mediaRecorder.onstop = async () => {
        const blob = new Blob(recordedChunks, { type: "audio/webm" });
        stream.getTracks().forEach((t) => t.stop());
        await saveAndRefresh("voice", {
          title: $("voiceTitle").value || "Untitled Voice Note",
          desc: $("voiceDesc").value || "",
          audio: await fileToDataUrl(blob),
          date: new Date().toISOString().slice(0, 10)
        });
      };
      mediaRecorder.start();
      $("recStartBtn").classList.add("hidden");
      $("recStopBtn").classList.remove("hidden");
      toast("Recording...");
    } catch { toast("Microphone permission denied."); }
  };
  $("recStopBtn").onclick = () => {
    if (mediaRecorder) mediaRecorder.stop();
    $("recStopBtn").classList.add("hidden");
    $("recStartBtn").classList.remove("hidden");
  };
  $("voiceUpload").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    await saveAndRefresh("voice", {
      title: $("voiceTitle").value || f.name, desc: $("voiceDesc").value || "",
      audio: await fileToDataUrl(f), date: new Date().toISOString().slice(0, 10)
    });
  };
}

function renderVersions(c) {
  const list = byType("version");
  c.innerHTML = `
    <div class="page-header"><div><p class="eyebrow">05 · Then vs Now</p><h2 class="serif-h2">Versions of Me</h2></div></div>
    <form id="verForm" class="card stack" style="margin-bottom:18px;">
      <div class="grid-2"><input class="input" name="title" placeholder="Chapter (e.g. Late 2026)" required /><input class="input" type="date" name="date" required /></div>
      <textarea name="changed" placeholder="Things that changed..."></textarea>
      <textarea name="stayed" placeholder="Things that stayed..."></textarea>
      <button class="btn-solid" type="submit">Save Snapshot</button>
    </form>
    <div class="grid-2">${list.map((v) => `<div class="card stack-sm"><div class="row-between"><h3 class="serif-h3">${esc(v.title)}</h3><span class="badge">${esc(v.date)}</span></div><p class="small"><strong>Changed:</strong> ${esc(v.changed)}</p><p class="small"><strong>Stayed:</strong> ${esc(v.stayed)}</p><button class="btn-danger" onclick="removeAndRefresh('${v.id}')">Delete</button></div>`).join("")}</div>`;
  $("verForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    await saveAndRefresh("version", { title: f.title.value, date: f.date.value, changed: f.changed.value, stayed: f.stayed.value });
  };
}

function renderDreams(c) {
  const list = byType("dream");
  c.innerHTML = `
    <div class="page-header"><div><p class="eyebrow">06 · Night Archive</p><h2 class="serif-h2">Dreamscape</h2></div></div>
    <form id="dreamForm" class="card stack" style="margin-bottom:18px;">
      <div class="grid-3"><input class="input" name="title" placeholder="Dream title" required /><input class="input" name="mood" placeholder="Mood (e.g. eerie, warm)" /><label class="row small"><input type="checkbox" name="recurring" /> Recurring</label></div>
      <textarea name="body" placeholder="Describe the dream before it fades..." required></textarea>
      <button class="btn-solid" type="submit">Record Dream</button>
    </form>
    <div class="grid-2">${list.map((d) => `<div class="card stack-sm"><div class="row-between"><h3 class="serif-h3">${esc(d.title)}</h3><span class="badge">${d.recurring ? "Recurring" : esc(d.mood || "Dream")}</span></div><p class="small">${esc(d.body)}</p><button class="btn-danger" onclick="removeAndRefresh('${d.id}')">Delete</button></div>`).join("")}</div>`;
  $("dreamForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    await saveAndRefresh("dream", { title: f.title.value, mood: f.mood.value, recurring: f.recurring.checked, body: f.body.value, date: new Date().toISOString().slice(0, 10) });
  };
}

function renderFuture(c) {
  const list = byType("prediction");
  c.innerHTML = `
    <div class="page-header"><div><p class="eyebrow">07 · Predictions</p><h2 class="serif-h2">Dear Future</h2></div></div>
    <form id="predForm" class="card stack" style="margin-bottom:18px;">
      <div class="grid-2"><input class="input" name="prediction" placeholder="My prediction..." required /><input class="input" type="date" name="revisitDate" required /></div>
      <button class="btn-solid" type="submit">Lock Prediction</button>
    </form>
    <div class="grid-2">${list.map((p) => `<div class="card stack-sm">
      <div class="row-between"><span class="badge">${esc(p.status)}</span><span class="tiny muted">Revisit ${esc(p.revisitDate)}</span></div>
      <p>${esc(p.prediction)}</p>
      <div class="row">
        <button class="btn-ghost tiny" onclick="updatePred('${p.id}','Happened')">Happened</button>
        <button class="btn-ghost tiny" onclick="updatePred('${p.id}','Did not happen')">Didn't happen</button>
        <button class="btn-danger" onclick="removeAndRefresh('${p.id}')">Delete</button>
      </div>
    </div>`).join("")}</div>`;
  $("predForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    await saveAndRefresh("prediction", { prediction: f.prediction.value, revisitDate: f.revisitDate.value, status: "Pending", date: new Date().toISOString().slice(0, 10) });
  };
}
window.updatePred = async (id, status) => {
  const item = records.find((r) => r.id === id);
  if (item) await saveAndRefresh("prediction", { ...item, status }, "Status updated");
};

function renderPortrait(c) {
  const p = records.find((r) => r.type === "portrait") || {};
  c.innerHTML = `
    <div class="page-header"><div><p class="eyebrow">08 · The Museum of Me</p><h2 class="serif-h2">Self Portrait</h2></div></div>
    <form id="portForm" class="card stack">
      <div class="grid-2">
        <textarea name="about" placeholder="About me...">${esc(p.about)}</textarea>
        <textarea name="favorites" placeholder="Favourite things, places, people...">${esc(p.favorites)}</textarea>
        <textarea name="values" placeholder="Values, beliefs, traits...">${esc(p.values)}</textarea>
        <textarea name="obsessions" placeholder="Current obsessions, habits & quirks...">${esc(p.obsessions)}</textarea>
      </div>
      <button class="btn-solid" type="submit">Update Self Portrait</button>
    </form>`;
  $("portForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    await saveAndRefresh("portrait", { id: p.id, about: f.about.value, favorites: f.favorites.value, values: f.values.value, obsessions: f.obsessions.value });
  };
}

function renderWorld(c) {
  const list = byType("world");
  c.innerHTML = `
    <div class="page-header"><div><p class="eyebrow">09 · Personal Encyclopedia</p><h2 class="serif-h2">The World Within</h2></div></div>
    <form id="worldForm" class="card stack" style="margin-bottom:18px;">
      <div class="grid-3"><input class="input" name="title" placeholder="Entry title" required /><input class="input" name="category" placeholder="Category" /><input class="input" name="link" placeholder="Reference link (optional)" /></div>
      <textarea name="body" placeholder="Notes, facts, observations..." required></textarea>
      <button class="btn-solid" type="submit">Save Entry</button>
    </form>
    <div class="grid-2">${list.map((w) => `<div class="card stack-sm"><div class="row-between"><h3 class="serif-h3">${esc(w.title)}</h3><span class="badge">${esc(w.category || "Note")}</span></div><p class="small">${esc(w.body)}</p>${w.link ? `<a href="${esc(w.link)}" target="_blank" rel="noopener" class="tiny" style="color:var(--accent);">Open Link ↗</a>` : ""}<button class="btn-danger" onclick="removeAndRefresh('${w.id}')">Delete</button></div>`).join("")}</div>`;
  $("worldForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    await saveAndRefresh("world", { title: f.title.value, category: f.category.value, link: f.link.value, body: f.body.value, date: new Date().toISOString().slice(0, 10) });
  };
}

function renderMilestones(c) {
  const list = byType("milestone");
  c.innerHTML = `
    <div class="page-header"><div><p class="eyebrow">10 · Achievement Vault</p><h2 class="serif-h2">Milestones</h2></div></div>
    <form id="mileForm" class="card stack" style="margin-bottom:18px;">
      <div class="grid-3"><input class="input" name="title" placeholder="Milestone title" required /><input class="input" type="date" name="date" required /><input class="input" name="category" placeholder="Category" /></div>
      <textarea name="body" placeholder="Why this mattered..."></textarea>
      <button class="btn-solid" type="submit">Save Milestone</button>
    </form>
    <div class="stack">${list.map((m) => `<div class="card row-between"><div><p class="eyebrow">${esc(m.date)} · ${esc(m.category || "Milestone")}</p><h3 class="serif-h3">${esc(m.title)}</h3><p class="muted small">${esc(m.body)}</p></div><button class="btn-danger" onclick="removeAndRefresh('${m.id}')">Delete</button></div>`).join("")}</div>`;
  $("mileForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    await saveAndRefresh("milestone", { title: f.title.value, date: f.date.value, category: f.category.value, body: f.body.value });
  };
}

function renderArchive(c) {
  const list = byType("memory");
  c.innerHTML = `
    <div class="page-header"><div><p class="eyebrow">11 · Memory Cabinet</p><h2 class="serif-h2">Memory Archive</h2></div></div>
    <form id="memForm" class="card stack" style="margin-bottom:18px;">
      <div class="grid-3"><input class="input" name="title" placeholder="Memory title" required /><input class="input" type="date" name="date" required /><input class="input" name="location" placeholder="Location" /></div>
      <textarea name="body" placeholder="Preserve the full story..." required></textarea>
      ${stickerPickerHtml()}
      <button class="btn-solid" type="submit">Archive Memory</button>
    </form>
    <div class="grid-2">${list.map((m) => `<div class="card stack-sm"><div class="row-between"><span class="badge">${esc(m.date)} · ${esc(m.location || "")}</span><button class="btn-danger" onclick="removeAndRefresh('${m.id}')">Delete</button></div><h3 class="serif-h3">${esc(m.title)}</h3><p class="small">${esc(m.body)}</p><div>${(m.stickers || []).map((s) => `<span class="sticker">${esc(s)}</span>`).join("")}</div></div>`).join("")}</div>`;
  $("memForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    await saveAndRefresh("memory", { title: f.title.value, date: f.date.value, location: f.location.value, body: f.body.value, stickers: getPickedStickers(f) });
  };
}

function renderEchoes(c) {
  const list = byType("echo");
  c.innerHTML = `
    <div class="page-header"><div><p class="eyebrow">12 · Personal Soundtrack</p><h2 class="serif-h2">Echoes</h2></div></div>
    <form id="echoForm" class="card stack" style="margin-bottom:18px;">
      <div class="grid-3"><input class="input" name="song" placeholder="Song title" required /><input class="input" name="artist" placeholder="Artist" required /><input class="input" name="link" placeholder="Spotify / YouTube link" /></div>
      <textarea name="note" placeholder="Why this song matters or who it reminds you of..."></textarea>
      <button class="btn-solid" type="submit">Save Track</button>
    </form>
    <div class="grid-3">${list.map((s) => `<div class="card stack-sm"><h3 class="serif-h3">${esc(s.song)}</h3><p class="muted small">${esc(s.artist)}</p><p class="small">${esc(s.note)}</p><div class="row-between">${s.link ? `<a href="${esc(s.link)}" target="_blank" rel="noopener" class="btn-ghost tiny">Listen ↗</a>` : `<span></span>`}<button class="btn-danger" onclick="removeAndRefresh('${s.id}')">Delete</button></div></div>`).join("")}</div>`;
  $("echoForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    await saveAndRefresh("echo", { song: f.song.value, artist: f.artist.value, link: f.link.value, note: f.note.value, date: new Date().toISOString().slice(0, 10) });
  };
}

function renderSettings(c) {
  c.innerHTML = `
    <div class="page-header"><div><p class="eyebrow">Preferences & Vault</p><h2 class="serif-h2">Settings</h2></div></div>
    <form id="prefForm" class="card stack" style="margin-bottom:18px;">
      <div class="grid-2">
        <label class="stack-sm small">Display Name<input class="input" name="name" value="${esc(prefs.name)}" /></label>
        <label class="stack-sm small">Theme<select name="theme"><option value="dark" ${prefs.theme === "dark" ? "selected" : ""}>Dark Editorial</option><option value="light" ${prefs.theme === "light" ? "selected" : ""}>Warm Light</option></select></label>
        <label class="stack-sm small">Accent Colour<input class="input" type="color" name="accent" value="${esc(prefs.accent)}" style="height:44px;padding:4px;" /></label>
        <label class="stack-sm small">Auto-Lock (minutes, 0 = off)<input class="input" type="number" name="autoLockMin" value="${prefs.autoLockMin}" /></label>
        <label class="stack-sm small">Font Size (px)<input class="input" type="number" name="fontSize" min="13" max="19" value="${prefs.fontSize}" /></label>
        <label class="stack-sm small">Profile Photo<input class="input" type="file" name="avatar" accept="image/*" /></label>
      </div>
      <button class="btn-solid" type="submit">Save Preferences</button>
    </form>
    <div class="card row-between">
      <div><h3 class="serif-h3">Encrypted Backup & Restore</h3><p class="muted small">Downloads the raw AES-256-GCM encrypted vault. Keep this file private.</p></div>
      <div class="row">
        <button id="exportVaultBtn" class="btn-gold">Export Encrypted Backup</button>
        <label class="btn-ghost" style="cursor:pointer;">Restore Backup<input id="importVaultInput" type="file" accept=".json" hidden /></label>
      </div>
    </div>`;
  $("prefForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const av = f.avatar.files[0];
    prefs = {
      ...prefs, name: f.name.value, theme: f.theme.value, accent: f.accent.value,
      autoLockMin: Number(f.autoLockMin.value), fontSize: Number(f.fontSize.value),
      avatar: av ? await fileToDataUrl(av) : prefs.avatar
    };
    await saveAndRefresh("prefs", { ...prefs, id: "memoria_prefs" }, "Preferences saved");
    applyPrefs();
  };
  $("exportVaultBtn").onclick = async () => {
    const data = await MemoriaVault.exportRawBackup();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
    a.download = `memoria-encrypted-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    toast("Encrypted backup downloaded");
  };
  $("importVaultInput").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      await MemoriaVault.importRawBackup(json);
      toast("Backup restored. Please unlock again.");
      lockApp();
    } catch { toast("Invalid backup file."); }
  };
}
