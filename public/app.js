const $ = (sel, el = document) => el.querySelector(sel);
const resultsEl = $("#results");
const detailEl = $("#detail");
const resultsMeta = $("#resultsMeta");
const detailMeta = $("#detailMeta");
const form = $("#searchForm");
const qInput = $("#q");
const searchBtn = $("#searchBtn");
const template = $("#resultTemplate");
const buildSearch = $("#buildSearch");
const buildSelect = $("#buildSelect");
const buildRefresh = $("#buildRefresh");
const buildMeta = $("#buildMeta");
const buildLink = $("#buildLink");
const buildCompat = $("#buildCompat");
const buildHint = $("#buildHint");

const IMG_BASE = "https://img.rec.net/";
const state = { q: "", roomId: null, results: [], archives: [], builds: [], buildDate: "", selectedSave: null, selectedRoom: null };

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function fmtDate(v) {
  if (!v) return "Unknown";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function fmtNum(n) {
  const x = Number(n);
  return Number.isFinite(x) ? x.toLocaleString() : "—";
}

function setLoading(el, msg = "Loading...") {
  el.innerHTML = `<div class="loading"><div class="spinner"></div><div>${esc(msg)}</div></div>`;
}

function setError(el, msg) {
  el.innerHTML = `<div class="error-box">${esc(msg)}</div>`;
}

async function getJson(url) {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `${res.status} ${res.statusText}`);
  return data;
}

function readUrl() {
  const p = new URLSearchParams(location.search);
  state.q = (p.get("q") || "").trim();
  state.roomId = p.get("room") || null;
  state.buildDate = p.get("build") || "";
  qInput.value = state.q;
}

function writeUrl(push = false) {
  const p = new URLSearchParams();
  if (state.q) p.set("q", state.q);
  if (state.roomId) p.set("room", state.roomId);
  if (state.buildDate) p.set("build", state.buildDate);
  const url = p.toString() ? `/?${p}` : "/";
  (push ? history.pushState : history.replaceState).call(history, {}, "", url);
}

function resultStats(room) {
  const stats = room.stats || {};
  const bits = [];
  if (stats.VisitCount != null) bits.push(`${fmtNum(stats.VisitCount)} visits`);
  if (stats.CheerCount != null) bits.push(`${fmtNum(stats.CheerCount)} cheers`);
  if (room.subroom_count != null) bits.push(`${fmtNum(room.subroom_count)} subroom${Number(room.subroom_count) === 1 ? "" : "s"}`);
  if (room.created_at) bits.push(`Created ${new Date(room.created_at).toLocaleDateString()}`);
  return bits;
}

function renderResults(data) {
  const rooms = data.results || [];
  state.results = rooms;
  resultsMeta.textContent = rooms.length ? `${fmtNum(data.count ?? rooms.length)} room${rooms.length === 1 ? "" : "s"} found` : "No rooms found";

  if (!rooms.length) {
    resultsEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">?</div>
        <p>No rooms matched <strong>${esc(state.q)}</strong>. Try a different name.</p>
      </div>`;
    return;
  }

  resultsEl.innerHTML = "";
  for (const room of rooms) {
    const node = template.content.firstElementChild.cloneNode(true);
    node.dataset.id = String(room.id);
    node.classList.toggle("active", String(room.id) === String(state.roomId));

    const img = $(".result-thumb", node);
    if (room.image_filename) {
      img.src = IMG_BASE + room.image_filename;
      img.alt = `${room.name || "Room"} thumbnail`;
      img.onerror = () => { img.classList.add("missing"); img.removeAttribute("src"); };
    } else {
      img.classList.add("missing");
      img.alt = "";
    }

    $(".result-name", node).textContent = room.name || "(Unnamed room)";
    $(".result-id", node).textContent = `#${room.id}`;
    $(".result-desc", node).textContent = room.description || "No description.";
    const statsEl = $(".result-stats", node);
    statsEl.innerHTML = resultStats(room).map((s) => `<span class="stat">${esc(s)}</span>`).join("");

    node.addEventListener("click", () => {
      if (String(state.roomId) === String(room.id)) return;
      state.roomId = String(room.id);
      writeUrl(true);
      renderResults({ ...data, results: state.results });
      loadRoom(room.id);
    });
    resultsEl.appendChild(node);
  }
}

