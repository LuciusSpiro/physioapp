// Übungs-Viewer – zwei Datasets: "photos" (Free Exercise DB + wger) und "gifs" (ExerciseDB).
// Gemeinsame TOC/Filter/Navigation, Detail-Render je nach Dataset.

const $ = (sel) => document.querySelector(sel);

const DATASETS = {
  photos: {
    label: "Fotos",
    url: "../data/exercises.json",
    loaded: null,
    searchText: (e) => `${e.nameEn ?? ""} ${e.nameDe ?? ""}`.toLowerCase(),
    primaryName: (e) => e.nameDe ?? e.nameEn,
    secondaryName: (e) => (e.nameDe ? e.nameEn : ""),
    hasDeName: (e) => !!e.nameDe,
    allMuscles: (e) => [...(e.primaryMuscles ?? []), ...(e.secondaryMuscles ?? [])],
    equipment: (e) => e.equipment,
    supportsLangFilter: true,
    renderDetail: renderDetailPhotos,
  },
  gifs: {
    label: "GIFs",
    url: "../data/exercises-gifs.json",
    loaded: null,
    searchText: (e) => (e.name ?? "").toLowerCase(),
    primaryName: (e) => e.name,
    secondaryName: () => "",
    hasDeName: () => false,
    allMuscles: (e) => [
      ...(e.targetMuscles ?? []),
      ...(e.secondaryMuscles ?? []),
      ...(e.bodyParts ?? []),
    ],
    equipment: (e) => (e.equipments ?? [])[0] ?? null,
    supportsLangFilter: false,
    renderDetail: renderDetailGifs,
  },
};

const state = {
  dataset: "photos",
  all: [],
  filtered: [],
  currentId: null,
  meta: null,
};

// ────────────────────────────────────────────────────────────────────────────
// Daten laden
// ────────────────────────────────────────────────────────────────────────────

async function loadMeta() {
  if (state.meta) return;
  try {
    const r = await fetch("../data/meta.json");
    state.meta = r.ok ? await r.json() : null;
    $("#tab-count-photos").textContent = state.meta?.photos?.count ?? "–";
    $("#tab-count-gifs").textContent = state.meta?.gifs?.count ?? "–";
  } catch { /* nichts */ }
}

async function loadDataset(name) {
  const ds = DATASETS[name];
  if (ds.loaded) return ds.loaded;
  const r = await fetch(ds.url);
  if (!r.ok) throw new Error(`${ds.url} → HTTP ${r.status}`);
  ds.loaded = await r.json();
  return ds.loaded;
}

async function switchDataset(name) {
  if (!(name in DATASETS)) return;
  state.dataset = name;
  for (const btn of document.querySelectorAll(".tab")) {
    btn.classList.toggle("active", btn.dataset.dataset === name);
  }
  const ds = DATASETS[name];
  $("#filter-lang").style.display = ds.supportsLangFilter ? "" : "none";

  try {
    state.all = await loadDataset(name);
  } catch (err) {
    $("#content").innerHTML = `
      <div class="hint">
        <p><strong>Daten nicht geladen.</strong> ${escapeHtml(String(err))}</p>
        <p>Erst <code>npm run fetch</code> laufen lassen, dann <code>npm run serve</code>,
           und über die angezeigte URL + <code>/viewer/</code> öffnen.</p>
      </div>`;
    return;
  }

  state.currentId = null;
  populateFilters();
  $("#search").value = "";
  $("#filter-muscle").value = "";
  $("#filter-equipment").value = "";
  $("#filter-lang").value = "";
  applyFilters();

  const hashDs = (location.hash.match(/ds=([^&]+)/) ?? [])[1];
  const hashId = decodeURIComponent((location.hash.match(/id=([^&]+)/) ?? [])[1] ?? "");
  const initial = (hashDs === name && state.filtered.find((e) => e.id === hashId)) || state.filtered[0];
  if (initial) selectExercise(initial.id);
  else renderEmpty();
  renderStats();
}

// ────────────────────────────────────────────────────────────────────────────
// Filter / TOC
// ────────────────────────────────────────────────────────────────────────────

function populateFilters() {
  const ds = DATASETS[state.dataset];
  const muscles = new Set();
  const equipment = new Set();
  for (const ex of state.all) {
    for (const m of ds.allMuscles(ex)) if (m) muscles.add(m);
    const eq = ds.equipment(ex);
    if (eq) equipment.add(eq);
  }
  const fillSelect = (id, set, placeholder) => {
    $(id).innerHTML = `<option value="">${placeholder}</option>` +
      [...set].sort().map((v) => `<option value="${escapeAttr(v)}">${escapeHtml(v)}</option>`).join("");
  };
  fillSelect("#filter-muscle", muscles, "Alle Muskeln");
  fillSelect("#filter-equipment", equipment, "Alle Ausrüstungen");
}

