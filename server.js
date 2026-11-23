import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");
const PORT = Number(process.env.PORT || 2026);
const RECFLARE_BASE = "https://lookup.recflare.dev";
const RECAGAIN_DATA_URL = "https://archive.recagain.site/__data.json";
const RECAGAIN_BASE = "https://archive.recagain.site";
const RR_NETWORK_BASE = "https://recroom.network";

const ARCHIVES = [
  "https://ia800904.us.archive.org/view_archive.php?archive=/13/items/recroom-cdn-room-files-1788915092376000/recroom-cdn-room-files-1788915092376000.zip",
  "https://ia800700.us.archive.org/view_archive.php?archive=/22/items/recroom-cdn-room-files-1788915092376001/recroom-cdn-room-files-1788915092376001.zip",
  "https://ia600907.us.archive.org/view_archive.php?archive=/21/items/recroom-cdn-room-files-1788915092376002/recroom-cdn-room-files-1788915092376002.zip",
  "https://ia801000.us.archive.org/view_archive.php?archive=/25/items/recroom-cdn-room-files-1788915092376003/recroom-cdn-room-files-1788915092376003.zip",
  "https://ia600100.us.archive.org/view_archive.php?archive=/28/items/recroom-cdn-room-files-1788915092376004/recroom-cdn-room-files-1788915092376004.zip",
  "https://ia600108.us.archive.org/view_archive.php?archive=/34/items/recroom-cdn-room-files-1788915092376005/recroom-cdn-room-files-1788915092376005.zip",
  "https://ia800403.us.archive.org/view_archive.php?archive=/20/items/recroom-cdn-room-files-1788915092376006/recroom-cdn-room-files-1788915092376006.zip",
  "https://ia600908.us.archive.org/view_archive.php?archive=/6/items/recroom-cdn-room-files-1788915092376007/recroom-cdn-room-files-1788915092376007.zip",
  "https://ia600809.us.archive.org/view_archive.php?archive=/14/items/recroom-cdn-room-files-1788915092376008/recroom-cdn-room-files-1788915092376008.zip",
  "https://ia800907.us.archive.org/view_archive.php?archive=/30/items/recroom-cdn-room-files-1788915092376009/recroom-cdn-room-files-1788915092376009.zip",
  "https://ia803202.us.archive.org/view_archive.php?archive=/2/items/recroom-cdn-room-files-1788915092376010/recroom-cdn-room-files-1788915092376010.zip",
  "https://ia801908.us.archive.org/view_archive.php?archive=/26/items/recroom-cdn-room-files-1788915092376011/recroom-cdn-room-files-1788915092376011.zip",
  "https://ia800805.us.archive.org/view_archive.php?archive=/25/items/recroom-cdn-room-files-1788915092376012/recroom-cdn-room-files-1788915092376012.zip",
  "https://ia600404.us.archive.org/view_archive.php?archive=/12/items/recroom-cdn-room-files-1788915092376013/recroom-cdn-room-files-1788915092376013.zip",
  "https://ia800804.us.archive.org/view_archive.php?archive=/25/items/recroom-cdn-room-files-1788915092376014/recroom-cdn-room-files-1788915092376014.zip",
  "https://ia801805.us.archive.org/view_archive.php?archive=/31/items/recroom-cdn-room-files-1788915092376015/recroom-cdn-room-files-1788915092376015.zip",
];

const ARCHIVE_ITEMS = ARCHIVES.map((viewUrl) => {
  const u = new URL(viewUrl);
  const archivePath = u.searchParams.get("archive") || "";
  // archivePath: /13/items/<item>/<item>.zip
  const parts = archivePath.split("/").filter(Boolean);
  const item = parts[2];
  const zip = parts[3];
  return {
    viewUrl,
    item,
    zip,
    downloadBase: `https://archive.org/download/${item}/${zip}/`,
  };
});

const locationCache = new Map(); // key -> { item, zip, viewUrl, downloadUrl } | null
const CACHE_TTL_MS = 1000 * 60 * 30;
const cacheTimes = new Map();