async function doSearch(push = false) {
  const q = qInput.value.trim();
  state.q = q;
  state.roomId = null;
  writeUrl(push);

  if (!q) {
    resultsMeta.textContent = "Try a room name search.";
    resultsEl.innerHTML = `<div class="empty-state"><div class="empty-icon">⌕</div><p>Search for a Rec Room room to get started.</p></div>`;
    detailMeta.textContent = "Select a room to inspect its saves.";
    detailEl.innerHTML = `<div class="empty-state"><div class="empty-icon">↓</div><p>Room details and download links will appear here.</p></div>`;
    return;
  }

  searchBtn.disabled = true;
  setLoading(resultsEl, "Searching rooms...");
  detailMeta.textContent = "Select a room to inspect its saves.";
  detailEl.innerHTML = `<div class="empty-state"><div class="empty-icon">↓</div><p>Room details and download links will appear here.</p></div>`;

  try {
    const data = await getJson(`/api/search?by=name&q=${encodeURIComponent(q)}`);
    renderResults(data);
  } catch (err) {
    resultsMeta.textContent = "Search failed";
    setError(resultsEl, err.message || "Search failed.");
  } finally {
    searchBtn.disabled = false;
  }
}

function saveCardHtml(save, subroomName, isCurrent) {
  const key = save.data_blob_key || "";
  const safeKey = esc(key);
  const label = subroomName ? `${subroomName} save` : `Save ${save.id}`;
  return `
    <article class="save-card ${isCurrent ? "current" : ""}" data-key="${safeKey}" data-save-id="${esc(save.id ?? "")}" data-created="${esc(save.created_at ?? "")}" data-subroom="${esc(subroomName || "")}">
      <div class="save-top">
        <div class="save-name">${esc(label)}</div>
        <div class="save-badges">
          ${isCurrent ? `<span class="badge current">Current</span>` : ""}
          <span class="badge checking" data-badge>Checking archives</span>
        </div>
      </div>
      <dl class="kv">
        <dt>File</dt><dd class="mono">${safeKey || "<span class=\"muted\">No blob key</span>"}</dd>
        <dt>Save ID</dt><dd class="mono">${esc(save.id ?? "—")}</dd>
        <dt>Subroom</dt><dd>${esc(subroomName || "Unknown subroom")}</dd>
        <dt>Created</dt><dd>${esc(fmtDate(save.created_at))}</dd>
        ${save.description ? `<dt>Description</dt><dd>${esc(save.description)}</dd>` : ""}
        ${save.data_blob_hash ? `<dt>Hash</dt><dd class="mono">${esc(save.data_blob_hash)}</dd>` : ""}
      </dl>
      <div class="save-actions">
        <a class="download-btn unavailable" data-download href="/download?key=${encodeURIComponent(key)}" rel="noopener">Download .room</a>
        <a class="download-btn secondary unavailable" data-direct href="#" target="_blank" rel="noopener noreferrer">Direct archive link</a>
        <button class="ghost-btn" type="button" data-check-build ${!state.buildDate ? "disabled" : ""}>Check build compatibility</button>
        <span class="status-line warn" data-status>Locating file in configured archives...</span>
      </div>
      <div class="archive-ref" data-archive-ref hidden></div>
    </article>`;
}

async function locateSaves(keys) {
  const unique = [...new Set(keys.filter(Boolean))];
  if (!unique.length) return {};
  const data = await getJson(`/api/locate?keys=${encodeURIComponent(unique.join(","))}`);
  state.archives = data.archives || state.archives;
  return data.results || {};
}

