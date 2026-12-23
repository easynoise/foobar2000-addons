'use strict';
// Titelliste der aktiven Playlist mit Kopfzeile (Name, Anzahl, Dauer) und Spalten, auf Wunsch
// nach Alben gruppiert (Albumkopf mit Cover, Interpret, Jahr, Titelzahl, Dauer).
// Auswahl mit Klick / Strg / Umschalt, Doppelklick oder Enter spielt, Entf entfernt,
// Dateien hineinziehen oder "+ Hinzufügen" fügt sie an, Rechtsklick: Kontextmenü bzw. Skin-Menü.
window.DefineScript('Dark Minimal: Titelliste', { author: 'Andrej Golenko', version: '0.2.0' });
include('common.js');

const VK_RETURN = 13, VK_DELETE = 46, VK_UP = 38, VK_DOWN = 40, VK_PGUP = 33, VK_PGDN = 34, VK_HOME = 36, VK_END = 35, VK_A = 65;
const ORDER_NAMES = ['Standard', 'Playlist wiederholen', 'Titel wiederholen', 'Zufall', 'Titel mischen', 'Alben mischen', 'Ordner mischen'];
const SIDEBAR_VAR = 'dm.sidebar', BROWSER_VAR = 'dm.browser', VIEW_VAR = 'dm.view';

const settings = {
    albumColumn: window.GetProperty('Album-Spalte anzeigen', true),
    group: window.GetProperty('Nach Album gruppieren', true),
};

const SEP = '\u0001';
const tfRow = fb.TitleFormat(['[%tracknumber%]', '%title%', '[%artist%]', '[%album%]', '[%length%]'].join(SEP));
// Gruppe = Album im selben Ordner (so bleiben Sampler ohne "Album Artist" zusammen);
// Titel ohne Album-Tag nach Ordner. Dazu Interpret, Jahr und Länge für den Albumkopf.
// (%album artist% fällt in foobar2000 von selbst auf %artist% zurück.)
const tfGroup = fb.TitleFormat(['[%album artist%]', '[%album%]', '[$left(%date%,4)]', '%length_seconds_fp%', '$directory_path(%path%)', '%directory%'].join(SEP));

const VARIOUS = 'Verschiedene Interpreten';
const fGroup = gdi.Font('Segoe UI Semibold', px(15), 0);
const fNote = gdi.Font('Segoe UI Symbol', px(18), 0);

let W = 0, H = 0;
const R = { visible: 1, rowH: 30 };
let hover = '', drag = null, dragGrab = 0;
let dropIdx = -1;                 // Einfügeposition beim Ziehen (Titelindex), -1 = keine
let pendingMove = null;           // Ordner-Browser: nach dem Laden an diese Stelle schieben
const list = { p: -1, items: null, count: 0, cache: [], offset: 0, anchor: -1, duration: 0 };

// Zeilenmodell: rows[k] >= 0 ist ein Titel (Index in der Playlist), rows[k] < 0 ein Albumkopf,
// der zwei Zeilen hoch ist: -(2 * g + teil) - 1, teil 0 = obere, 1 = untere Hälfte.
let rows = [], rowOfItem = new Int32Array(0), groups = [];
const headRow = (g, part) => -(2 * g + part) - 1;
const headOf = (r) => { const k = -r - 1; return { g: k >> 1, part: k & 1 }; };

// Cover der Albumköpfe, nach Gruppenschlüssel zwischengespeichert
const covers = new Map();      // key -> { handle, img, loading }
const COVER_MAX = 400;

// ---------- Layout ----------
function layout() {
    R.header = { x: 0, y: 0, w: W, h: px(72) };
    const aw = px(116);
    R.add = { x: W - px(24) - aw, y: px(20), w: aw, h: px(32) };
    R.colHdr = { x: 0, y: R.header.h, w: W, h: px(28) };
    R.rowH = px(30);
    R.list = { x: 0, y: R.header.h + R.colHdr.h, w: W, h: Math.max(0, H - R.header.h - R.colHdr.h) };
    R.visible = Math.max(1, Math.floor(R.list.h / R.rowH));
    R.cover = px(44);
    const pad = px(24), numW = px(40), durW = px(64);
    const flex = W - pad * 2 - numW - durW - px(8);
    // In Gruppen steht das Album schon im Kopf: keine Album-Spalte
    const showAlbum = settings.albumColumn && !settings.group && flex > px(560);
    R.cols = { num: { x: pad, w: numW } };
    R.cols.title = { x: pad + numW, w: Math.round(flex * (showAlbum ? 0.44 : 0.6)) };
    R.cols.artist = { x: R.cols.title.x + R.cols.title.w, w: Math.round(flex * (showAlbum ? 0.28 : 0.4)) };
    R.cols.album = showAlbum ? { x: R.cols.artist.x + R.cols.artist.w, w: flex - R.cols.title.w - R.cols.artist.w } : null;
    R.cols.dur = { x: W - pad - durW, w: durW };
    clampOffset();
}