let buildsCache = { at: 0, builds: [] };
const BUILDS_CACHE_TTL_MS = 1000 * 60 * 30;

const roomImagesCache = new Map(); // name -> { at, data }
const ROOM_IMAGES_CACHE_TTL_MS = 1000 * 60 * 30;

function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(body);
}

function text(res, status, body, type = "text/plain; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type });
  res.end(body);
}

async function proxyJson(targetUrl, res) {
  try {
    const r = await fetch(targetUrl, { headers: { accept: "application/json" } });
    const body = await r.text();
    res.writeHead(r.status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(body);
  } catch (err) {
    json(res, 502, { error: `Upstream request failed: ${err.message}` });
  }
}

function normalizeRoomKey(input) {
  const raw = String(input || "").trim();
  if (!raw) return "";
  // Allow users to paste blob key, hash-like text isn't a .room file; only keys map to archives.
  const base = raw.split("/").pop().split("\\").pop();
  if (base.endsWith(".room")) return base;
  // If it looks like a blob key without extension, add .room
  if (/^[A-Za-z0-9_-]+$/.test(base) && base.length >= 8) return `${base}.room`;
  return base;
}

async function locateKey(key) {
  const k = normalizeRoomKey(key);
  if (!k || !k.endsWith(".room")) return { key: k, found: false, reason: "invalid_key" };

  const now = Date.now();
  if (locationCache.has(k) && (now - (cacheTimes.get(k) || 0)) < CACHE_TTL_MS) {
    const cached = locationCache.get(k);
    return cached ? { key: k, found: true, ...cached } : { key: k, found: false };
  }

  const checks = ARCHIVE_ITEMS.map(async (arc) => {
    const downloadUrl = arc.downloadBase + encodeURIComponent(k);
    try {
      const r = await fetch(downloadUrl, { method: "HEAD", redirect: "follow" });
      if (r.ok) return { ...arc, downloadUrl };
      // Some IA endpoints behave oddly to HEAD; fall back to GET with range.
      if (r.status === 405 || r.status === 403) {
        const g = await fetch(downloadUrl, { method: "GET", headers: { Range: "bytes=0-0" }, redirect: "follow" });
        if (g.ok || g.status === 206) return { ...arc, downloadUrl };
      }
    } catch {
      // ignore and treat as not found in this archive
    }
    return null;
  });

  const results = await Promise.all(checks);
  const found = results.find(Boolean) || null;
  locationCache.set(k, found);
  cacheTimes.set(k, now);
  return found ? { key: k, found: true, ...found } : { key: k, found: false };
}

async function handleLocate(reqUrl, res) {
  const keysParam = reqUrl.searchParams.get("keys") || "";
  const keyParam = reqUrl.searchParams.get("key") || "";
  const keys = [...new Set((keysParam ? keysParam.split(",") : [keyParam]).map(normalizeRoomKey).filter(Boolean))].slice(0, 25);
  if (!keys.length) return json(res, 400, { error: "Provide key or keys query parameter" });
  const located = await Promise.all(keys.map(locateKey));
  const map = {};
  for (const item of located) map[item.key] = item;
  json(res, 200, { results: map, archives: ARCHIVE_ITEMS.map(a => ({ item: a.item, zip: a.zip, viewUrl: a.viewUrl })) });
}

async function handleDownload(reqUrl, res) {
  const key = normalizeRoomKey(reqUrl.searchParams.get("key") || "");
  if (!key) return text(res, 400, "Missing key");
  const loc = await locateKey(key);
  if (!loc.found) return text(res, 404, `File not found in configured archives: ${key}`);
  res.writeHead(302, { Location: loc.downloadUrl, "Cache-Control": "no-store" });
  res.end();
}

async function getRecAgainBuilds() {
  const now = Date.now();
  if (buildsCache.builds.length && now - buildsCache.at < BUILDS_CACHE_TTL_MS) return buildsCache.builds;
  const r = await fetch(RECAGAIN_DATA_URL, { headers: { accept: "application/json" } });
  if (!r.ok) throw new Error(`RecAgain data request failed: ${r.status}`);
  const j = await r.json();
  const d = j?.nodes?.[1]?.data;
  if (!Array.isArray(d) || !Array.isArray(d[5])) throw new Error("Unexpected RecAgain data format");
  const builds = d[5].map((ref) => {
    const o = d[ref];
    return {
      manifestId: String(d[o[1]]),
      buildId: d[o[2]] ?? null,
      buildDate: d[o[3]],
      updateName: d[o[4]] || "",
      status: d[o[7]] || "unknown",
    };
  }).filter((b) => b.status === "ready" && b.buildDate);
  buildsCache = { at: now, builds };
  return builds;
}

function parseRecAgainDate(value) {
  if (!value) return NaN;
  // RecAgain uses YYYY-MM-DDTHH-MM-SSZ; convert to ISO for Date.parse.
  const iso = String(value).replace(/T(\d{2})-(\d{2})-(\d{2})Z$/, "T$1:$2:$3Z");
  return Date.parse(iso);
}

function buildCompatibility(buildDate, saveCreatedAt) {
  const buildTime = parseRecAgainDate(buildDate);
  const saveTime = Date.parse(saveCreatedAt);
  if (!Number.isFinite(buildTime) || !Number.isFinite(saveTime)) return { compatible: false, reason: "unknown_date" };
  // Heuristic: a save can generally be imported into builds released at or after the save was created.
  // This avoids obvious future-save incompatibility; exact engine compatibility can still vary.
  const compatible = buildTime >= saveTime;
  return {
    compatible,
    reason: compatible ? "build_released_after_save" : "build_released_before_save",
  };
}

async function handleBuildCompatibility(reqUrl, res) {
  const saveCreatedAt = reqUrl.searchParams.get("saveCreatedAt") || "";
  const limit = Math.min(Math.max(Number(reqUrl.searchParams.get("limit") || 60), 1), 200);
  if (!saveCreatedAt) return json(res, 400, { error: "Missing saveCreatedAt" });
  try {
    const builds = await getRecAgainBuilds();
    const candidates = builds
      .map((b) => ({ ...b, ...buildCompatibility(b.buildDate, saveCreatedAt) }))
      .filter((b) => b.compatible)
      .sort((a, b) => parseRecAgainDate(b.buildDate) - parseRecAgainDate(a.buildDate))
      .slice(0, limit)
      .map((b) => ({
        ...b,
        pageUrl: `${RECAGAIN_BASE}/${b.buildDate}/`,
      }));
    json(res, 200, { saveCreatedAt, count: candidates.length, builds: candidates });
  } catch (err) {
    json(res, 502, { error: err.message || "Failed to load build data" });
  }
}

async function handleBuilds(reqUrl, res) {
  const q = (reqUrl.searchParams.get("q") || "").trim().toLowerCase();
  const limit = Math.min(Math.max(Number(reqUrl.searchParams.get("limit") || 600), 1), 1000);
  try {
    const builds = await getRecAgainBuilds();
    const filtered = (q ? builds.filter((b) => b.buildDate.toLowerCase().includes(q) || b.updateName.toLowerCase().includes(q) || String(b.buildId || '').includes(q)) : builds)
      .sort((a, b) => parseRecAgainDate(b.buildDate) - parseRecAgainDate(a.buildDate))
      .slice(0, limit)
      .map((b) => ({ ...b, pageUrl: `${RECAGAIN_BASE}/${b.buildDate}/` }));
    json(res, 200, { count: filtered.length, builds: filtered });
  } catch (err) {
    json(res, 502, { error: err.message || "Failed to load builds" });
  }
}

function extractRecNetImages(html) {
  const urls = new Set();
  const re = /https:\/\/(?:img\.recroom\.network|img\.rec\.net|cdn\.rec\.net)\/[^"'\\s<>\\)]+/gi;
  for (const m of html.matchAll(re)) {
    let u = m[0].replace(/&amp;/g, "&");
    if (!u.startsWith("http")) continue;
    urls.add(u);
  }
  return [...urls];
}

async function fetchRoomNetworkImages(roomName) {
  const name = String(roomName || "").trim();
  if (!name) return { roomName: name, pageUrl: null, images: [], error: "Missing room name" };
  const cacheKey = name.toLowerCase();
  const now = Date.now();
  const cached = roomImagesCache.get(cacheKey);
  if (cached && now - cached.at < ROOM_IMAGES_CACHE_TTL_MS) return cached.data;

  const slug = encodeURIComponent(name);
  const pageUrl = `${RR_NETWORK_BASE}/room/${slug}`;
  try {
    const r = await fetch(pageUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      redirect: "follow",
    });
    const html = await r.text();
    if (!r.ok) {
      const data = { roomName: name, pageUrl, images: [], error: `recroom.network returned ${r.status}` };
      roomImagesCache.set(cacheKey, { at: now, data });
      return data;
    }
    // Filter obvious non-room assets (logos/icons) lightly; keep img.recroom.network/rec.net CDN images.
    const images = extractRecNetImages(html).filter((u) => !/logo|favicon|icon/i.test(u));
    const data = { roomName: name, pageUrl, images, count: images.length };
    roomImagesCache.set(cacheKey, { at: now, data });
    return data;
  } catch (err) {
    const data = { roomName: name, pageUrl, images: [], error: err.message || "Failed to fetch recroom.network page" };
    roomImagesCache.set(cacheKey, { at: now, data });
    return data;
  }
}

async function handleRoomImages(reqUrl, res) {
  const name = (reqUrl.searchParams.get("name") || "").trim();
  if (!name) return json(res, 400, { error: "Missing name parameter" });
  const data = await fetchRoomNetworkImages(name);
  json(res, 200, data);
}

async function handleRoomImageProxy(reqUrl, res) {
  const url = (reqUrl.searchParams.get("url") || "").trim();
  if (!/^https:\/\/(img\.recroom\.network|img\.rec\.net|cdn\.rec\.net)\//i.test(url)) {
    return text(res, 400, "Invalid or disallowed image URL");
  }
  try {
    const r = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept": "image/*,*/*;q=0.8",
      },
      redirect: "follow",
    });
    if (!r.ok) return text(res, r.status, `Failed to fetch image: ${r.status}`);
    const buf = Buffer.from(await r.arrayBuffer());
    const contentType = r.headers.get("content-type") || "application/octet-stream";
    const name = (reqUrl.searchParams.get("name") || "room-image").replace(/[^a-z0-9._-]+/gi, "_");
    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": buf.length,
      "Cache-Control": "public, max-age=3600",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Access-Control-Allow-Origin": "*",
    });
    res.end(buf);
  } catch (err) {
    text(res, 502, err.message || "Image proxy failed");
  }
}