function applyLocation(card, loc) {
  const badge = $('[data-badge]', card);
  const status = $('[data-status]', card);
  const download = $('[data-download]', card);
  const direct = $('[data-direct]', card);
  const ref = $('[data-archive-ref]', card);
  const key = card.dataset.key;

  if (!key) {
    badge.className = "badge missing";
    badge.textContent = "No file";
    status.className = "status-line bad";
    status.textContent = "This save has no data blob key.";
    return;
  }

  if (loc && loc.found) {
    badge.className = "badge found";
    badge.textContent = "Found";
    status.className = "status-line good";
    status.textContent = `Identified in ${loc.item}.`;
    download.classList.remove("unavailable");
    download.href = `/download?key=${encodeURIComponent(key)}`;
    direct.classList.remove("unavailable");
    direct.href = loc.downloadUrl;
    ref.hidden = false;
    ref.innerHTML = `
      <div><strong>Archive item:</strong> <span class="mono">${esc(loc.item)}</span></div>
      <div><strong>Archive listing:</strong> <a href="${esc(loc.viewUrl)}" target="_blank" rel="noopener noreferrer">${esc(loc.viewUrl)}</a></div>
      <div><strong>Direct download:</strong> <a href="${esc(loc.downloadUrl)}" target="_blank" rel="noopener noreferrer">${esc(loc.downloadUrl)}</a></div>`;
  } else {
    badge.className = "badge missing";
    badge.textContent = "Not found";
    status.className = "status-line bad";
    status.textContent = "Not found in the configured archive zips.";
    download.classList.add("unavailable");
    direct.classList.add("unavailable");
    direct.href = "#";
    ref.hidden = false;
    ref.innerHTML = `<div>This <span class="mono">${esc(key)}</span> file was not found in the 16 configured archive sources.</div>`;
  }
}