// ---------- Daten ----------
function refreshList(keepOffset) {
    const p = plman.ActivePlaylist;
    if (p !== list.p) { list.offset = 0; list.anchor = -1; keepOffset = false; }
    list.p = p;
    list.items = p >= 0 ? plman.GetPlaylistItems(p) : null;
    list.count = list.items ? list.items.Count : 0;
    list.cache = [];
    list.duration = list.items ? list.items.CalcTotalDuration() : 0;
    buildRows();
    if (!keepOffset) list.offset = 0;
    clampOffset();
    window.Repaint();
}

function buildRows() {
    rows = [];
    groups = [];
    rowOfItem = new Int32Array(list.count);
    if (!list.count) return;
    if (!settings.group) {
        for (let i = 0; i < list.count; i++) { rowOfItem[i] = i; rows.push(i); }
        return;
    }
    const data = tfGroup.EvalWithMetadbs(list.items);
    let cur = null;
    for (let i = 0; i < list.count; i++) {
        const f = String(data[i]).split(SEP);
        const key = (f[1] ? f[1].toLowerCase() : '') + SEP + (f[4] || '').toLowerCase();
        if (!cur || cur.key !== key) {
            cur = { key, artist: f[0], album: f[1] || f[5] || '', year: f[2].trim(), start: i, count: 0, dur: 0 };
            groups.push(cur);
            rows.push(headRow(groups.length - 1, 0), headRow(groups.length - 1, 1));
        }
        if (cur.artist !== f[0] && cur.artist !== VARIOUS) cur.artist = VARIOUS;
        cur.count++;
        cur.dur += Number(f[3]) || 0;
        if (cur.year === '' && f[2].trim()) cur.year = f[2].trim();
        rowOfItem[i] = rows.length;
        rows.push(i);
    }
}

function rowText(i) {
    if (!list.cache[i]) list.cache[i] = tfRow.EvalWithMetadb(list.items.Item(i)).split(SEP);
    return list.cache[i];
}
function clampOffset() { list.offset = clamp(list.offset, 0, Math.max(0, rows.length - R.visible)); }
// Titel i sichtbar machen; beim ersten Titel eines Albums auch dessen Kopf
function ensureVisible(i) {
    if (i < 0 || i >= list.count) return;
    const r = rowOfItem[i];
    let top = r;
    while (top > 0 && rows[top - 1] < 0 && r - top < 2) top--;
    if (top < list.offset) list.offset = top;
    else if (r >= list.offset + R.visible) list.offset = r - R.visible + 1;
    clampOffset();
}
function playingIndex() {
    const loc = plman.GetPlayingItemLocation();
    return loc.IsValid && loc.PlaylistIndex === list.p ? loc.PlaylistItemIndex : -1;
}
function groupItems(g) { return Array.from({ length: groups[g].count }, (_, k) => groups[g].start + k); }

// ---------- Cover ----------
function coverFor(g) {
    const grp = groups[g];
    let c = covers.get(grp.key);
    if (!c) {
        if (covers.size >= COVER_MAX) covers.clear();
        c = { handle: list.items.Item(grp.start), img: null, loading: true };
        covers.set(grp.key, c);
        utils.GetAlbumArtAsync(window.ID, c.handle, 0);
    }
    return c;
}
function on_get_album_art_done(handle, art_id, image) {
    if (!handle) return;
    let hit = false;
    covers.forEach((c) => {
        if (!c.loading || !c.handle.Compare(handle)) return;
        c.loading = false;
        hit = true;
        if (image) {
            const side = Math.min(image.Width, image.Height);
            const sq = image.Clone(Math.floor((image.Width - side) / 2), Math.floor((image.Height - side) / 2), side, side);
            c.img = sq.Resize(R.cover * 2, R.cover * 2);
        }
    });
    if (hit) window.Repaint();
}