async function handlePopularCompatible(reqUrl, res) {
  const saveCreatedAt = reqUrl.searchParams.get("saveCreatedAt") || "";
  const q = (reqUrl.searchParams.get("q") || "").trim();
  const limit = Math.min(Math.max(Number(reqUrl.searchParams.get("limit") || 12), 1), 25);
  if (!saveCreatedAt) return json(res, 400, { error: "Missing saveCreatedAt" });
  if (!q) return json(res, 400, { error: "Missing q" });
  try {
    const searchUrl = `${RECFLARE_BASE}/api/search?by=name&q=${encodeURIComponent(q)}`;
    const sr = await fetch(searchUrl, { headers: { accept: "application/json" } });
    const searchData = await sr.json().catch(() => ({}));
    if (!sr.ok) return json(res, sr.status, searchData);
    const rooms = (searchData.results || []).slice(0, 12);
    const detailed = await Promise.all(rooms.map(async (room) => {
      try {
        const rr = await fetch(`${RECFLARE_BASE}/api/rooms/${encodeURIComponent(room.id)}`, { headers: { accept: "application/json" } });
        const rd = await rr.json().catch(() => null);
        if (!rr.ok || !rd) return null;
        const saves = Array.isArray(rd.saves) ? rd.saves : [];
        const subrooms = Array.isArray(rd.subrooms) ? rd.subrooms : [];
        const currentIds = new Set(subrooms.map((s) => String(s.current_save_id)).filter(Boolean));
        const candidates = saves
          .filter((s) => s?.data_blob_key && s?.created_at)
          .map((s) => ({ ...s, isCurrent: currentIds.has(String(s.id)) }))
          .filter((s) => Date.parse(s.created_at) <= Date.parse(saveCreatedAt))
          .sort((a, b) => (Number(b.isCurrent) - Number(a.isCurrent)) || (Date.parse(b.created_at) - Date.parse(a.created_at)));
        const best = candidates[0];
        if (!best) return null;
        return {
          id: room.id,
          name: room.name,
          image_filename: room.image_filename,
          stats: room.stats || {},
          selectedSave: {
            id: best.id,
            created_at: best.created_at,
            data_blob_key: best.data_blob_key,
            subroom_id: best.subroom_id,
            isCurrent: !!best.isCurrent,
          },
        };
      } catch {
        return null;
      }
    }));
    const filtered = detailed.filter(Boolean)
      .sort((a, b) => Number(b.stats?.VisitCount || 0) - Number(a.stats?.VisitCount || 0))
      .slice(0, limit);
    json(res, 200, { saveCreatedAt, q, count: filtered.length, rooms: filtered });
  } catch (err) {
    json(res, 502, { error: err.message || "Failed to find compatible rooms" });
  }
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

async function serveStatic(pathname, res) {
  let rel = pathname === "/" ? "/index.html" : pathname;
  const safe = path.normalize(rel).replace(/^([\\/])+/, "");
  const filePath = path.join(PUBLIC_DIR, safe);
  if (!filePath.startsWith(PUBLIC_DIR)) return text(res, 403, "Forbidden");
  try {
    const data = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream", "Cache-Control": ext === ".html" ? "no-store" : "public, max-age=3600" });
    res.end(data);
  } catch {
    if (!path.extname(rel)) {
      try {
        const data = await fs.readFile(path.join(PUBLIC_DIR, "index.html"));
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        return res.end(data);
      } catch {}
    }
    text(res, 404, "Not found");
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const { pathname } = reqUrl;

    if (req.method === "OPTIONS") {
      res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,OPTIONS", "Access-Control-Allow-Headers": "Content-Type" });
      return res.end();
    }

    if (pathname === "/api/search") {
      const by = reqUrl.searchParams.get("by") || "name";
      const q = reqUrl.searchParams.get("q") || "";
      if (!q) return json(res, 400, { error: "Missing q parameter" });
      return proxyJson(`${RECFLARE_BASE}/api/search?by=${encodeURIComponent(by)}&q=${encodeURIComponent(q)}`, res);
    }

    if (pathname.startsWith("/api/rooms/")) {
      const id = pathname.split("/").pop();
      if (!id) return json(res, 400, { error: "Missing room id" });
      return proxyJson(`${RECFLARE_BASE}/api/rooms/${encodeURIComponent(id)}`, res);
    }

    if (pathname === "/api/locate") return handleLocate(reqUrl, res);
    if (pathname === "/api/archives") return json(res, 200, { archives: ARCHIVE_ITEMS.map(a => ({ item: a.item, zip: a.zip, viewUrl: a.viewUrl })) });
    if (pathname === "/api/builds") return handleBuilds(reqUrl, res);
    if (pathname === "/api/builds/compatible") return handleBuildCompatibility(reqUrl, res);
    if (pathname === "/api/rooms/compatible-popular") return handlePopularCompatible(reqUrl, res);
    if (pathname === "/api/room-images") return handleRoomImages(reqUrl, res);
    if (pathname === "/api/room-image-proxy") return handleRoomImageProxy(reqUrl, res);
    if (pathname === "/download") return handleDownload(reqUrl, res);

    if (req.method !== "GET") return text(res, 405, "Method not allowed");
    return serveStatic(pathname, res);
  } catch (err) {
    json(res, 500, { error: err.message || "Internal server error" });
  }
});

server.listen(PORT, () => {
  console.log(`Room lookup running at http://localhost:${PORT}`);
});
