'use strict';
// Ordner-Browser über den Playlists: Laufwerke und Ordner durchklicken, Musik in die
// aktive Playlist holen. Klick auf einen Ordner öffnet ihn, "+" (beim Überfahren) oder
// Doppelklick fügt hinzu, Rechtsklick: hinzufügen, als neue Playlist, im Explorer zeigen.
window.DefineScript('Dark Minimal: Ordner', { author: 'Andrej Golenko', version: '0.1.0' });
include('common.js');
splitEdges({ right: true, bottom: true });   // Trennlinien an diesen Rändern

const VK_BACK = 8, VK_RETURN = 13, VK_UP = 38, VK_DOWN = 40, VK_PGUP = 33, VK_PGDN = 34, VK_HOME = 36, VK_END = 35;
const ATTR_HIDDEN_SYSTEM = 0x2 | 0x4, ATTR_DIRECTORY = 0x10;

// Was als Datei angezeigt wird: Audio und Playlists, die foobar2000 lesen kann
const EXTS = new Set(('mp3 mp2 mp1 mpc flac ogg oga opus m4a m4b mp4 aac alac wav wv ape tak tta wma aif aiff aifc ' +
    'dsf dff mka ac3 dts spx shn ofr cue m3u m3u8 pls fpl xspf asx wax').split(' '));

// Systemordner, die Windows auf jedem Laufwerk anlegt
const SKIP = /^(\$|recycler$|recycled$|system volume information$|found\.\d+$)/i;

const icons = gdi.Font('Segoe UI Symbol', px(12), 0);
const byName = typeof Intl !== 'undefined' && Intl.Collator
    ? new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare
    : (a, b) => a.toLowerCase().localeCompare(b.toLowerCase());

let W = 0, H = 0;
let path = window.GetProperty('Ordner', '');           // '' = Laufwerksliste
let entries = [];                                       // { name, path, dir }
let offset = 0, hover = -1, hoverBtn = '', selected = -1;
let armed = false;   // lbtn_up zählt nur nach lbtn_down (beim Doppelklick kommt das zweite Up ohne Down)
// Ziehen in die Titelliste (rechts daneben) oder auf eine Playlist (darunter). JS Panel kann nur
// Titel-Handles ziehen, keine Pfade: darum meldet der Browser Ziel und Pfad per NotifyOthers.
let down = null, vdrag = null, lastDragMsg = '';
const MK_LBUTTON = 0x1;
const TOP = () => px(64), ROW = () => px(26);
const btnUp = () => ({ x: W - px(60), y: px(15), w: px(24), h: px(24) });
const btnDrives = () => ({ x: W - px(34), y: px(15), w: px(24), h: px(24) });
const addBtn = (y) => ({ x: W - px(36), y: y + Math.round((ROW() - px(22)) / 2), w: px(22), h: px(22) });

// ---------- Daten ----------
const baseName = (p) => (/^[A-Za-z]:\\?$/.test(p) ? p.slice(0, 2) : p.replace(/\\+$/, '').split('\\').pop());
const extOf = (n) => { const i = n.lastIndexOf('.'); return i > 0 ? n.slice(i + 1).toLowerCase() : ''; };
function parentOf(p) {
    if (!p || /^[A-Za-z]:\\?$/.test(p)) return '';
    const up = p.replace(/\\+$/, '').replace(/\\[^\\]*$/, '');
    return /^[A-Za-z]:$/.test(up) ? up + '\\' : up;
}

function listDrives() {
    const out = [];
    for (let c = 65; c <= 90; c++) {
        const d = String.fromCharCode(c) + ':\\';
        if (utils.IsDirectory(d)) out.push({ name: d.slice(0, 2), path: d, dir: true });
    }
    return out;
}