// ---------- Zeichnen ----------
function on_paint(gr) {
    if (!W || !H) return;
    gr.FillSolidRect(0, 0, W, H, C.bg);
    const cols = R.cols, r = R.list;

    if (!list.count) {
        drawTop(gr);
        gr.GdiDrawText('Diese Playlist ist leer. Dateien hierher ziehen oder „+ Hinzufügen“.', F.row, C.faint, r.x, r.y, r.w, Math.min(r.h, px(120)), TXT | DT_CENTER);
        return;
    }
    const playIdx = playingIndex();
    const playGroup = playIdx >= 0 && settings.group ? groupOfItem(playIdx) : -1;
    const end = Math.min(rows.length, list.offset + R.visible + 1);
    for (let k = list.offset, y = r.y; k < end; k++, y += R.rowH) {
        const row = rows[k];
        if (row < 0) {
            const { g, part } = headOf(row);
            // Den Kopf einmal zeichnen: an seiner oberen Hälfte, oder halb angeschnitten oben
            if (part === 0) drawGroupHeader(gr, g, y, g === playGroup);
            else if (k === list.offset) drawGroupHeader(gr, g, y - R.rowH, g === playGroup);
            continue;
        }
        drawTrack(gr, row, y, row === playIdx);
    }
    const sb = scrollbarRect();
    if (sb) roundRect(gr, sb.thumb.x, sb.thumb.y, sb.thumb.w, sb.thumb.h, sb.thumb.w / 2, drag === 'scroll' || hover === 'scroll' ? C.dim : C.line);
    // Kopfbereich zuletzt: deckt angeschnittene Albumköpfe ab
    if (dropIdx >= 0) drawDropLine(gr);
    gr.FillSolidRect(0, 0, W, r.y, C.bg);
    drawTop(gr);
}

function drawTop(gr) {
    const name = list.p >= 0 ? plman.GetPlaylistName(list.p) : 'Keine Playlist';
    const textW = Math.max(0, R.add.x - px(40));
    gr.GdiDrawText(name, F.title, C.text, px(24), px(12), textW, px(34), TXT);
    const sub = list.count === 1 ? '1 Titel' : list.count + ' Titel';
    const albums = settings.group && groups.length ? '  ·  ' + groups.length + (groups.length === 1 ? ' Album' : ' Alben') : '';
    gr.GdiDrawText(list.count ? sub + albums + '  ·  ' + fmtTime(list.duration, true) : sub, F.small, C.dim, px(24), px(46), textW, px(18), TXT);
    drawAddButton(gr);

    const h = R.colHdr, cols = R.cols;
    const head = (text, c, flags) => gr.GdiDrawText(text, F.label, C.faint, c.x, h.y, c.w - px(12), h.h, TXT | (flags || 0));
    head('#', cols.num);
    head('TITEL', cols.title);
    head('INTERPRET', cols.artist);
    if (cols.album) head('ALBUM', cols.album);
    head('DAUER', { x: cols.dur.x + px(12), w: cols.dur.w }, DT_RIGHT);
    gr.FillSolidRect(px(16), h.y + h.h - 1, W - px(32), 1, C.line);
}

function groupOfItem(i) {
    let lo = 0, hi = groups.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (groups[mid].start <= i) lo = mid; else hi = mid - 1; }
    return lo;
}