function applyFilters() {
  const ds = DATASETS[state.dataset];
  const q = $("#search").value.trim().toLowerCase();
  const muscle = $("#filter-muscle").value;
  const equipment = $("#filter-equipment").value;
  const langMode = $("#filter-lang").value;

  state.filtered = state.all.filter((ex) => {
    if (muscle && !ds.allMuscles(ex).includes(muscle)) return false;
    if (equipment && ds.equipment(ex) !== equipment) return false;
    if (ds.supportsLangFilter) {
      if (langMode === "de" && !ds.hasDeName(ex)) return false;
      if (langMode === "de-instr" && !ex.instructionsDe) return false;
    }
    if (q && !ds.searchText(ex).includes(q)) return false;
    return true;
  });

  renderToc();
  if (!state.filtered.find((e) => e.id === state.currentId)) {
    if (state.filtered.length) selectExercise(state.filtered[0].id);
    else renderEmpty();
  } else {
    updateCounter();
  }
}

function renderToc() {
  const toc = $("#toc");
  const ds = DATASETS[state.dataset];
  $("#toc-count").textContent = state.filtered.length;

  const frag = document.createDocumentFragment();
  for (const ex of state.filtered) {
    const li = document.createElement("li");
    li.dataset.id = ex.id;
    if (ex.id === state.currentId) li.classList.add("active");
    const primary = ds.primaryName(ex);
    const secondary = ds.secondaryName(ex);
    const primaryClass = ds.supportsLangFilter && !ds.hasDeName(ex) ? "name-de muted" : "name-de";
    li.innerHTML = `
      <span class="${primaryClass}">${escapeHtml(primary ?? "–")}</span>
      ${secondary ? `<span class="name-en">${escapeHtml(secondary)}</span>` : ""}
    `;
    li.addEventListener("click", () => selectExercise(ex.id));
    frag.appendChild(li);
  }
  toc.innerHTML = "";
  toc.appendChild(frag);
}

function renderStats() {
  const parts = [];
  if (state.dataset === "photos") {
    const p = state.meta?.photos;
    if (p) parts.push(`${p.count} Übungen`, `${p.withGermanName} DE-Namen`, `${p.withGermanInstructions} DE-Anleitungen`);
  } else {
    const g = state.meta?.gifs;
    if (g) parts.push(`${g.count} Übungen`, `GIFs via ${g.mediaHost}`);
  }
  const when = state.meta?.generatedAt ? new Date(state.meta.generatedAt).toLocaleString("de-DE") : "–";
  parts.push(`Stand: ${when}`);
  $("#stats").textContent = parts.join(" · ");
}

// ────────────────────────────────────────────────────────────────────────────
// Detail-Render
// ────────────────────────────────────────────────────────────────────────────

function selectExercise(id) {
  state.currentId = id;
  const idx = state.filtered.findIndex((e) => e.id === id);
  if (idx === -1) return renderEmpty();
  const ex = state.filtered[idx];
  history.replaceState(null, "", `#ds=${state.dataset}&id=${encodeURIComponent(id)}`);
  DATASETS[state.dataset].renderDetail(ex);
  updateCounter();

  for (const li of $("#toc").children) {
    li.classList.toggle("active", li.dataset.id === id);
    if (li.dataset.id === id) li.scrollIntoView({ block: "nearest" });
  }
}

function renderDetailPhotos(ex) {
  const title = ex.nameDe ?? ex.nameEn;
  const subtitle = ex.nameDe ? ex.nameEn : "";

  const badges = [];
  badges.push(`<span class="badge ${ex.nameDe ? "ok" : "warn"}">${ex.nameDe ? "DE ✓" : "nur EN"}</span>`);
  if (ex.instructionsDe) badges.push(`<span class="badge ok">Anleitung DE ✓</span>`);
  if (ex.level) badges.push(`<span class="badge">${escapeHtml(ex.level)}</span>`);
  if (ex.category) badges.push(`<span class="badge">${escapeHtml(ex.category)}</span>`);
  if (ex.force) badges.push(`<span class="badge">${escapeHtml(ex.force)}</span>`);
  if (ex.mechanic) badges.push(`<span class="badge">${escapeHtml(ex.mechanic)}</span>`);

  const images = (ex.images ?? []).map((p, i) => {
    const remote = ex.imagesRemote?.[i];
    const local = `../${p}`;
    return `<img src="${escapeAttr(local)}" alt="${escapeAttr(title)}" onerror="this.onerror=null;this.src='${escapeAttr(remote ?? "")}'" loading="lazy" />`;
  }).join("");

  const instrDeHtml = ex.instructionsDe
    ? `<div class="instructions">${escapeHtml(ex.instructionsDe)}</div>`
    : `<p class="hint">Keine deutsche Anleitung verfügbar.</p>`;
  const instrEnHtml = (ex.instructionsEn ?? []).length
    ? `<div class="instructions en">${escapeHtml(ex.instructionsEn.map((s, i) => `${i + 1}. ${s}`).join("\n"))}</div>`
    : "";

  const source = ex.source?.wger
    ? `Free Exercise DB <span class="badge ok" style="margin-left:.3rem">+ wger-Match (id ${ex.source.wger.id})</span>`
    : `Free Exercise DB <span class="badge warn" style="margin-left:.3rem">kein wger-Match</span>`;

  $("#content").innerHTML = `
    <h2 class="ex-title">${escapeHtml(title)}</h2>
    ${subtitle ? `<p class="ex-subtitle">${escapeHtml(subtitle)}</p>` : ""}
    <div class="badges">${badges.join("")}</div>
    <div class="images">${images || '<span class="hint">Keine Bilder</span>'}</div>

    <dl class="meta-grid">
      <dt>Primär-Muskeln</dt><dd>${(ex.primaryMuscles ?? []).map(escapeHtml).join(", ") || "–"}</dd>
      <dt>Sekundär-Muskeln</dt><dd>${(ex.secondaryMuscles ?? []).map(escapeHtml).join(", ") || "–"}</dd>
      <dt>Ausrüstung</dt><dd>${ex.equipment ? escapeHtml(ex.equipment) : "–"}</dd>
      <dt>ID</dt><dd><code>${escapeHtml(ex.id)}</code></dd>
    </dl>

    <h3 class="section-h">Anleitung (DE)</h3>
    ${instrDeHtml}

    <h3 class="section-h">Anleitung (EN)</h3>
    ${instrEnHtml || '<p class="hint">Keine englische Anleitung.</p>'}

    <p class="source">Quelle: ${source}</p>
  `;
}