function load(newPath, keepPos) {
    if (newPath && !utils.IsDirectory(newPath)) newPath = '';   // Ordner weg oder Laufwerk getrennt
    const from = path;
    path = newPath;
    window.SetProperty('Ordner', path);
    if (!path) entries = listDrives();
    else {
        const base = path.replace(/\\+$/, '') + '\\*';
        let dirs = [], files = [];
        try { dirs = utils.Glob(base, ATTR_HIDDEN_SYSTEM, ATTR_DIRECTORY); } catch (e) { dirs = []; }
        try { files = utils.Glob(base, ATTR_DIRECTORY | ATTR_HIDDEN_SYSTEM); } catch (e) { files = []; }
        dirs = dirs.filter((p) => !SKIP.test(baseName(p))).map((p) => ({ name: baseName(p), path: p, dir: true })).sort((a, b) => byName(a.name, b.name));
        files = files.filter((p) => EXTS.has(extOf(p))).map((p) => ({ name: baseName(p), path: p, dir: false }))
            .sort((a, b) => byName(a.name, b.name));
        entries = dirs.concat(files);
    }
    hover = -1;
    // Eine Ebene hoch: den Ordner markieren, aus dem man kam
    selected = keepPos ? entries.findIndex((e) => e.path.toLowerCase().replace(/\\+$/, '') === from.toLowerCase().replace(/\\+$/, '')) : -1;
    offset = 0;
    if (selected >= 0) ensureVisible(selected, true);
    clampOffset();
    window.Repaint();
}

// ---------- Hinzufügen ----------
function targetPlaylist() {
    let p = plman.ActivePlaylist;
    if (p < 0 || plman.IsPlaylistLocked(p)) p = plman.FindOrCreatePlaylist('Default', true);
    return p;
}
function addToPlaylist(e) { plman.AddLocations(targetPlaylist(), [e.path], true); }
function openAsPlaylist(e) {
    const p = plman.CreatePlaylist(plman.PlaylistCount, e.dir ? e.name : e.name.replace(/\.[^.]*$/, ''));
    plman.ActivePlaylist = p;
    plman.AddLocations(p, [e.path], true);
}
function showInExplorer(e) {
    try { new ActiveXObject('Shell.Application').ShellExecute('explorer.exe', '/select,"' + e.path + '"', '', 'open', 1); } catch (err) { /* ohne Explorer */ }
}
function activate(i) {
    const e = entries[i];
    if (!e) return;
    if (e.dir) load(e.path, false);
    else addToPlaylist(e);
}

// ---------- Liste ----------
const visibleRows = () => Math.max(1, Math.floor((H - TOP()) / ROW()));
function clampOffset() { offset = clamp(offset, 0, Math.max(0, entries.length - visibleRows())); }
function ensureVisible(i, center) {
    if (center) offset = i - Math.floor(visibleRows() / 2);
    else if (i < offset) offset = i;
    else if (i >= offset + visibleRows()) offset = i - visibleRows() + 1;
    clampOffset();
}
function indexAt(y) {
    if (y < TOP()) return -1;
    const i = offset + Math.floor((y - TOP()) / ROW());
    return i < entries.length ? i : -1;
}

// ---------- Zeichnen ----------
function drawFolder(gr, x, cy, col) {
    const w = px(14), h = px(10), y = Math.round(cy - h / 2 + px(1));
    gr.FillSolidRect(x, y - px(2), px(6), px(3), col);
    roundRect(gr, x, y, w, h, px(2), col);
}
function drawUp(gr, b, col) {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, u = b.w / 24, lw = Math.max(1, 1.6 * u);
    gr.DrawLine(cx - 5 * u, cy + 1 * u, cx, cy - 4 * u, lw, col);
    gr.DrawLine(cx, cy - 4 * u, cx + 5 * u, cy + 1 * u, lw, col);
    gr.DrawLine(cx, cy - 4 * u, cx, cy + 6 * u, lw, col);
}
function drawDrives(gr, b, col) {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, u = b.w / 24, lw = Math.max(1, Math.round(1.5 * u));
    gr.DrawRoundRect(Math.round(cx - 7 * u), Math.round(cy - 4 * u), Math.round(14 * u), Math.round(8 * u), 2 * u, 2 * u, lw, col);
    gr.FillEllipse(cx + 3 * u, cy - 1 * u, 2 * u, 2 * u, col);
}
function drawPlus(gr, b, col) {
    const cx = Math.round(b.x + b.w / 2), cy = Math.round(b.y + b.h / 2), a = px(5), lw = Math.max(1, px(2));
    gr.FillSolidRect(cx - a, cy - Math.floor(lw / 2), a * 2, lw, col);
    gr.FillSolidRect(cx - Math.floor(lw / 2), cy - a, lw, a * 2, col);
}