function drawGroupHeader(gr, g, y, playing) {
    const grp = groups[g], pad = px(24), cs = R.cover, h2 = R.rowH * 2;
    const hot = hover === 'grp:' + g;
    if (hot) roundRect(gr, px(12), y + px(4), W - px(24), h2 - px(6), px(8), C.hover);
    const cy = y + Math.round((h2 - cs) / 2) + px(1);
    const c = coverFor(g);
    if (c.img) gr.DrawImage(c.img, pad, cy, cs, cs, 0, 0, c.img.Width, c.img.Height);
    else {
        roundRect(gr, pad, cy, cs, cs, px(4), C.select);
        gr.GdiDrawText('\u266A', fNote, C.faint, pad, cy, cs, cs, TXT | DT_CENTER);
    }
    const tx = pad + cs + px(14), tw = Math.max(0, W - tx - pad - px(8));
    gr.GdiDrawText(grp.album || 'Ohne Album', fGroup, playing ? C.accent : C.text, tx, cy, tw, px(24), TXT);
    const n = grp.count === 1 ? '1 Titel' : grp.count + ' Titel';
    const info = [grp.artist, grp.year, n, fmtTime(grp.dur, true)].filter(Boolean).join('  ·  ');
    gr.GdiDrawText(info, F.small, C.dim, tx, cy + px(24), tw, px(18), TXT);
}

function drawTrack(gr, i, y, isPlaying) {
    const cols = R.cols;
    const sel = plman.IsPlaylistItemSelected(list.p, i);
    if (sel) roundRect(gr, px(12), y + 1, W - px(24), R.rowH - 2, px(6), C.select);
    else if (hover === 'row:' + i) roundRect(gr, px(12), y + 1, W - px(24), R.rowH - 2, px(6), C.hover);
    const t = rowText(i);
    const main = isPlaying ? C.accent : C.text;
    const second = isPlaying ? mix(C.accent, C.bg, 0.25) : C.dim;
    if (isPlaying) {
        const u = R.rowH / 30, cx = cols.num.x + px(6), cy = y + R.rowH / 2;
        if (fb.IsPaused) {
            gr.FillSolidRect(Math.round(cx), Math.round(cy - 5 * u), Math.round(3 * u), Math.round(10 * u), C.accent);
            gr.FillSolidRect(Math.round(cx + 6 * u), Math.round(cy - 5 * u), Math.round(3 * u), Math.round(10 * u), C.accent);
        } else {
            gr.FillPolygon(C.accent, 0, [cx, cy - 6 * u, cx + 10 * u, cy, cx, cy + 6 * u]);
        }
    } else {
        gr.GdiDrawText(t[0], F.small, C.faint, cols.num.x, y, cols.num.w - px(8), R.rowH, TXT);
    }
    gr.GdiDrawText(t[1], isPlaying ? F.rowBold : F.row, main, cols.title.x, y, cols.title.w - px(16), R.rowH, TXT);
    gr.GdiDrawText(t[2], F.row, second, cols.artist.x, y, cols.artist.w - px(16), R.rowH, TXT);
    if (cols.album) gr.GdiDrawText(t[3], F.row, second, cols.album.x, y, cols.album.w - px(16), R.rowH, TXT);
    gr.GdiDrawText(t[4], F.small, isPlaying ? main : C.dim, cols.dur.x, y, cols.dur.w, R.rowH, TXT | DT_RIGHT);
}

function scrollbarRect() {
    if (rows.length <= R.visible) return null;
    const r = R.list;
    const track = { x: r.x + r.w - px(10), y: r.y + px(4), w: px(10), h: r.h - px(8) };
    const th = Math.max(px(28), Math.round(track.h * R.visible / rows.length));
    const maxOff = rows.length - R.visible;
    const ty = track.y + Math.round((track.h - th) * list.offset / maxOff);
    return { track, thumb: { x: track.x + px(3), y: ty, w: px(4), h: th }, maxOff };
}

// "+ Hinzufügen": umrandete Pille, beim Überfahren gefüllt
function drawAddButton(gr) {
    const b = R.add, hot = hover === 'add' || addMenuOpen, r = b.h / 2;
    if (hot) roundRect(gr, b.x, b.y, b.w, b.h, r, C.hover);
    else gr.DrawRoundRect(b.x, b.y, b.w - 1, b.h - 1, Math.floor((b.h - 1) / 2), Math.floor((b.h - 1) / 2), 1, C.line);
    const cx = b.x + px(20), cy = b.y + b.h / 2, a = px(5), lw = Math.max(1, px(2));
    gr.FillSolidRect(Math.round(cx - a), Math.round(cy - lw / 2), a * 2, lw, C.accent);
    gr.FillSolidRect(Math.round(cx - lw / 2), Math.round(cy - a), lw, a * 2, C.accent);
    gr.GdiDrawText('Hinzufügen', F.small, hot ? C.text : C.dim, b.x + px(32), b.y, b.w - px(40), b.h, TXT);
}