function renderRoom(data) {
  const room = data.room || {};
  const subrooms = data.subrooms || [];
  const saves = data.saves || [];
  const tags = data.tags || [];
  const subroomById = new Map(subrooms.map((s) => [String(s.id), s]));

  // Determine current save ids from subrooms
  const currentSaveIds = new Set(subrooms.map((s) => String(s.current_save_id)).filter((v) => v && v !== "null" && v !== "undefined"));

  // Sort saves: current first, then newest
  const sortedSaves = [...saves].sort((a, b) => {
    const ac = currentSaveIds.has(String(a.id)) ? 1 : 0;
    const bc = currentSaveIds.has(String(b.id)) ? 1 : 0;
    if (ac !== bc) return bc - ac;
    return new Date(b.created_at || 0) - new Date(a.created_at || 0);
  });

  const stats = room.stats || {};
  state.selectedRoom = room;
  state.selectedSave = sortedSaves[0] ? {
    id: sortedSaves[0].id,
    key: sortedSaves[0].data_blob_key,
    created_at: sortedSaves[0].created_at,
    subroom: subroomById.get(String(sortedSaves[0].subroom_id))?.name || "",
    isCurrent: currentSaveIds.has(String(sortedSaves[0].id)),
  } : null;
  detailMeta.textContent = `Room #${room.id ?? "?"}`;
  const imgSrc = room.image_filename ? IMG_BASE + room.image_filename : "";

  detailEl.innerHTML = `
    <div class="detail-card">
      <div class="room-hero">
        <img class="room-image ${imgSrc ? "" : "missing"}" ${imgSrc ? `src="${esc(imgSrc)}"` : ""} alt="${esc(room.name || "Room")} image" onerror="this.classList.add('missing');this.removeAttribute('src')">
        <div>
          <h3 class="room-title">${esc(room.name || "(Unnamed room)")}</h3>
          <p class="room-sub">Room ID <span>#${esc(room.id ?? "?")}</span>${room.source_room_id ? ` · Source <span>${esc(room.source_room_id)}</span>` : ""}</p>
          <p class="room-desc">${esc(room.description || "No description available.")}</p>
          <div class="pills">
            <span class="pill">Creator ${esc(room.creator_account_id ?? "unknown")}</span>
            <span class="pill">${fmtNum(stats.VisitCount)} visits</span>
            <span class="pill">${fmtNum(stats.CheerCount)} cheers</span>
            <span class="pill">${fmtNum(stats.FavoriteCount)} favorites</span>
            <span class="pill">${fmtNum(subrooms.length)} subroom${subrooms.length === 1 ? "" : "s"}</span>
            <span class="pill">${fmtNum(saves.length)} save${saves.length === 1 ? "" : "s"}</span>
          </div>
          <div class="save-actions" style="margin-top:12px;">
            <a class="download-btn secondary" href="https://recroom.network/room/${encodeURIComponent(room.name || "")}" target="_blank" rel="noopener noreferrer">Open recroom.network</a>
            <button class="ghost-btn" type="button" id="loadRoomImages">Load room images</button>
            <button class="ghost-btn" type="button" id="downloadRoomImages" disabled>Download all images</button>
            <span class="status-line warn" id="roomImagesStatus"></span>
          </div>
          ${tags.length ? `<div class="pills" style="margin-top:10px">${tags.slice(0, 10).map((t) => `<span class="pill good">${esc(t.tag || t)}</span>`).join("")}</div>` : ""}
        </div>
      </div>

      <section class="section">
        <div class="section-head">
          <h3>Room files / saves</h3>
          <div class="muted">${sortedSaves.length ? "Identifying archive sources..." : "No saves found"}</div>
        </div>
        ${sortedSaves.length ? `<div class="save-list">${sortedSaves.map((s) => {
          const sub = subroomById.get(String(s.subroom_id));
          return saveCardHtml(s, sub?.name, currentSaveIds.has(String(s.id)));
        }).join("")}</div>` : `<div class="empty-state"><p>No room save files were found for this room.</p></div>`}
      </section>

      <section class="section" id="roomImagesSection">
        <div class="section-head"><h3>RecRoom.network images</h3><span class="muted" id="roomImagesMeta">Not loaded</span></div>
        <div id="roomImagesList" class="empty-state"><p>Load images from this room’s recroom.network page.</p></div>
      </section>

      <section class="section">
        <div class="section-head"><h3>Archive sources</h3></div>
        <p class="muted" style="margin:0 0 10px">Downloads are resolved against these configured Internet Archive room-file zips:</p>
        <div class="pills" id="archivePills">${(state.archives.length ? state.archives : []).map(a => `<a class="pill" href="${esc(a.viewUrl)}" target="_blank" rel="noopener noreferrer">${esc(a.item.replace("recroom-cdn-room-files-", "archive "))}</a>`).join("") || `<span class="muted">Loading archive list...</span>`}</div>
      </section>
    </div>`;

  detailEl.querySelectorAll('[data-check-build]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      const card = e.currentTarget.closest('.save-card');
      if (!card) return;
      state.selectedSave = {
        id: card.dataset.saveId,
        key: card.dataset.key,
        created_at: card.dataset.created,
        subroom: card.dataset.subroom || '',
        isCurrent: card.classList.contains('current'),
      };
      await renderBuildCompatibility();
    });
  });

  const loadImagesBtn = detailEl.querySelector('#loadRoomImages');
  const downloadImagesBtn = detailEl.querySelector('#downloadRoomImages');
  if (loadImagesBtn) loadImagesBtn.addEventListener('click', () => loadRoomImages(room, { autoDownload: false }));
  if (downloadImagesBtn) downloadImagesBtn.addEventListener('click', () => loadRoomImages(room, { autoDownload: true }));

  if (sortedSaves.length) {
    const keys = sortedSaves.map((s) => s.data_blob_key).filter(Boolean);
    locateSaves(keys).then((map) => {
      for (const card of detailEl.querySelectorAll(".save-card")) {
        const key = card.dataset.key;
        applyLocation(card, map[key] || { key, found: false });
      }
      const status = detailEl.querySelector(".section-head .muted");
      const found = Object.values(map).filter(v => v.found).length;
      if (status) status.textContent = `${found}/${keys.length} file${keys.length === 1 ? "" : "s"} identified`;
      const pills = $("#archivePills", detailEl);
      if (pills && state.archives.length) {
        pills.innerHTML = state.archives.map(a => `<a class="pill" href="${esc(a.viewUrl)}" target="_blank" rel="noopener noreferrer">${esc(a.item.replace("recroom-cdn-room-files-", "archive "))}</a>`).join("");
      }
    }).catch((err) => {
      for (const card of detailEl.querySelectorAll(".save-card")) {
        applyLocation(card, { key: card.dataset.key, found: false });
        const status = $('[data-status]', card);
        status.className = "status-line bad";
        status.textContent = `Locate failed: ${err.message}`;
      }
    });
  }

  if (state.selectedSave && state.buildDate) renderBuildCompatibility();

  // Ensure archive list loaded
  if (!state.archives.length) {
    getJson('/api/archives').then(d => {
      state.archives = d.archives || [];
      const pills = $("#archivePills", detailEl);
      if (pills) pills.innerHTML = state.archives.map(a => `<a class="pill" href="${esc(a.viewUrl)}" target="_blank" rel="noopener noreferrer">${esc(a.item.replace("recroom-cdn-room-files-", "archive "))}</a>`).join("");
    }).catch(() => {});
  }
}