function on_paint(gr) {
    if (!W || !H) return;
    gr.FillSolidRect(0, 0, W, H, C.sidebar);
    drawTabs(gr, 'dir', hoverBtn);
    gr.GdiDrawText(path ? baseName(path) : 'Laufwerke', F.small, C.dim, px(20), px(40), W - px(40), px(18), TXT);

    const up = btnUp(), dr = btnDrives();
    if (path) {
        if (hoverBtn === 'up') roundRect(gr, up.x, up.y, up.w, up.h, px(6), C.hover);
        drawUp(gr, up, hoverBtn === 'up' ? C.text : C.dim);
    }
    if (hoverBtn === 'drives') roundRect(gr, dr.x, dr.y, dr.w, dr.h, px(6), C.hover);
    drawDrives(gr, dr, hoverBtn === 'drives' ? C.text : C.dim);

    const rh = ROW();
    if (!entries.length) {
        gr.GdiDrawText(path ? 'Keine Musik in diesem Ordner' : 'Keine Laufwerke', F.small, C.faint, px(20), TOP(), W - px(40), rh, TXT);
    }
    let y = TOP();
    const end = Math.min(entries.length, offset + visibleRows());
    for (let i = offset; i < end; i++, y += rh) {
        const e = entries[i], hot = i === hover;
        if (i === selected) roundRect(gr, px(8), y, W - px(16), rh, px(6), C.select);
        else if (hot) roundRect(gr, px(8), y, W - px(16), rh, px(6), C.hover);
        const cy = y + rh / 2, col = hot || i === selected ? C.text : C.dim;
        if (e.dir) drawFolder(gr, px(18), cy, hot ? C.accent : C.faint);
        else gr.GdiDrawText('\u266A', icons, hot ? C.accent : C.faint, px(16), y, px(18), rh, TXT | DT_CENTER);
        const textW = W - px(42) - (hot ? px(30) : px(12));
        gr.GdiDrawText(e.name, F.row, col, px(40), y, textW, rh, TXT);
        if (hot) {
            const b = addBtn(y);
            if (hoverBtn === 'add') roundRect(gr, b.x, b.y, b.w, b.h, px(6), C.select);
            drawPlus(gr, b, hoverBtn === 'add' ? C.accent : C.dim);
        }
    }
    // Bildlaufleiste, nur wenn nötig
    const n = entries.length, vis = visibleRows();
    if (n > vis) {
        const th = H - TOP() - px(8), h = Math.max(px(24), Math.round(th * vis / n));
        const ty = TOP() + px(4) + Math.round((th - h) * offset / (n - vis));
        roundRect(gr, W - px(6), ty, px(3), h, px(1.5), C.line);
    }
    gr.FillSolidRect(W - 1, 0, 1, H, C.line);
    splitPaint(gr);
}