// ---------- Maus ----------
function hitTest(x, y) {
    if (inside(x, y, R.add)) return 'add';
    const sb = scrollbarRect();
    if (sb && inside(x, y, sb.track)) return 'scroll';
    if (inside(x, y, R.list)) {
        const k = list.offset + Math.floor((y - R.list.y) / R.rowH);
        if (k >= rows.length) return 'list';
        return rows[k] >= 0 ? 'row:' + rows[k] : 'grp:' + headOf(rows[k]).g;
    }
    return '';
}

function on_mouse_move(x, y) {
    if (drag === 'scroll') {
        const sb = scrollbarRect();
        if (sb) {
            const off = Math.round(clamp((y - dragGrab - sb.track.y) / (sb.track.h - sb.thumb.h), 0, 1) * sb.maxOff);
            if (off !== list.offset) { list.offset = off; window.Repaint(); }
        }
        return;
    }
    const id = hitTest(x, y);
    if (id !== hover) { hover = id; window.SetCursor(id === 'add' ? IDC_HAND : IDC_ARROW); window.Repaint(); }
}
function on_mouse_leave() { if (!drag && hover) { hover = ''; window.Repaint(); } }

function on_mouse_lbtn_down(x, y, mask) {
    const id = hitTest(x, y);
    if (id === 'scroll') {
        const sb = scrollbarRect();
        if (y >= sb.thumb.y && y < sb.thumb.y + sb.thumb.h) { drag = 'scroll'; dragGrab = y - sb.thumb.y; }
        else { list.offset += (y < sb.thumb.y ? -1 : 1) * R.visible; clampOffset(); }
        window.Repaint();
    } else if (id.startsWith('row:')) {
        clickRow(Number(id.slice(4)), mask);
    } else if (id.startsWith('grp:')) {
        selectGroup(Number(id.slice(4)), mask);
    } else if (id === 'list' && list.p >= 0) {
        plman.ClearPlaylistSelection(list.p);
    }
}
function on_mouse_lbtn_up(x, y) {
    const wasDrag = drag;
    drag = null;
    if (!wasDrag && hitTest(x, y) === 'add') addMenu(R.add.x, R.add.y + R.add.h + px(4));
    window.Repaint();
}
function on_mouse_lbtn_dblclk(x, y) {
    const id = hitTest(x, y);
    if (id.startsWith('row:')) plman.ExecutePlaylistDefaultAction(list.p, Number(id.slice(4)));
    else if (id.startsWith('grp:')) plman.ExecutePlaylistDefaultAction(list.p, groups[Number(id.slice(4))].start);
}
function on_mouse_wheel(step) { list.offset -= step * 3; clampOffset(); window.Repaint(); }

function clickRow(i, mask) {
    const p = list.p;
    if (mask & MK_SHIFT && list.anchor >= 0) {
        const a = Math.min(list.anchor, i), b = Math.max(list.anchor, i), idx = [];
        for (let k = a; k <= b; k++) idx.push(k);
        if (!(mask & MK_CONTROL)) plman.ClearPlaylistSelection(p);
        plman.SetPlaylistSelection(p, idx, true);
    } else if (mask & MK_CONTROL) {
        plman.SetPlaylistSelectionSingle(p, i, !plman.IsPlaylistItemSelected(p, i));
        list.anchor = i;
    } else {
        if (!plman.IsPlaylistItemSelected(p, i)) {
            plman.ClearPlaylistSelection(p);
            plman.SetPlaylistSelectionSingle(p, i, true);
        }
        list.anchor = i;
    }
    plman.SetPlaylistFocusItem(p, i);
    window.Repaint();
}

// Klick auf einen Albumkopf wählt alle Titel des Albums (mit Strg dazu)
function selectGroup(g, mask) {
    const p = list.p;
    if (!(mask & MK_CONTROL)) plman.ClearPlaylistSelection(p);
    plman.SetPlaylistSelection(p, groupItems(g), true);
    plman.SetPlaylistFocusItem(p, groups[g].start);
    list.anchor = groups[g].start;
    window.Repaint();
}

