// Trainings-App – Auswahl + druckbares A4-Bogen-Layout.
// Datenquelle: data/exercises-gifs.json. GIF-Vorschau im Grid: direkt von der CDN.
// Druck-Frames: vorab extrahiert in data/frames/<id>_{a,b}.jpg (via `npm run extract-frames`).

const DATA_URL = "../data/exercises-gifs.json";
const FRAMES_BASE = "../data/frames";

const $ = (sel) => document.querySelector(sel);

const state = {
  all: [],
  filtered: [],
  selection: [], // Array von exerciseId (insertion order)
};

// ────────────────────────────────────────────────────────────────────────────
// Init
// ────────────────────────────────────────────────────────────────────────────

async function init() {
  try {
    const [raw, manifest] = await Promise.all([
      fetch(DATA_URL).then((r) => {
        if (!r.ok) throw new Error(`exercises-gifs.json → ${r.status}`);
        return r.json();
      }),
      fetch("../data/frames-manifest.json").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);

    // Nur Übungen behalten, für die Frames erfolgreich extrahiert wurden
    const availableSet = manifest?.ids ? new Set(manifest.ids) : null;
    const filteredRaw = availableSet ? raw.filter((ex) => availableSet.has(ex.id)) : raw;

    state.all = filteredRaw.map((ex) => ({
      ...ex,
      gifDisplay: ex.gifUrl, // externe CDN-URL — klappt für <img>, kein CORS nötig
      frameA: `${FRAMES_BASE}/${ex.id}_a.jpg`,
      frameB: `${FRAMES_BASE}/${ex.id}_b.jpg`,
      searchText: [ex.name, ...(ex.targetMuscles ?? []), ...(ex.bodyParts ?? [])].join(" ").toLowerCase(),
    }));
    $("#count-total").textContent = state.all.length;
    populateFilters();
    applyFilters();
    renderSelection();
  } catch (err) {
    document.body.innerHTML = `<div style="padding:2rem;color:#ef6e7b">Daten-Ladefehler: ${escapeHtml(String(err))}<br>
      Läuft <code>npm run serve</code>? Wurde <code>npm run fetch</code> schon ausgeführt?</div>`;
  }
}

function populateFilters() {
  const bodyParts = new Set();
  const equipments = new Set();
  const muscles = new Set();
  for (const ex of state.all) {
    for (const x of ex.bodyParts ?? []) bodyParts.add(x);
    for (const x of ex.equipments ?? []) equipments.add(x);
    for (const x of ex.targetMuscles ?? []) muscles.add(x);
  }
  const fill = (id, set) => {
    const sel = $(id);
    const keep = sel.firstElementChild.outerHTML;
    sel.innerHTML = keep + [...set].sort()
      .map((v) => `<option value="${escapeAttr(v)}">${escapeHtml(v)}</option>`)
      .join("");
  };
  fill("#f-body", bodyParts);
  fill("#f-equip", equipments);
  fill("#f-muscle", muscles);
}

// ────────────────────────────────────────────────────────────────────────────
// Filter
// ────────────────────────────────────────────────────────────────────────────

function applyFilters() {
  const q = $("#search").value.trim().toLowerCase();
  const body = $("#f-body").value;
  const equip = $("#f-equip").value;
  const muscle = $("#f-muscle").value;

  state.filtered = state.all.filter((ex) => {
    if (body && !(ex.bodyParts ?? []).includes(body)) return false;
    if (equip && !(ex.equipments ?? []).includes(equip)) return false;
    if (muscle && !(ex.targetMuscles ?? []).includes(muscle)) return false;
    if (q && !ex.searchText.includes(q)) return false;
    return true;
  });
  $("#count-filtered").textContent = state.filtered.length;
  renderGrid();
}

function clearFilters() {
  $("#search").value = "";
  $("#f-body").value = "";
  $("#f-equip").value = "";
  $("#f-muscle").value = "";
  applyFilters();
  $("#search").focus();
}

// ────────────────────────────────────────────────────────────────────────────
// Grid
// ────────────────────────────────────────────────────────────────────────────

function renderGrid() {
  const grid = $("#grid");
  grid.innerHTML = "";

  if (state.filtered.length === 0) {
    grid.innerHTML = `<div class="empty-hint">Keine Übung passt zu den Filtern.</div>`;
    return;
  }

  const frag = document.createDocumentFragment();
  const selected = new Set(state.selection);
  for (const ex of state.filtered) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "card" + (selected.has(ex.id) ? " selected" : "");
    card.dataset.id = ex.id;
    card.innerHTML = `
      <img src="${escapeAttr(ex.gifDisplay)}" alt="${escapeAttr(ex.name)}" loading="lazy" decoding="async" />
      <div class="card-body">
        <div class="card-name">${escapeHtml(ex.name)}</div>
        <div class="card-meta">${escapeHtml((ex.targetMuscles ?? []).join(", ") || "–")}</div>
      </div>
      <div class="card-check" aria-hidden="true">✓</div>
    `;
    card.addEventListener("click", () => toggleSelect(ex.id));
    frag.appendChild(card);
  }
  grid.appendChild(frag);
}