// ---------- Maus ----------
function hitButton(x, y) {
    const tab = tabAt(x, y);
    if (tab) return tab;
    if (path && inside(x, y, btnUp())) return 'up';
    if (inside(x, y, btnDrives())) return 'drives';
    const i = indexAt(y);
    if (i >= 0 && inside(x, y, addBtn(TOP() + (i - offset) * ROW()))) return 'add';
    return '';
}
function on_mouse_move(x, y, mask) {
    if (!vdrag && splitMove(x, y)) { if (hover !== -1 || hoverBtn) { hover = -1; hoverBtn = ''; window.Repaint(); } return; }
    if (down && !vdrag && (mask & MK_LBUTTON) && Math.abs(x - down.x) + Math.abs(y - down.y) > px(8)) {
        vdrag = { e: entries[down.i] };
        armed = false;
        window.SetCursor(IDC_HAND);
    }
    if (vdrag) { dragTo(x, y); return; }
    const i = indexAt(y), b = hitButton(x, y);
    if (i !== hover || b !== hoverBtn) {
        hover = i; hoverBtn = b;
        window.SetCursor(i >= 0 || b ? IDC_HAND : IDC_ARROW);
        window.Repaint();
    }
}
function on_mouse_leave() { splitLeave(); if (hover !== -1 || hoverBtn) { hover = -1; hoverBtn = ''; window.Repaint(); } }
function on_mouse_lbtn_down(x, y) {
    down = null;
    if (splitDown(x, y)) return;
    armed = true;
    const i = indexAt(y);
    down = i >= 0 && !hitButton(x, y) ? { x, y, i } : null;
}
// Ziel unter dem Mauszeiger: rechts die Titelliste, unten die Playlists, sonst nichts
function dragTarget(x, y) { return x >= W ? 'list' : y >= H && x >= 0 ? 'side' : ''; }
function dragTo(x, y) {
    const t = dragTarget(x, y);
    const msg = t + ':' + (t === 'list' ? y : t === 'side' ? y - H : '');
    if (msg === lastDragMsg) return;
    lastDragMsg = msg;
    window.NotifyOthers('dm.vdrag', { active: t === 'list', y });
    window.NotifyOthers('dm.vdrag_side', { active: t === 'side', y: y - H });
}
function endDrag(x, y) {
    const t = dragTarget(x, y), paths = [vdrag.e.path];
    vdrag = null; down = null; lastDragMsg = '';
    window.NotifyOthers('dm.vdrag', { active: false, y: 0 });
    window.NotifyOthers('dm.vdrag_side', { active: false, y: 0 });
    if (t === 'list') window.NotifyOthers('dm.vdrop', { paths, y });
    else if (t === 'side') window.NotifyOthers('dm.vdrop_side', { paths, y: y - H });
    window.SetCursor(IDC_ARROW);
}
function on_mouse_lbtn_up(x, y) {
    if (splitUp()) return;
    if (vdrag) { endDrag(x, y); return; }
    down = null;
    if (!armed) return;
    armed = false;
    const b = hitButton(x, y), i = indexAt(y);
    if (b.startsWith('tab:')) { if (b !== 'tab:dir') switchLeft(b.slice(4)); }
    else if (b === 'up') load(parentOf(path), true);
    else if (b === 'drives') load('', false);
    else if (b === 'add') { selected = i; addToPlaylist(entries[i]); window.Repaint(); }
    else if (i >= 0) {
        selected = i;
        if (entries[i].dir) load(entries[i].path, false);
        else window.Repaint();
    }
}
function on_mouse_lbtn_dblclk(x, y) {
    if (splitDblclk(x, y)) return;
    const i = indexAt(y);
    // Nur eine Datei, die der erste Klick markiert hat (ein Ordner hat schon beim Klick geöffnet)
    if (i >= 0 && i === selected && !entries[i].dir && !hitButton(x, y)) addToPlaylist(entries[i]);
}
function on_mouse_wheel(step) { offset -= step * 3; clampOffset(); window.Repaint(); }

function on_mouse_rbtn_up(x, y) {
    if (utils.IsKeyPressed(VK_SHIFT)) return false;
    const i = indexAt(y), e = entries[i] || (path ? { name: baseName(path), path, dir: true } : null);
    if (i >= 0) { selected = i; window.Repaint(); }
    const menu = window.CreatePopupMenu();
    const ok = e ? MF_STRING : MF_GRAYED;
    menu.AppendMenuItem(ok, 1, e && e.dir ? 'Ordner zur Playlist hinzufügen' : 'Zur Playlist hinzufügen');
    menu.AppendMenuItem(ok, 2, 'Als neue Playlist öffnen');
    menu.AppendMenuItem(ok, 3, 'Im Explorer zeigen');
    menu.AppendMenuSeparator();
    menu.AppendMenuItem(MF_STRING, 4, 'Aktualisieren');
    menu.AppendMenuItem(MF_STRING, 5, 'Laufwerke');
    menu.AppendMenuSeparator();
    appendAccentMenu(menu, 10);
    const id = menu.TrackPopupMenu(x, y);
    if (handleAccentMenu(id, 10)) return true;
    if (!e && id >= 1 && id <= 3) return true;
    if (id === 1) addToPlaylist(e);
    else if (id === 2) openAsPlaylist(e);
    else if (id === 3) showInExplorer(e);
    else if (id === 4) load(path, false);
    else if (id === 5) load('', false);
    return true;
}

// ---------- Tastatur ----------
window.DlgCode = 0x0004;
function on_key_down(vk) {
    const n = entries.length;
    let to = -1;
    switch (vk) {
        case VK_BACK: if (path) load(parentOf(path), true); return true;
        case VK_RETURN: if (selected >= 0) activate(selected); return true;
        case VK_UP: to = Math.max(0, selected - 1); break;
        case VK_DOWN: to = Math.min(n - 1, selected + 1); break;
        case VK_PGUP: to = Math.max(0, selected - visibleRows()); break;
        case VK_PGDN: to = Math.min(n - 1, selected + visibleRows()); break;
        case VK_HOME: to = 0; break;
        case VK_END: to = n - 1; break;
        default: return false;
    }
    if (n && to >= 0) { selected = to; ensureVisible(to); window.Repaint(); }
    return true;
}

// ---------- Ereignisse ----------
function on_size(w, h) { W = w; H = h; clampOffset(); }

load(path, false);
