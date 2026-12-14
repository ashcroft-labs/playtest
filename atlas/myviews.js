"use strict";
// My views: the reader's own pins, zones and routes drawn over the atlas. A view is a named set of them.
// Views are kept in this browser (localStorage). A view travels as a link (its data packed into the address) or as an
// exported JSON file; published.js ships views with the page for every reader (read-only there, "Copy" makes an own one).
// Everything that comes from a link or a file is treated as data: sizes are capped and every string is escaped when drawn.
window.MV = (function () {
  const KEY = "angold-atlas.views.v1";
  const COLORS = ["#d93025", "#e37400", "#f4b400", "#188038", "#00897b", "#1a73e8", "#9334e6", "#ad1457", "#5d4037", "#3c4043"];
  const ICONS = ["★", "⚑", "✚", "⚔", "☠", "⛪", "🏰", "🏠", "⛺", "⚓", "⛏", "🌲", "⛰", "🌊", "🌉", "🚪", "💰", "🔥", "🐺", "🐻", "🦌", "🐉", "🌾", "👁", "❗", "❓"];
  const SIZE = {s: 20, m: 26, l: 34};
  const KIND = {pin: "Pin", zone: "Zone", route: "Route"};
  const uid = () => Math.random().toString(36).slice(2, 10);
  const num = (v, d) => (v !== null && v !== "" && Number.isFinite(+v) ? +v : d);
  const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v) ? v : d);
  const strip = (k, v) => (k === "id" || k[0] === "_" ? undefined : v);   // what never goes into a file, a link or storage
  const r1 = v => +(+v).toFixed(1);

  // ---------- the data
  function normItem(r) {
    if (!r || !KIND[r.type]) return null;
    const it = {id: uid(), type: r.type, name: String(r.name || "").slice(0, 80), color: hex(r.color, COLORS[0]), note: String(r.note || "").slice(0, 2000), label: r.label !== false};
    if (it.type === "pin") {
      it.x = num(r.x, NaN); it.z = num(r.z, NaN);
      if (isNaN(it.x) || isNaN(it.z)) return null;
      it.icon = String(r.icon == null ? "★" : r.icon).slice(0, 4);
      it.shape = ["pin", "round", "square"].includes(r.shape) ? r.shape : "pin";
      it.size = SIZE[r.size] ? r.size : "m";
    } else {
      it.pts = (Array.isArray(r.pts) ? r.pts : []).slice(0, 400).map(p => [num(p && p[0], NaN), num(p && p[1], NaN)]).filter(p => !isNaN(p[0]) && !isNaN(p[1]));
      if (it.pts.length < (it.type === "zone" ? 3 : 2)) return null;
      it.dash = !!r.dash;
      if (it.type === "zone") it.fill = Math.min(0.8, Math.max(0, num(r.fill, 0.2)));
      else it.width = Math.min(12, Math.max(1, num(r.width, 4)));
    }
    return it;
  }
  function normView(r) {
    r = r || {};
    return {id: uid(), name: String(r.name || "Untitled view").slice(0, 60), visible: r.visible !== false, items: (Array.isArray(r.items) ? r.items : []).slice(0, 500).map(normItem).filter(Boolean)};
  }
  let mine = [], active = -1, pubOff = {};
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || "null");
    if (d && Array.isArray(d.views)) { mine = d.views.map(normView); active = Math.min(mine.length - 1, num(d.active, 0)); pubOff = d.pubOff || {}; }
  } catch (err) { /* nothing saved, or storage is closed to this page */ }
  const pub = (window.ATLAS_PUBLISHED || []).map(normView);
  let shared = null;                                       // a view that arrived in the link
  const last = {color: COLORS[0], icon: "★", shape: "pin", size: "m"};   // the next new item starts like the last one edited
  let saveTimer = 0;
  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify({version: 1, active, pubOff, views: mine}, strip)); }
      catch (err) { say("This browser would not save your views (private window, or storage is blocked). Export them to keep them.", 6000); }
    }, 250);
  }
  const isMine = v => mine.includes(v);
  const shown = v => (isMine(v) ? v.visible : v === shared ? true : !pubOff[v.name]);
  function freeName(name) { let n = name, k = 2; while (mine.some(v => v.name === n)) n = `${name} (${k++})`; return n; }

  // ---------- measures
  function length(pts, closed) { let d = 0; for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (closed) d += Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]); return d; }
  function area(pts) { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]; return Math.abs(a) / 2; }
  const areaText = a => (a >= 10000 ? (a / 10000).toFixed(1) + " ha" : a.toFixed(0) + " m²");
  const lenText = d => (d >= 1000 ? (d / 1000).toFixed(2) + " km" : d.toFixed(0) + " m");
  function anchor(it) {   // where a shape's name sits
    const p = it.pts;
    if (it.type === "zone") {
      let a = 0, cx = 0, cz = 0;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const f = p[j][0] * p[i][1] - p[i][0] * p[j][1]; a += f; cx += (p[j][0] + p[i][0]) * f; cz += (p[j][1] + p[i][1]) * f; }
      if (Math.abs(a) > 1) return [cx / (3 * a), cz / (3 * a)];
      return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
    }
    let half = length(p) / 2;
    for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (half <= d && d > 0) { const t = half / d; return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t]; } half -= d; }
    return p[0];
  }
  function brief(it) { return it.type === "pin" ? "pin" : it.type === "zone" ? areaText(area(it.pts)) : lenText(length(it.pts)); }
  function meta(it) {
    if (it.type === "pin") { const e = heightAt(it.x, it.z), land = e != null && e > A.sea; return `x ${it.x.toFixed(0)}, z ${it.z.toFixed(0)}` + (e == null ? "" : ` · ${e.toFixed(0)} m`) + (land ? ` · zone level ${levelAt(it.x, it.z)}` : ""); }
    if (it.type === "zone") return `${areaText(area(it.pts))} · edge ${lenText(length(it.pts, true))}`;
    const d = length(it.pts);
    return `${lenText(d)} · walk ${(d / 1.4 / 60).toFixed(1)} min · run ${(d / 5.5 / 60).toFixed(1)} min · gallop ${(d / 9 / 60).toFixed(1)} min`;
  }

  // ---------- drawing on the map
  map.createPane("mine").style.zIndex = 450;
  const svg = L.svg({pane: "mine"});                       // own shapes are SVG: only their painted parts take the mouse
  const groups = new Map();                                // view -> its layer group
  const handles = L.layerGroup().addTo(map);
  let sel = null;                                          // {v, it}: the own item being edited
  let mode = null, draft = [], draftLayer = null;          // drawing a new pin, zone or route
  function pinIcon(it, on) {
    const s = SIZE[it.size] || SIZE.m, tip = it.shape === "pin";
    return L.divIcon({className: "", iconSize: [0, 0], html: `<div class="mp ${tip ? "tip" : it.shape}${on ? " on" : ""}" style="width:${s}px;height:${s}px;margin-left:${-s / 2}px;margin-top:${tip ? -Math.round(s * 1.207) : -s / 2}px;background:${it.color};font-size:${Math.round(s * 0.52)}px"><b>${esc(it.icon)}</b></div>`});
  }
  function nameLabel(it, at) {
    const s = SIZE[it.size] || SIZE.m;
    const css = it.type === "pin" ? `transform:translate(-50%, ${it.shape === "pin" ? 4 : s / 2 + 3}px);font-size:12px;font-weight:700`
      : it.type === "zone" ? "font-size:13px;font-weight:800;letter-spacing:.04em" : "font-size:12px;font-weight:700;font-style:italic";
    return L.marker(ll(at[0], at[1]), {pane: "labels", interactive: false, keyboard: false, icon: L.divIcon({className: "", iconSize: [0, 0], html: `<div class="lbl" style="${css};color:${it.color}">${esc(it.name)}</div>`})});
  }
  function card(v, it) {   // what a reader sees on a view that is not theirs to edit
    return `<h3>${esc(it.name || KIND[it.type])}</h3><div class="k">${KIND[it.type]} · ${esc(v.name)}</div>` + (it.note ? `<div class="why">${esc(it.note).replace(/\n/g, "<br>")}</div>` : "") + `<div class="k" style="margin-top:6px">${esc(meta(it))}</div>`;
  }
  function addItem(g, v, it) {
    const own = isMine(v), on = !!sel && sel.it === it;
    let main, at;
    if (it.type === "pin") {
      main = L.marker(ll(it.x, it.z), {icon: pinIcon(it, on), draggable: own && on, keyboard: false, zIndexOffset: on ? 1500 : 500});
      at = [it.x, it.z];
      if (own && on) main.on("dragend", () => { const p = main.getLatLng(); it.x = r1(p.lng); it.z = r1(-p.lat); changed(v); });
    } else {
      const pts = it.pts.map(p => ll(p[0], p[1])), zone = it.type === "zone";
      const st = {pane: "mine", renderer: svg, color: it.color, weight: zone ? (on ? 4 : 2.5) : it.width + (on ? 1.5 : 0), dashArray: it.dash ? (zone ? "8 7" : `${it.width * 2} ${it.width * 2.2}`) : null, lineJoin: "round", lineCap: "round"};
      if (!zone) { it._case = L.polyline(pts, {pane: "mine", renderer: svg, color: "#fff", opacity: 0.85, weight: st.weight + 3, lineJoin: "round", lineCap: "round", interactive: false}); g.addLayer(it._case); }
      main = zone ? L.polygon(pts, Object.assign(st, {fillColor: it.color, fillOpacity: it.fill})) : L.polyline(pts, st);
      at = anchor(it);
    }
    it._layer = main;
    if (own) main.on("click", e => { if (mode || measuring) return; L.DomEvent.stopPropagation(e); select(v, it); });
    else main.bindPopup(() => card(v, it), {maxWidth: 320, offset: it.type === "pin" && it.shape === "pin" ? [0, -SIZE[it.size]] : [0, 0]});
    if (!it.label || !it.name) main.bindTooltip(esc(it.name || KIND[it.type]), {sticky: it.type !== "pin", direction: "top", offset: it.type === "pin" && it.shape === "pin" ? [0, -SIZE[it.size]] : [0, -6]});
    g.addLayer(main);
    if (it.label && it.name) g.addLayer(nameLabel(it, at));
  }
  function redraw(v) {
    let g = groups.get(v);
    if (!g) { g = L.layerGroup(); groups.set(v, g); }
    g.clearLayers();
    if (!shown(v)) { map.removeLayer(g); return; }
    for (const it of v.items) addItem(g, v, it);
    g.addTo(map);
  }
  function drop(v) { const g = groups.get(v); if (g) { map.removeLayer(g); groups.delete(v); } }
  function drawHandles() {   // the corners of the selected zone or route: drag to move, drag a small one to add, right-click to remove
    handles.clearLayers();
    if (!sel || sel.it.type === "pin") return;
    const {v, it} = sel, n = it.pts.length, closed = it.type === "zone", min = closed ? 3 : 2;
    const mk = (x, z, i, mid) => {
      const h = L.marker(ll(x, z), {draggable: true, keyboard: false, zIndexOffset: mid ? 1900 : 2000, icon: L.divIcon({className: "", iconSize: [0, 0], html: `<div class="vh${mid ? " mid" : ""}" style="border-color:${it.color}"></div>`})});
      let fresh = mid;
      h.on("dragstart", () => { if (fresh) { it.pts.splice(i, 0, [x, z]); fresh = false; } });
      h.on("drag", () => { const p = h.getLatLng(); it.pts[i] = [r1(p.lng), r1(-p.lat)]; const q = it.pts.map(c => ll(c[0], c[1])); it._layer.setLatLngs(q); if (it._case) it._case.setLatLngs(q); });
      h.on("dragend", () => changed(v));
      if (!mid) h.on("contextmenu", () => { if (it.pts.length > min) { it.pts.splice(i, 1); changed(v); } else say(`A ${it.type} keeps at least ${min} points.`, 2500); });
      handles.addLayer(h);
    };
    for (let i = 0; i < n; i++) mk(it.pts[i][0], it.pts[i][1], i, false);
    for (let i = 0; i < (closed ? n : n - 1); i++) { const a = it.pts[i], b = it.pts[(i + 1) % n]; mk((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, i + 1, true); }
  }
  function changed(v, typing) {   // typing: a field of the open editor changed, so the panel keeps its inputs
    redraw(v); drawHandles(); saveSoon();
    if (typing) syncRow(); else render();
  }
  function select(v, it) {
    const old = sel;
    sel = it ? {v, it} : null;
    if (old && (!sel || old.v !== v)) redraw(old.v);
    if (sel) { active = mine.indexOf(v); v.visible = true; redraw(v); openTab(); }
    drawHandles(); render();
  }
  function fit(v) {
    const pts = [];
    for (const it of v.items) { if (it.type === "pin") pts.push(ll(it.x, it.z)); else for (const p of it.pts) pts.push(ll(p[0], p[1])); }
    if (!pts.length) return;
    if (pts.length === 1) map.flyTo(pts[0], Math.max(map.getZoom(), 1.5)); else map.flyToBounds(L.latLngBounds(pts).pad(0.15), Object.assign({maxZoom: 2.5}, PAD));
  }
  function show(it) {
    if (it.type === "pin") map.flyTo(ll(it.x, it.z), Math.max(map.getZoom(), 1.5), {duration: 0.5});
    else map.flyToBounds(L.latLngBounds(it.pts.map(p => ll(p[0], p[1]))).pad(0.3), Object.assign({maxZoom: 2.5, duration: 0.5}, PAD));
  }

  // ---------- drawing a new one
  const toast = document.getElementById("toast"); let toastTimer = 0;
  function say(text, ms) { clearTimeout(toastTimer); toast.textContent = text; toast.style.display = text ? "block" : "none"; if (text && ms) toastTimer = setTimeout(() => { toast.style.display = "none"; }, ms); }
  function newView(name) { mine.push({id: uid(), name: freeName(name || "View " + (mine.length + 1)), visible: true, items: []}); active = mine.length - 1; saveSoon(); }
  function start(m) {
    if (measuring) document.getElementById("measure").click();
    stop();
    if (active < 0) newView();
    if (sel) select(null);
    mode = m; map.getContainer().style.cursor = "crosshair";
    say(m === "pin" ? "Click the map to drop the pin. Esc cancels." : m === "zone" ? "Click the corners of the zone. Double-click or Enter finishes, Backspace takes a corner back, Esc cancels." : "Click along the route. Double-click or Enter finishes, Backspace takes a point back, Esc cancels.");
    render();
  }
  function stop() { mode = null; draft = []; if (draftLayer) { map.removeLayer(draftLayer); draftLayer = null; } map.getContainer().style.cursor = ""; say(""); }
  function drawDraft(cursor) {
    if (draftLayer) map.removeLayer(draftLayer);
    const pts = draft.concat(cursor ? [cursor] : []).map(p => ll(p[0], p[1]));
    const st = {pane: "mine", renderer: svg, color: last.color, weight: 3, dashArray: "6 6", interactive: false};
    const parts = [mode === "zone" && pts.length > 2 ? L.polygon(pts, Object.assign({fillOpacity: 0.12}, st)) : L.polyline(pts, st)];
    for (const p of draft) parts.push(L.circleMarker(ll(p[0], p[1]), {pane: "mine", renderer: svg, radius: 4, color: last.color, fillColor: "#fff", fillOpacity: 1, weight: 2, interactive: false}));
    draftLayer = L.layerGroup(parts).addTo(map);
  }
  function add(type, geom) {
    const it = normItem(Object.assign({type, name: "", color: last.color, icon: last.icon, shape: last.shape, size: last.size}, geom));
    mine[active].items.push(it); mine[active].visible = true;
    return it;
  }
  function finish() {
    const min = mode === "zone" ? 3 : 2;
    if (draft.length < min) { say(`A ${mode} needs at least ${min} points. Keep clicking, or Esc to cancel.`); return; }
    const it = add(mode, {pts: draft.slice()});
    stop(); saveSoon(); select(mine[active], it); focusName();
  }
  map.on("click", e => {
    if (measuring) return;
    if (!mode) { if (sel) select(null); return; }
    const x = r1(e.latlng.lng), z = r1(-e.latlng.lat);
    if (mode === "pin") { const it = add("pin", {x, z}); stop(); saveSoon(); select(mine[active], it); focusName(); return; }
    const prev = draft[draft.length - 1];
    if (prev && map.latLngToContainerPoint(ll(prev[0], prev[1])).distanceTo(e.containerPoint) < 4) return;   // the second click of a double-click
    draft.push([x, z]); drawDraft();
  });
  map.on("dblclick", () => { if (mode === "zone" || mode === "route") finish(); });
  map.on("mousemove", e => { if (draft.length) drawDraft([e.latlng.lng, -e.latlng.lat]); });
  document.getElementById("measure").addEventListener("click", () => { if (mode) { stop(); render(); } });
  document.addEventListener("keydown", e => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    if (e.key === "Escape") { if (mode) { stop(); render(); } else if (typing) e.target.blur(); else if (sel) select(null); return; }
    if (typing) return;
    if (e.key === "Enter" && (mode === "zone" || mode === "route")) finish();
    if (e.key === "Backspace" && draft.length) { draft.pop(); drawDraft(); }
  });

  // ---------- the panel
  const pane = document.getElementById("mine");
  function openTab() { const b = document.querySelector('#tabs button[data-p="mine"]'); if (!b.classList.contains("on")) b.click(); }
  function focusName() { const i = pane.querySelector('.mved [data-f="name"]'); if (i) i.focus(); }
  function editor(it) {
    const others = mine.map((v, i) => [v, i]).filter(([, i]) => i !== active);
    let h = `<div class="mved"><label>Name<input type="text" data-f="name" value="${esc(it.name)}" maxlength="80" placeholder="What is here?"></label>`;
    h += `<label class="chk"><input type="checkbox" data-f="label" ${it.label ? "checked" : ""}>Write the name on the map</label>`;
    h += `<label>Colour<div class="sws">${COLORS.map(c => `<button data-c="${c}" style="background:${c}" title="${c}"></button>`).join("")}<input type="color" data-f="color" value="${it.color}" title="Any colour"></div></label>`;
    if (it.type === "pin") {
      h += `<label>Icon<div class="ics">${ICONS.map(c => `<button data-ic="${c}">${c}</button>`).join("")}<input type="text" data-f="icon" value="${esc(it.icon)}" maxlength="4" title="Or type your own: a letter, a number, an emoji"></div></label>`;
      h += `<div class="two"><label>Shape<select data-f="shape">${[["pin", "Pin"], ["round", "Round"], ["square", "Square"]].map(([k, n]) => `<option value="${k}" ${it.shape === k ? "selected" : ""}>${n}</option>`).join("")}</select></label>`;
      h += `<label>Size<select data-f="size">${[["s", "Small"], ["m", "Medium"], ["l", "Large"]].map(([k, n]) => `<option value="${k}" ${it.size === k ? "selected" : ""}>${n}</option>`).join("")}</select></label></div>`;
    } else if (it.type === "zone") {
      h += `<label>Fill<input type="range" data-f="fill" min="0" max="0.6" step="0.05" value="${it.fill}"></label><label class="chk"><input type="checkbox" data-f="dash" ${it.dash ? "checked" : ""}>Dashed edge</label>`;
    } else {
      h += `<label>Width<input type="range" data-f="width" min="2" max="10" step="1" value="${it.width}"></label><label class="chk"><input type="checkbox" data-f="dash" ${it.dash ? "checked" : ""}>Dashed line</label>`;
    }
    h += `<label>Note<textarea data-f="note" maxlength="2000" placeholder="Anything worth remembering about it">${esc(it.note)}</textarea></label>`;
    h += `<div class="meta">${esc(meta(it))}</div>`;
    h += `<div class="hint">${it.type === "pin" ? "Drag the pin on the map to move it." : "Drag a white handle to move a corner, drag a small handle to add one, right-click a corner to remove it."}</div>`;
    if (others.length) h += `<label>In view<select data-f="moveview"><option value="${active}">${esc(mine[active].name)}</option>${others.map(([v, i]) => `<option value="${i}">${esc(v.name)}</option>`).join("")}</select></label>`;
    h += `<div class="mvbar small"><button data-a="done">Done</button><button data-a="delitem">Delete</button></div></div>`;
    return h;
  }
  function render() {
    let h = `<div class="mvbar"><button data-a="new" title="Start a new, empty view">＋ New view</button><button data-a="import" title="Load views from an exported file">Import</button>${mine.length ? '<button data-a="exportall" title="Save all my views to one file">Export all</button>' : ""}</div>`;
    if (!mine.length) h += '<div class="mvhelp">A view is your own set of pins, zones and routes drawn over the map: mark places, sketch regions, plan roads. Start one with New view, or just pick a tool:</div><div class="mvbar draw"><button data-a="pin">📍 Pin</button><button data-a="zone">⬠ Zone</button><button data-a="route">〰 Route</button></div>';
    else h += "<h4>My views</h4>";
    mine.forEach((v, i) => {
      h += `<div class="mvv${i === active ? " act" : ""}" data-v="${i}"><input type="checkbox" data-vis="${i}" ${v.visible ? "checked" : ""} title="Show on the map"><span class="nm">${esc(v.name)}</span><span class="n">${v.items.length || ""}</span><button data-a="fit" data-v="${i}" title="Show the whole view">⤢</button></div>`;
      if (i !== active) return;
      h += `<div class="mvact"><input type="text" class="mvname" data-f="vname" value="${esc(v.name)}" maxlength="60" title="Rename this view">`;
      h += `<div class="mvbar draw">${[["pin", "📍 Pin"], ["zone", "⬠ Zone"], ["route", "〰 Route"]].map(([k, n]) => `<button data-a="${k}" class="${mode === k ? "on" : ""}">${n}</button>`).join("")}</div>`;
      h += '<div class="mvbar small"><button data-a="link" title="A link that opens the map with this view on it">Share link</button><button data-a="export" title="Save this view to a file">Export</button><button data-a="dup">Duplicate</button><button data-a="delview">Delete view</button></div><div id="mvlink"></div>';
      v.items.forEach((it, k) => {
        const on = !!sel && sel.it === it;
        h += `<div class="place mvi${on ? " sel" : ""}" data-i="${k}"><span class="dot" style="background:${it.color}"></span><span class="nm">${esc(it.name || "Unnamed " + KIND[it.type].toLowerCase())}</span><small>${esc(brief(it))}</small></div>`;
        if (on) h += editor(it);
      });
      if (!v.items.length) h += '<div class="mvhelp">Empty. Pick Pin, Zone or Route, then click the map.</div>';
      h += "</div>";
    });
    if (shared) h += `<h4>Sent to you</h4><div class="mvv"><span class="nm">${esc(shared.name)}</span><span class="n">${shared.items.length}</span><button data-a="fits" title="Show the whole view">⤢</button></div><div class="mvbar small" style="padding-left:16px"><button data-a="keep">Save to my views</button><button data-a="dismiss">Dismiss</button></div>`;
    if (pub.length) { h += "<h4>Published with this map</h4>"; pub.forEach((v, i) => { h += `<div class="mvv"><input type="checkbox" data-pvis="${i}" ${pubOff[v.name] ? "" : "checked"} title="Show on the map"><span class="nm">${esc(v.name)}</span><span class="n">${v.items.length}</span><button data-a="fitp" data-p="${i}" title="Show the whole view">⤢</button><button data-a="copy" data-p="${i}" title="Make my own copy to edit">Copy</button></div>`; }); }
    h += '<div class="mvhelp">Your views are saved in this browser only. Share link or Export passes one on.</div>';
    pane.innerHTML = h;
    marks();
  }
  function marks() {   // which swatch and icon are the chosen ones
    if (!sel) return;
    pane.querySelectorAll("[data-c]").forEach(b => b.classList.toggle("on", b.dataset.c.toLowerCase() === sel.it.color.toLowerCase()));
    pane.querySelectorAll("[data-ic]").forEach(b => b.classList.toggle("on", b.dataset.ic === sel.it.icon));
  }
  function syncRow() {
    if (!sel) return;
    const row = pane.querySelector(".mvi.sel"), it = sel.it;
    if (row) { row.querySelector(".dot").style.background = it.color; row.querySelector(".nm").textContent = it.name || "Unnamed " + KIND[it.type].toLowerCase(); row.querySelector("small").textContent = brief(it); }
    const m = pane.querySelector(".mved .meta"); if (m) m.textContent = meta(it);
    marks();
  }
  function remember(it) { last.color = it.color; if (it.type === "pin") { last.icon = it.icon; last.shape = it.shape; last.size = it.size; } }
  pane.addEventListener("input", e => {
    const t = e.target, f = t.dataset.f;
    if (!f) return;
    if (f === "vname") { mine[active].name = t.value.slice(0, 60) || "Untitled view"; pane.querySelector(".mvv.act .nm").textContent = mine[active].name; saveSoon(); return; }
    if (!sel) return;
    const it = sel.it;
    if (f === "moveview") { const to = mine[+t.value], from = sel.v; if (!to || to === from) return; from.items.splice(from.items.indexOf(it), 1); to.items.push(it); redraw(from); sel = null; saveSoon(); select(to, it); return; }
    it[f] = t.type === "checkbox" ? t.checked : t.type === "range" ? +t.value : t.value;
    remember(it); changed(sel.v, true);
  });
  pane.addEventListener("change", e => {
    const t = e.target;
    if (t.dataset.vis != null) { const v = mine[+t.dataset.vis]; v.visible = t.checked; if (!t.checked && sel && sel.v === v) { sel = null; drawHandles(); } redraw(v); saveSoon(); render(); }
    if (t.dataset.pvis != null) { const v = pub[+t.dataset.pvis]; if (t.checked) delete pubOff[v.name]; else pubOff[v.name] = true; redraw(v); saveSoon(); }
  });
  pane.addEventListener("click", e => {
    const t = e.target.closest("[data-a],[data-c],[data-ic],[data-vis],[data-pvis],.mvi,.mvv");
    if (!t || t.dataset.vis != null || t.dataset.pvis != null) return;
    if (t.dataset.c && sel) { sel.it.color = t.dataset.c; pane.querySelector('.mved [data-f="color"]').value = t.dataset.c; remember(sel.it); changed(sel.v, true); return; }
    if (t.dataset.ic && sel) { sel.it.icon = t.dataset.ic; pane.querySelector('.mved [data-f="icon"]').value = t.dataset.ic; remember(sel.it); changed(sel.v, true); return; }
    const a = t.dataset.a, v = mine[active];
    if (!a) {
      if (t.classList.contains("mvi")) { const it = v.items[+t.dataset.i]; select(v, it); show(it); }
      else if (t.dataset.v != null && +t.dataset.v !== active) { stop(); active = +t.dataset.v; saveSoon(); select(null); }
      return;
    }
    if (a === "new") { stop(); newView(); select(null); const i = pane.querySelector(".mvname"); i.focus(); i.select(); }
    else if (a === "import") file.click();
    else if (a === "exportall") download("angold-views.json", {atlas: "angold", version: 1, views: mine});
    else if (a === "pin" || a === "zone" || a === "route") { if (mode === a) { stop(); render(); } else start(a); }
    else if (a === "fit") fit(mine[+t.dataset.v]);
    else if (a === "fitp") fit(pub[+t.dataset.p]);
    else if (a === "fits") fit(shared);
    else if (a === "export") download("angold-view-" + (v.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "view") + ".json", {atlas: "angold", version: 1, views: [v]});
    else if (a === "link") link(v);
    else if (a === "dup") { const c = normView(JSON.parse(JSON.stringify(v, strip))); c.name = freeName(v.name + " copy"); mine.push(c); active = mine.length - 1; redraw(c); saveSoon(); select(null); }
    else if (a === "delview") { if (!confirm(`Delete the view "${v.name}"` + (v.items.length ? ` and the ${v.items.length} things on it?` : "?"))) return; stop(); sel = null; drop(v); mine.splice(active, 1); active = Math.min(active, mine.length - 1); saveSoon(); drawHandles(); render(); }
    else if (a === "delitem" && sel) { const it = sel.it; if (it.type !== "pin" && !confirm(`Delete this ${it.type}?`)) return; sel.v.items.splice(sel.v.items.indexOf(it), 1); const w = sel.v; sel = null; changed(w); }
    else if (a === "done") select(null);
    else if (a === "copy") { const c = normView(JSON.parse(JSON.stringify(pub[+t.dataset.p], strip))); c.name = freeName(c.name); c.visible = true; mine.push(c); active = mine.length - 1; pubOff[pub[+t.dataset.p].name] = true; redraw(pub[+t.dataset.p]); redraw(c); saveSoon(); select(null); say("Copied. The published one is hidden so you see only your copy.", 4000); }
    else if (a === "keep" && shared) { const c = shared; drop(c); shared = null; c.name = freeName(c.name); c.visible = true; mine.push(c); active = mine.length - 1; redraw(c); window.MVTAIL = ""; hash(); saveSoon(); select(null); }
    else if (a === "dismiss" && shared) { drop(shared); shared = null; window.MVTAIL = ""; hash(); render(); }
  });

  // ---------- files and links
  const file = document.createElement("input"); file.type = "file"; file.accept = ".json,application/json"; file.style.display = "none"; document.body.appendChild(file);
  file.onchange = async () => {
    const f = file.files[0]; file.value = "";
    if (!f) return;
    let list = [];
    try {
      const d = JSON.parse(await f.text());
      list = (Array.isArray(d) ? d : Array.isArray(d.views) ? d.views : [d]).map(normView).filter(v => v.items.length);
    } catch (err) { list = []; }
    if (!list.length) { say("That file does not hold atlas views.", 4000); return; }
    for (const v of list) { v.name = freeName(v.name); v.visible = true; mine.push(v); redraw(v); }
    active = mine.length - 1; saveSoon(); select(null); fit(mine[active]);
    say(list.length === 1 ? `Imported "${list[0].name}".` : `Imported ${list.length} views.`, 3500);
  };
  function download(name, obj) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, strip, 1)], {type: "application/json"})); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  const b64u = u8 => { let s = ""; for (const b of u8) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  async function pack(v) {
    const raw = new TextEncoder().encode(JSON.stringify({name: v.name, items: v.items}, strip));
    if (!window.CompressionStream) return "j." + b64u(raw);
    return "d." + b64u(new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()));
  }
  async function unpack(s) {
    let u8 = unb64u(s.slice(2));
    if (s[0] === "d") u8 = new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
    return JSON.parse(new TextDecoder().decode(u8));
  }
  async function link(v) {
    if (!v.items.length) { say("Nothing on this view to share yet.", 3000); return; }
    const c = map.getCenter(), url = location.href.split("#")[0] + `#${c.lng.toFixed(0)},${(-c.lat).toFixed(0)},${map.getZoom().toFixed(2)}${map.hasLayer(sat) ? ",sat" : ""}&v=` + await pack(v);
    const box = document.getElementById("mvlink"); box.innerHTML = '<input type="text" readonly>'; const i = box.firstChild; i.value = url; i.focus(); i.select();
    let copied = false;
    try { await navigator.clipboard.writeText(url); copied = true; } catch (err) { copied = document.execCommand && document.execCommand("copy"); }
    say((copied ? "Link copied. " : "Copy the link from the box. ") + (url.length > 6000 ? "It is long (" + url.length + " characters): some chat apps cut long links, Export is safer for this one." : "Whoever opens it sees this view and can save their own copy."), 7000);
  }
  (async function () {   // a view that came in the link
    const m = (window.MVTAIL || "").match(/^&v=([dj]\.[\w-]+)$/);
    if (!m) return;
    try { const v = normView(await unpack(m[1])); if (!v.items.length) throw new Error("empty"); shared = v; redraw(v); openTab(); render(); fit(v); }
    catch (err) { window.MVTAIL = ""; hash(); say("The view in this link could not be read.", 5000); }
  })();

  for (const v of mine.concat(pub)) redraw(v);
  render();

  return {
    busy: () => !!mode,
    hits: () => {   // named things for the search box
      const out = [];
      for (const v of mine.concat(pub, shared ? [shared] : [])) {
        if (!shown(v)) continue;
        for (const it of v.items) { if (!it.name) continue; const a = it.type === "pin" ? [it.x, it.z] : anchor(it); out.push({name: it.name, kind: KIND[it.type] + " · " + v.name, x: a[0], z: a[1], zoom: 1.5, color: it.color, open: () => { if (isMine(v)) select(v, it); else if (it._layer) it._layer.openPopup(); }}); }
      }
      return out;
    },
  };
})();