function toggleSelect(id) {
  const idx = state.selection.indexOf(id);
  if (idx >= 0) state.selection.splice(idx, 1);
  else state.selection.push(id);

  const card = document.querySelector(`.card[data-id="${CSS.escape(id)}"]`);
  if (card) card.classList.toggle("selected", state.selection.includes(id));
  renderSelection();
}

function clearSelection() {
  state.selection.length = 0;
  for (const c of document.querySelectorAll(".card.selected")) c.classList.remove("selected");
  renderSelection();
}

function renderSelection() {
  const bar = $("#sel-items");
  bar.innerHTML = "";
  const byId = new Map(state.all.map((e) => [e.id, e]));
  for (const id of state.selection) {
    const ex = byId.get(id);
    if (!ex) continue;
    const chip = document.createElement("div");
    chip.className = "chip";
    chip.innerHTML = `
      <img src="${escapeAttr(ex.gifDisplay)}" alt="" loading="lazy" />
      <span class="chip-name">${escapeHtml(ex.name)}</span>
      <button class="chip-x" aria-label="entfernen" title="Entfernen">×</button>
    `;
    chip.querySelector(".chip-x").addEventListener("click", (e) => {
      e.stopPropagation();
      toggleSelect(id);
    });
    bar.appendChild(chip);
  }
  $("#sel-count").textContent = state.selection.length;
  $("#btn-print").disabled = state.selection.length === 0;
  $("#btn-clear-sel").disabled = state.selection.length === 0;
}

// ────────────────────────────────────────────────────────────────────────────
// Druck vorbereiten  (GIF → Frames → A4-Layout → window.print())
// ────────────────────────────────────────────────────────────────────────────

async function preparePrint() {
  if (state.selection.length === 0) return;
  const overlay = $("#extract-overlay");
  const progressEl = $("#extract-progress");
  const totalEl = $("#extract-total");
  progressEl.textContent = "0";
  totalEl.textContent = state.selection.length;
  overlay.hidden = false;

  try {
    const sheet = $("#print-sheet");
    sheet.innerHTML = "";
    const byId = new Map(state.all.map((e) => [e.id, e]));

    // Cards aufbauen, Bilder werden vom Browser geladen
    const imgs = [];
    for (const id of state.selection) {
      const ex = byId.get(id);
      if (!ex) continue;
      const card = buildPrintCard(ex);
      sheet.appendChild(card);
      imgs.push(...card.querySelectorAll("img"));
    }

    // Auf Bild-Ladungen warten & Progress zählen
    let loaded = 0;
    await Promise.all(
      imgs.map(
        (img) =>
          new Promise((resolve) => {
            const done = () => {
              loaded++;
              progressEl.textContent = String(Math.min(state.selection.length, Math.ceil(loaded / 2)));
              resolve();
            };
            if (img.complete && img.naturalWidth > 0) return done();
            img.addEventListener("load", done, { once: true });
            img.addEventListener("error", done, { once: true });
          }),
      ),
    );

    // Kurz warten, damit der Browser die Render-Pipeline aktualisiert
    await new Promise((r) => setTimeout(r, 60));
    overlay.hidden = true;
    window.print();
  } catch (err) {
    overlay.hidden = true;
    alert("Fehler beim Erstellen des Druckbogens:\n" + err);
    console.error(err);
  }
}

function buildPrintCard(ex) {
  const card = document.createElement("article");
  card.className = "print-card";
  card.innerHTML = `<div class="print-frames">
    <img src="${escapeAttr(ex.frameA)}" alt="" />
    <img src="${escapeAttr(ex.frameB)}" alt="" />
  </div>`;
  return card;
}

// ────────────────────────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────────────────────────

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]),
  );
}
function escapeAttr(s) { return escapeHtml(s); }

// ────────────────────────────────────────────────────────────────────────────
// Events
// ────────────────────────────────────────────────────────────────────────────

$("#search").addEventListener("input", applyFilters);
$("#f-body").addEventListener("change", applyFilters);
$("#f-equip").addEventListener("change", applyFilters);
$("#f-muscle").addEventListener("change", applyFilters);
$("#btn-clear").addEventListener("click", clearFilters);
$("#btn-clear-sel").addEventListener("click", clearSelection);
$("#btn-print").addEventListener("click", preparePrint);

// Enter in Suche: erste sichtbare Übung toggeln (= schnelles Auswählen)
$("#search").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && state.filtered[0]) {
    e.preventDefault();
    toggleSelect(state.filtered[0].id);
  } else if (e.key === "Escape") {
    $("#search").value = "";
    applyFilters();
  }
});

init();