function renderDetailGifs(ex) {
  const badges = [];
  badges.push(`<span class="badge accent">GIF</span>`);
  for (const bp of ex.bodyParts ?? []) badges.push(`<span class="badge">${escapeHtml(bp)}</span>`);

  const gif = ex.gifUrl
    ? `<img src="${escapeAttr(ex.gifUrl)}" alt="${escapeAttr(ex.name)}" loading="lazy" />`
    : '<span class="hint">Keine GIF-URL</span>';

  const instr = (ex.instructions ?? []).length
    ? `<div class="instructions">${escapeHtml(ex.instructions.join("\n"))}</div>`
    : `<p class="hint">Keine Anleitung.</p>`;

  $("#content").innerHTML = `
    <h2 class="ex-title">${escapeHtml(ex.name ?? "–")}</h2>
    <div class="badges">${badges.join("")}</div>
    <div class="gif-wrap">${gif}</div>

    <dl class="meta-grid">
      <dt>Ziel-Muskeln</dt><dd>${(ex.targetMuscles ?? []).map(escapeHtml).join(", ") || "–"}</dd>
      <dt>Sekundär-Muskeln</dt><dd>${(ex.secondaryMuscles ?? []).map(escapeHtml).join(", ") || "–"}</dd>
      <dt>Körperregion</dt><dd>${(ex.bodyParts ?? []).map(escapeHtml).join(", ") || "–"}</dd>
      <dt>Ausrüstung</dt><dd>${(ex.equipments ?? []).map(escapeHtml).join(", ") || "–"}</dd>
      <dt>ID</dt><dd><code>${escapeHtml(ex.id)}</code></dd>
    </dl>

    <h3 class="section-h">Anleitung</h3>
    ${instr}

    <p class="source">Quelle: ExerciseDB (Open-Source, bootstrapping-lab Fork) · GIFs von <code>static.exercisedb.dev</code></p>
  `;
}

function renderEmpty() {
  $("#content").innerHTML = `<p class="hint">Keine Übung passt zu diesen Filtern.</p>`;
  $("#counter").textContent = "0 / 0";
  $("#prev").disabled = true;
  $("#next").disabled = true;
}

function updateCounter() {
  const idx = state.filtered.findIndex((e) => e.id === state.currentId);
  $("#counter").textContent = `${idx + 1} / ${state.filtered.length}`;
  $("#prev").disabled = idx <= 0;
  $("#next").disabled = idx >= state.filtered.length - 1;
}

function move(delta) {
  const idx = state.filtered.findIndex((e) => e.id === state.currentId);
  const next = state.filtered[idx + delta];
  if (next) selectExercise(next.id);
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

$("#prev").addEventListener("click", () => move(-1));
$("#next").addEventListener("click", () => move(+1));
$("#search").addEventListener("input", applyFilters);
$("#filter-muscle").addEventListener("change", applyFilters);
$("#filter-equipment").addEventListener("change", applyFilters);
$("#filter-lang").addEventListener("change", applyFilters);

for (const btn of document.querySelectorAll(".tab")) {
  btn.addEventListener("click", () => switchDataset(btn.dataset.dataset));
}

window.addEventListener("keydown", (e) => {
  if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
  if (e.key === "ArrowRight") { move(+1); e.preventDefault(); }
  if (e.key === "ArrowLeft") { move(-1); e.preventDefault(); }
});

// Init
await loadMeta();
const initialDs = (location.hash.match(/ds=([^&]+)/) ?? [])[1];
await switchDataset(initialDs === "gifs" ? "gifs" : "photos");