// Vom Steuer-Panel: "zum laufenden Titel springen"
function on_notify_data(name, info) {
    if (name === 'dm.vdrag') { setDropFromY(info && info.active ? info.y : -1); return; }
    if (name === 'dm.vdrop') { dropPaths(info); return; }
    if (name !== 'dm.show_playing') return;
    const loc = plman.GetPlayingItemLocation();
    if (!loc.IsValid) return;
    if (plman.ActivePlaylist !== loc.PlaylistIndex) plman.ActivePlaylist = loc.PlaylistIndex;
    refreshList(true);
    const i = loc.PlaylistItemIndex;
    plman.ClearPlaylistSelection(list.p);
    plman.SetPlaylistSelectionSingle(list.p, i, true);
    plman.SetPlaylistFocusItem(list.p, i);
    if (i < list.count) list.offset = rowOfItem[i] - Math.floor(R.visible / 2);
    clampOffset();
    window.Repaint();
}

// ---------- Menüs ----------
// Dateien / Ordner landen in der aktiven Playlist (foobar2000-Dialoge, wie Datei › Dateien hinzufügen)
const ADD_ITEMS = [
    [1, 'Dateien hinzufügen…', () => fb.AddFiles()],
    [2, 'Ordner hinzufügen…', () => fb.AddDirectory()],
    [3, 'Playlist laden…', () => fb.LoadPlaylist()],
];
function appendAddItems(menu, base) {
    const locked = list.p >= 0 && plman.IsPlaylistLocked(list.p);
    ADD_ITEMS.forEach(([n, label], k) => menu.AppendMenuItem(locked && k < 2 ? MF_GRAYED : MF_STRING, base + n, label));
}
function handleAddItems(id, base) {
    const item = ADD_ITEMS.find(([n]) => base + n === id);
    if (item) item[2]();
    return !!item;
}
let addMenuOpen = false;
function addMenu(x, y) {
    const menu = window.CreatePopupMenu();
    appendAddItems(menu, 0);
    addMenuOpen = true;
    window.Repaint();
    const id = menu.TrackPopupMenu(x, y);
    addMenuOpen = false;
    hover = '';
    window.Repaint();
    handleAddItems(id, 0);
}

function on_mouse_rbtn_up(x, y) {
    if (utils.IsKeyPressed(VK_SHIFT)) return false;
    const id = hitTest(x, y);
    if (id.startsWith('row:')) trackMenu(x, y, Number(id.slice(4)));
    else if (id.startsWith('grp:')) {
        const g = Number(id.slice(4));
        if (!plman.IsPlaylistItemSelected(list.p, groups[g].start)) selectGroup(g, 0);
        trackMenu(x, y, groups[g].start);
    } else skinMenu(x, y);
    return true;
}

function trackMenu(x, y, i) {
    const p = list.p;
    if (!plman.IsPlaylistItemSelected(p, i)) {
        plman.ClearPlaylistSelection(p);
        plman.SetPlaylistSelectionSingle(p, i, true);
        plman.SetPlaylistFocusItem(p, i);
        list.anchor = i;
    }
    const menu = window.CreatePopupMenu();
    const cm = fb.CreateContextMenuManager();
    cm.InitContext(plman.GetPlaylistSelectedItems(p));
    cm.BuildMenu(menu, 1);
    const id = menu.TrackPopupMenu(x, y);
    if (id > 0) cm.ExecuteByID(id - 1);
}