async function loadRoomImages(room, { autoDownload = false } = {}) {
  const status = detailEl.querySelector('#roomImagesStatus');
  const meta = detailEl.querySelector('#roomImagesMeta');
  const list = detailEl.querySelector('#roomImagesList');
  const dlBtn = detailEl.querySelector('#downloadRoomImages');
  if (!room?.name || !list) return;
  if (status) { status.className = 'status-line warn'; status.textContent = autoDownload ? 'Loading and downloading images...' : 'Loading images...'; }
  if (meta) meta.textContent = 'Loading...';
  list.className = 'loading';
  list.innerHTML = '<div class="spinner"></div><div>Fetching recroom.network page images...</div>';
  try {
    const data = await getJson(`/api/room-images?name=${encodeURIComponent(room.name)}`);
    const images = data.images || [];
    if (meta) meta.textContent = `${images.length} image${images.length === 1 ? '' : 's'} found`;
    if (dlBtn) dlBtn.disabled = images.length === 0;
    if (!images.length) {
      list.className = 'empty-state';
      list.innerHTML = `<p>${esc(data.error || 'No images found on the recroom.network page for this room.')}</p>`;
      if (status) { status.className = data.error ? 'status-line bad' : 'status-line warn'; status.textContent = data.error || 'No images found.'; }
      return;
    }
    list.className = '';
    list.innerHTML = `
      <div class="pills" style="margin-bottom:12px;"><a class="pill" href="${esc(data.pageUrl)}" target="_blank" rel="noopener noreferrer">${esc(data.pageUrl)}</a></div>
      <div class="image-grid">${images.map((url, i) => {
        const proxied = `/api/room-image-proxy?url=${encodeURIComponent(url)}&name=${encodeURIComponent((room.name || 'room') + '-' + String(i + 1))}`;
        return `<a class="image-card" href="${esc(proxied)}" target="_blank" rel="noopener noreferrer" title="Download image ${i + 1}"><img src="${esc(url)}" alt="${esc(room.name || 'Room')} image ${i + 1}" loading="lazy" onerror="this.style.opacity='.25'"><span class="mono">${i + 1}</span></a>`;
      }).join('')}</div>`;
    if (status) { status.className = 'status-line good'; status.textContent = `Found ${images.length} image(s).`; }

    if (autoDownload) {
      // Browser downloads: trigger sequentially to reduce popup-blocking issues.
      for (let i = 0; i < images.length; i++) {
        const url = images[i];
        const a = document.createElement('a');
        a.href = `/api/room-image-proxy?url=${encodeURIComponent(url)}&name=${encodeURIComponent((room.name || 'room') + '-' + String(i + 1))}`;
        a.download = '';
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
        await new Promise((r) => setTimeout(r, 250));
      }
      if (status) { status.className = 'status-line good'; status.textContent = `Triggered ${images.length} image download(s).`; }
    }
  } catch (err) {
    if (meta) meta.textContent = 'Failed';
    if (dlBtn) dlBtn.disabled = true;
    list.className = 'error-box';
    list.textContent = err.message || 'Failed to load images.';
    if (status) { status.className = 'status-line bad'; status.textContent = err.message || 'Failed to load images.'; }
  }
}

async function loadRoom(id) {
  detailMeta.textContent = `Loading room #${id}...`;
  setLoading(detailEl, "Loading room details and save files...");
  try {
    const data = await getJson(`/api/rooms/${encodeURIComponent(id)}`);
    renderRoom(data);
  } catch (err) {
    detailMeta.textContent = "Failed to load room";
    setError(detailEl, err.message || "Failed to load room details.");
  }
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  doSearch(true);
});

buildSearch.addEventListener('input', renderBuildOptions);
buildSelect.addEventListener('change', () => onBuildChange(true));
buildRefresh.addEventListener('click', () => loadBuilds());

async function loadBuilds() {
  buildMeta.textContent = 'Loading builds...';
  buildSelect.innerHTML = '<option value="">Loading builds...</option>';
  try {
    const data = await getJson('/api/builds?limit=1000');
    state.builds = data.builds || [];
    renderBuildOptions();
    if (state.buildDate) {
      buildSelect.value = state.buildDate;
      onBuildChange(false);
    } else if (state.builds[0]) {
      state.buildDate = state.builds[0].buildDate;
      buildSelect.value = state.buildDate;
      onBuildChange(false);
    }
  } catch (err) {
    buildMeta.textContent = 'Failed to load builds';
    buildSelect.innerHTML = `<option value="">Failed to load builds</option>`;
    buildCompat.innerHTML = `<div class="error-box">${esc(err.message || 'Failed to load builds')}</div>`;
  }
}