function skinMenu(x, y) {
    const menu = window.CreatePopupMenu();
    appendAddItems(menu, 60);
    menu.AppendMenuSeparator();
    appendAccentMenu(menu, 10);
    const orderMenu = window.CreatePopupMenu();
    ORDER_NAMES.forEach((n, k) => orderMenu.AppendMenuItem(MF_STRING, 40 + k, n));
    orderMenu.CheckMenuRadioItem(40, 40 + ORDER_NAMES.length - 1, 40 + plman.PlaybackOrder);
    orderMenu.AppendTo(menu, MF_STRING, 'Wiedergabe-Reihenfolge');
    menu.AppendMenuSeparator();
    menu.AppendMenuItem(settings.group ? MF_CHECKED : MF_STRING, 7, 'Nach Album gruppieren');
    menu.AppendMenuItem((settings.albumColumn ? MF_CHECKED : MF_STRING) | (settings.group ? MF_GRAYED : 0), 3, 'Album-Spalte');
    menu.AppendMenuItem(hasPui ? MF_STRING : MF_GRAYED, 8, 'Jetzt-läuft-Ansicht');
    menu.AppendMenuSeparator();
    const sidebarOn = !hasPui || panelsui.GetVariable(SIDEBAR_VAR, '1') !== '0';
    const browserOn = hasPui && panelsui.GetVariable(BROWSER_VAR, '1') !== '0';
    menu.AppendMenuItem(sidebarOn ? MF_CHECKED : MF_STRING, 2, 'Seitenleiste');
    menu.AppendMenuItem((browserOn ? MF_CHECKED : MF_STRING) | (sidebarOn && hasPui ? 0 : MF_GRAYED), 6, 'Ordner-Browser');
    menu.AppendMenuItem(fb.CursorFollowPlayback ? MF_CHECKED : MF_STRING, 4, 'Cursor folgt der Wiedergabe');
    menu.AppendMenuSeparator();
    menu.AppendMenuItem(MF_STRING, 5, 'Einstellungen…');
    const id = menu.TrackPopupMenu(x, y);
    if (handleAccentMenu(id, 10) || handleAddItems(id, 60)) return;
    if (id >= 40 && id < 40 + ORDER_NAMES.length) plman.PlaybackOrder = id - 40;
    else if (id === 2 && hasPui) panelsui.SetVariable(SIDEBAR_VAR, sidebarOn ? '0' : '1');
    else if (id === 3) { settings.albumColumn = !settings.albumColumn; window.SetProperty('Album-Spalte anzeigen', settings.albumColumn); layout(); window.Repaint(); }
    else if (id === 6 && hasPui) panelsui.SetVariable(BROWSER_VAR, browserOn ? '0' : '1');
    else if (id === 7) {
        settings.group = !settings.group;
        window.SetProperty('Nach Album gruppieren', settings.group);
        const focus = list.p >= 0 ? plman.GetPlaylistFocusItemIndex(list.p) : -1;
        layout();
        refreshList(true);
        ensureVisible(focus);
        window.Repaint();
    }
    else if (id === 8 && hasPui) panelsui.SetVariable(VIEW_VAR, 'np');
    else if (id === 4) fb.CursorFollowPlayback = !fb.CursorFollowPlayback;
    else if (id === 5) fb.ShowPreferences();
}

// ---------- Tastatur ----------
window.DlgCode = 0x0004;
function on_key_down(vk) {
    const p = list.p;
    if (p < 0) return false;
    const ctrl = utils.IsKeyPressed(VK_CONTROL), shift = utils.IsKeyPressed(VK_SHIFT);
    const focus = plman.GetPlaylistFocusItemIndex(p);
    let to = -1;
    switch (vk) {
        case VK_UP: to = Math.max(0, focus - 1); break;
        case VK_DOWN: to = Math.min(list.count - 1, focus + 1); break;
        case VK_PGUP: to = Math.max(0, focus - R.visible); break;
        case VK_PGDN: to = Math.min(list.count - 1, focus + R.visible); break;
        case VK_HOME: to = 0; break;
        case VK_END: to = list.count - 1; break;
        case VK_RETURN: if (focus >= 0) plman.ExecutePlaylistDefaultAction(p, focus); return true;
        case VK_DELETE: plman.RemovePlaylistSelection(p, false); return true;
        case VK_A:
            if (!ctrl) return false;
            plman.SetPlaylistSelection(p, Array.from({ length: list.count }, (_, k) => k), true);
            window.Repaint();
            return true;
        default: return false;
    }
    if (to < 0 || !list.count) return true;
    clickRow(to, shift ? MK_SHIFT : 0);
    if (!shift) { plman.ClearPlaylistSelection(p); plman.SetPlaylistSelectionSingle(p, to, true); }
    ensureVisible(to);
    window.Repaint();
    return true;
}