function renderBuildOptions() {
  const q = (buildSearch.value || '').trim().toLowerCase();
  const builds = state.builds.filter((b) => !q || b.buildDate.toLowerCase().includes(q) || (b.updateName || '').toLowerCase().includes(q) || String(b.buildId || '').includes(q));
  buildSelect.innerHTML = builds.map((b) => `<option value="${esc(b.buildDate)}">${esc(b.buildDate)} — ${esc(b.updateName || 'No title')}${b.buildId ? ` (#${esc(b.buildId)})` : ''}</option>`).join('') || '<option value="">No builds match</option>';
  buildMeta.textContent = `${builds.length} build${builds.length === 1 ? '' : 's'} shown`;
  if (state.buildDate && builds.some(b => b.buildDate === state.buildDate)) buildSelect.value = state.buildDate;
}

function selectedBuild() {
  return state.builds.find((b) => b.buildDate === state.buildDate) || null;
}

function onBuildChange(push = true) {
  state.buildDate = buildSelect.value || '';
  const b = selectedBuild();
  if (b) {
    buildLink.href = b.pageUrl;
    buildLink.classList.remove('unavailable');
    buildHint.textContent = `Selected build ${b.buildDate}${b.updateName ? ` — ${b.updateName}` : ''}. Compatibility is heuristic: saves created on or before this build date are considered likely importable.`;
  } else {
    buildLink.href = '#';
    buildLink.classList.add('unavailable');
  }
  detailEl.querySelectorAll('[data-check-build]').forEach((btn) => { btn.disabled = !state.buildDate; });
  writeUrl(push);
  if (state.selectedSave && state.buildDate) renderBuildCompatibility();
}

async function renderBuildCompatibility() {
  const b = selectedBuild();
  const save = state.selectedSave;
  const room = state.selectedRoom;
  if (!b || !save?.created_at) {
    buildCompat.innerHTML = `<div class="empty-state" style="padding:20px;"><p>Select a build and a room save to check compatibility.</p></div>`;
    return;
  }

  const saveTime = Date.parse(save.created_at);
  const buildTime = Date.parse(b.buildDate);
  const compatible = Number.isFinite(saveTime) && Number.isFinite(buildTime) && buildTime >= saveTime;
  const statusClass = compatible ? 'good' : 'bad';
  const statusText = compatible
    ? 'Likely importable (build was released at or after the save was created).'
    : 'Likely incompatible / risky (build was released before this save was created).';

  buildCompat.innerHTML = `
    <div class="section" style="margin:0;">
      <div class="section-head"><h3>Compatibility check</h3><span class="badge ${compatible ? 'found' : 'missing'}">${compatible ? 'Likely compatible' : 'Likely incompatible'}</span></div>
      <dl class="kv">
        <dt>Build</dt><dd><a href="${esc(b.pageUrl)}" target="_blank" rel="noopener noreferrer">${esc(b.buildDate)}</a>${b.updateName ? ` — ${esc(b.updateName)}` : ''}</dd>
        <dt>Room</dt><dd>${esc(room?.name || 'Selected room')} ${room?.id ? `<span class="mono">#${esc(room.id)}</span>` : ''}</dd>
        <dt>Save</dt><dd><span class="mono">${esc(save.key || save.id || 'unknown')}</span>${save.subroom ? ` (${esc(save.subroom)})` : ''}</dd>
        <dt>Save created</dt><dd>${esc(fmtDate(save.created_at))}</dd>
        <dt>Result</dt><dd class="status-line ${statusClass}">${esc(statusText)}</dd>
      </dl>
      <p class="muted" style="margin:14px 0 0; font-size:.84rem;">This is a heuristic check based on build/save dates. It helps avoid obvious version mismatch, but it cannot guarantee zero in-game errors for every room.</p>
    </div>
    <div class="section" style="margin-top:14px;"><div class="section-head"><h3>Popular rooms likely importable into this build</h3><span class="muted" id="compatPopularMeta">Loading...</span></div><div id="compatPopularList" class="loading"><div class="spinner"></div><div>Finding popular compatible rooms...</div></div></div>`;

  const list = $('#compatPopularList', buildCompat);
  const meta = $('#compatPopularMeta', buildCompat);
  try {
    const q = room?.name || state.q || 'a';
    const data = await getJson(`/api/rooms/compatible-popular?saveCreatedAt=${encodeURIComponent(b.buildDate)}&q=${encodeURIComponent(q)}&limit=12`);
    const rooms = data.rooms || [];
    if (meta) meta.textContent = `${rooms.length} room${rooms.length === 1 ? '' : 's'}`;
    if (!rooms.length) {
      list.className = 'empty-state';
      list.innerHTML = '<p>No popular compatible rooms found for this query.</p>';
      return;
    }
    list.className = 'save-list';
    list.innerHTML = rooms.map((r) => `
      <article class="save-card">
        <div class="save-top"><div class="save-name">${esc(r.name || 'Unnamed room')}</div><span class="badge found">${fmtNum(r.stats?.VisitCount || 0)} visits</span></div>
        <dl class="kv">
          <dt>Room</dt><dd><a href="/?q=${encodeURIComponent(r.name || '')}&room=${encodeURIComponent(r.id)}${state.buildDate ? `&build=${encodeURIComponent(state.buildDate)}` : ''}">#${esc(r.id)} ${esc(r.name || '')}</a></dd>
          <dt>Latest compatible save</dt><dd class="mono">${esc(r.selectedSave?.data_blob_key || '')}</dd>
          <dt>Save created</dt><dd>${esc(fmtDate(r.selectedSave?.created_at))}</dd>
        </dl>
      </article>`).join('');
  } catch (err) {
    if (meta) meta.textContent = 'Failed';
    list.className = 'error-box';
    list.textContent = err.message || 'Failed to load compatible rooms.';
  }
}

window.addEventListener("popstate", () => {
  readUrl();
  boot();
});

async function boot() {
  await loadBuilds();

  if (state.q) {
    searchBtn.disabled = true;
    setLoading(resultsEl, "Searching rooms...");
    try {
      const data = await getJson(`/api/search?by=name&q=${encodeURIComponent(state.q)}`);
      renderResults(data);
      if (state.roomId) {
        await loadRoom(state.roomId);
      }
    } catch (err) {
      resultsMeta.textContent = "Search failed";
      setError(resultsEl, err.message || "Search failed.");
    } finally {
      searchBtn.disabled = false;
    }
  } else {
    qInput.focus();
  }

  if (!state.archives.length) {
    getJson('/api/archives').then(d => { state.archives = d.archives || []; $("#archiveCount").textContent = String(state.archives.length || 16); }).catch(() => {});
  }
}

readUrl();
boot();