// ---------- Drag & Drop ----------
// Aus Explorer, Bibliothek und anderen Panels: an der Stelle einfügen, wo losgelassen wird.
const canDrop = () => list.p >= 0 && !plman.IsPlaylistLocked(list.p);
function acceptDrop(action) { action.Effect = canDrop() ? 1 : 0; }
function on_drag_enter(action, x, y) { acceptDrop(action); setDropFromY(canDrop() ? y : -1); }
function on_drag_over(action, x, y) { acceptDrop(action); setDropFromY(canDrop() ? y : -1); }
function on_drag_leave() { setDropFromY(-1); }
function on_drag_drop(action, x, y) {
    acceptDrop(action);
    const at = dropIdx >= 0 ? dropIdx : list.count;
    setDropFromY(-1);
    if (!action.Effect) return;
    action.Playlist = list.p;
    action.Base = at;
    action.ToSelect = true;
}

// Titelindex, vor dem eingefügt wird; am Rand des Listenbereichs wird mitgescrollt
function dropIndexAt(y) {
    const r = R.list;
    if (y < r.y + px(12) && list.offset > 0) { list.offset--; }
    else if (y > r.y + r.h - px(12) && list.offset < rows.length - R.visible) { list.offset++; }
    if (y < r.y) return list.count ? groupStartOrItem(list.offset) : 0;
    const k = list.offset + Math.floor((y - r.y) / R.rowH);
    if (k >= rows.length) return list.count;
    const row = rows[k];
    if (row < 0) return groups[headOf(row).g].start;
    const lower = (y - r.y) % R.rowH > R.rowH / 2;
    return lower ? row + 1 : row;
}
function groupStartOrItem(k) { const row = rows[k]; return row >= 0 ? row : groups[headOf(row).g].start; }
function setDropFromY(y) {
    const idx = y >= 0 && W && H ? dropIndexAt(y) : -1;
    if (idx !== dropIdx) { dropIdx = idx; window.Repaint(); }
}
function drawDropLine(gr) {
    // Linie über dem Zieltitel; beim ersten Titel eines Albums über dessen Kopf
    let k = dropIdx < list.count ? rowOfItem[dropIdx] : rows.length;
    if (k > 0 && k < rows.length && rows[k - 1] < 0) k -= 2;
    const y = R.list.y + (k - list.offset) * R.rowH;
    if (y < R.list.y - 1 || y > R.list.y + R.list.h + 1) return;
    gr.FillSolidRect(px(20), y - 1, W - px(40), px(2), C.accent);
    gr.FillEllipse(px(14), y - px(3), px(7), px(7), C.accent);
}

// Vom Ordner-Browser gezogene Dateien/Ordner: anhängen lassen, danach an die Zielstelle schieben
function dropPaths(info) {
    const at = dropIdx >= 0 ? dropIdx : list.count;
    setDropFromY(-1);
    if (!info || !Array.isArray(info.paths) || !info.paths.length || !canDrop()) return;
    pendingMove = at < list.count ? { p: list.p, before: list.count, at } : null;
    plman.AddLocations(list.p, info.paths, true);
}
function on_playlist_items_added(p) {
    if (pendingMove && pendingMove.p === p) {
        const m = pendingMove;
        pendingMove = null;
        // AddLocations hat die neuen Titel (am Ende) ausgewählt: Auswahl nach vorn schieben
        plman.MovePlaylistSelection(p, m.at - m.before);
    }
    if (p === list.p) refreshList(true);
}

// ---------- Ereignisse ----------
function on_size(w, h) { W = w; H = h; if (W && H) layout(); }
function on_playback_new_track() {
    if (fb.CursorFollowPlayback) { const i = playingIndex(); if (i >= 0) ensureVisible(i); }
    window.Repaint();
}
function on_playback_stop() { window.Repaint(); }
function on_playback_pause() { window.Repaint(); }
function on_playlist_switch() { refreshList(false); }
function on_playlists_changed() { if (plman.ActivePlaylist !== list.p) refreshList(false); else window.Repaint(); }
function on_playlist_items_removed(p) { if (p === list.p) refreshList(true); }
function on_playlist_items_reordered(p) { if (p === list.p) refreshList(true); }
function on_playlist_items_selection_change() { window.Repaint(); }
function on_item_focus_change(p, from, to) { if (p === list.p) { ensureVisible(to); window.Repaint(); } }
function on_playlist_item_ensure_visible(p, i) { if (p === list.p) { ensureVisible(i); window.Repaint(); } }
// Tags geändert: Gruppen neu bilden (Album / Interpret können sich geändert haben)
function on_metadb_changed() { list.cache = []; buildRows(); clampOffset(); window.Repaint(); }

refreshList(false);
