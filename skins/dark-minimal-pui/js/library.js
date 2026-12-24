'use strict';
// Bibliothek: die foobar2000-Medienbibliothek als aufklappbarer Baum (z. B. Interpret › Album
// › Titel) mit Suchfeld. Klick klappt auf/zu, "+" (beim Überfahren) oder Doppelklick fügt zur
// aktiven Playlist hinzu, Rechtsklick: abspielen, hinzufügen, als neue Playlist, Ansicht.
// Tippen sucht (foobar2000-Suche: einfache Wörter oder Abfragen wie "genre IS rock").
// Ansicht "Album-Cover": Raster aller Alben, Doppelklick spielt. Einträge lassen sich in die
// Titelliste oder auf eine Playlist ziehen.
window.DefineScript('Dark Minimal: Bibliothek', { author: 'Andrej Golenko', version: '0.1.0' });
include('common.js');
splitEdges({ right: true, bottom: true });   // Trennlinien an diesen Rändern

const VK_BACK = 8, VK_RETURN = 13, VK_ESCAPE = 27, VK_LEFT = 37, VK_UP = 38, VK_RIGHT = 39, VK_DOWN = 40;
const SEP = '\u0001';
const ARTIST = '$if2(%album artist%,Unbekannter Interpret)';
const ALBUM = '$if2(%album%,%directory%)';
const YEAR = '[$left(%date%,4)]';
const TRACK_ORDER = '|%discnumber%|%tracknumber%|%title%|%path%';

// Ansichten: Ebenen mit Beschriftung, grauem Zusatz und Gruppierschlüssel; dazu die Sortierung
const VIEWS = [
    { name: 'Interpret › Album', levels: [
        { label: ARTIST, hint: '', key: ARTIST },
        { label: ALBUM, hint: YEAR, key: ALBUM + '|$directory_path(%path%)' },
    ], sort: ARTIST + '|' + YEAR + '|' + ALBUM + '|$directory_path(%path%)' + TRACK_ORDER },
    { name: 'Album', levels: [
        { label: ALBUM, hint: '$if2(%album artist%,)', key: ALBUM + '|$directory_path(%path%)', various: true },
    ], sort: ALBUM + '|$directory_path(%path%)' + TRACK_ORDER },
    { name: 'Genre › Interpret › Album', levels: [
        { label: '$if2(%genre%,Ohne Genre)', hint: '', key: '$if2(%genre%,Ohne Genre)' },
        { label: ARTIST, hint: '', key: ARTIST },
        { label: ALBUM, hint: YEAR, key: ALBUM + '|$directory_path(%path%)' },
    ], sort: '$if2(%genre%,Ohne Genre)|' + ARTIST + '|' + YEAR + '|' + ALBUM + '|$directory_path(%path%)' + TRACK_ORDER },
    { name: 'Jahr › Album', levels: [
        { label: '$if2($left(%date%,4),Ohne Jahr)', hint: '', key: '$if2($left(%date%,4),Ohne Jahr)' },
        { label: ALBUM, hint: '$if2(%album artist%,)', key: ALBUM + '|$directory_path(%path%)', various: true },
    ], sort: '$if2($left(%date%,4),Ohne Jahr)|' + ALBUM + '|$directory_path(%path%)' + TRACK_ORDER },
    { name: 'Album-Cover', grid: true, levels: [
        { label: ALBUM, hint: '$if2(%album artist%,)', key: ALBUM + '|$directory_path(%path%)', various: true },
    ], sort: ALBUM + '|$directory_path(%path%)' + TRACK_ORDER },
];
const TRACK_LABEL = '[%tracknumber%  ]%title%';
const TRACK_HINT = '[%length%]';

let viewIdx = clamp(window.GetProperty('Bibliothek: Ansicht', 0), 0, VIEWS.length - 1);
let W = 0, H = 0;
let query = '', focused = false;
let sorted = null, fields = [];          // sortierte Titel, je Titel [label0, hint0, key0, label1, …, trackLabel, trackHint]
let roots = [], rowsList = [];           // Baum und die gerade sichtbaren Zeilen
const expanded = new Set();
let offset = 0, hover = -1, hoverBtn = '', selected = -1, armed = false, libTotal = 0;
let rebuildTimer = 0;
let down = null;                         // Maus gedrückt auf einem Eintrag: Start fürs Ziehen
const MK_LBUTTON = 0x1;

// Raster: so viele Spalten wie Kacheln ab 120 px passen
const isGrid = () => !!VIEWS[viewIdx].grid;
function grid() {
    const pad = px(16), gap = px(14), min = px(120);
    const cols = Math.max(1, Math.floor((W - pad * 2 + gap) / (min + gap)));
    const tile = Math.max(px(40), Math.floor((W - pad * 2 - gap * (cols - 1)) / cols));
    return { pad, gap, cols, tile, rowH: tile + px(50) };
}
const lineH = () => (isGrid() ? grid().rowH : ROW());
const totalLines = () => (isGrid() ? Math.ceil(rowsList.length / grid().cols) : rowsList.length);
function tileRect(i) {
    const g = grid(), c = i % g.cols, r = Math.floor(i / g.cols);
    return { x: g.pad + c * (g.tile + g.gap), y: TOP() + px(4) + (r - offset) * g.rowH, w: g.tile, h: g.tile };
}
function tileButtons(t) {
    const d = px(30), m = px(8);
    return { add: { x: t.x + t.w - m - d, y: t.y + t.h - m - d, w: d, h: d }, play: { x: t.x + t.w - m * 2 - d * 2, y: t.y + t.h - m - d, w: d, h: d } };
}

// Cover fürs Raster, nach Albumschlüssel zwischengespeichert
const covers = new Map();
function coverFor(n) {
    let c = covers.get(n.key);
    if (!c) {
        if (covers.size >= 400) covers.clear();
        c = { handle: sorted.Item(n.start), img: null, loading: true };
        covers.set(n.key, c);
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
            const side = Math.min(image.Width, image.Height), size = Math.max(64, Math.min(side, grid().tile * 2));
            c.img = image.Clone(Math.floor((image.Width - side) / 2), Math.floor((image.Height - side) / 2), side, side).Resize(size, size);
        }
    });
    if (hit && isGrid()) window.Repaint();
}

const TOP = () => px(82), ROW = () => px(26), INDENT = () => px(16);
const searchBox = () => ({ x: px(16), y: px(42), w: Math.max(0, W - px(32)), h: px(28) });
const clearBtn = () => { const s = searchBox(); return { x: s.x + s.w - px(26), y: s.y + px(3), w: px(22), h: px(22) }; };
const addBtn = (y) => ({ x: W - px(36), y: y + Math.round((ROW() - px(22)) / 2), w: px(22), h: px(22) });
const fNote = gdi.Font('Segoe UI Symbol', px(28), 0);

// ---------- Daten ----------
function rebuild() {
    const view = VIEWS[viewIdx];
    let items = fb.GetLibraryItems();
    libTotal = items.Count;
    if (query) {
        try { items = fb.GetQueryItems(items, query); } catch (e) { items = fb.CreateHandleList(); }
    }
    sorted = items.Clone();
    sorted.OrderByFormat(fb.TitleFormat(view.sort), 1);
    const parts = [];
    view.levels.forEach((l) => parts.push(l.label, l.hint || '$if(,,)', l.key));
    parts.push(TRACK_LABEL, TRACK_HINT);
    fields = sorted.Count ? fb.TitleFormat(parts.join(SEP)).EvalWithMetadbs(sorted).map((v) => String(v).split(SEP)) : [];
    roots = groupRange(0, 0, sorted.Count, '');
    // Bei einer Suche mit wenigen Treffern gleich aufklappen
    if (query && roots.length <= 6 && !isGrid()) roots.forEach((n) => expandDeep(n, 2));
    flatten();
    window.Repaint();
}
function scheduleRebuild(ms) {
    if (rebuildTimer) window.ClearTimeout(rebuildTimer);
    rebuildTimer = window.SetTimeout(() => { rebuildTimer = 0; rebuild(); }, ms);
}

// Knoten der Ebene `level` für die Titel [start, end): aufeinanderfolgende gleiche Schlüssel
function groupRange(level, start, end, parentPath) {
    const nLevels = VIEWS[viewIdx].levels.length, out = [];
    if (level >= nLevels) {
        for (let i = start; i < end; i++) {
            const f = fields[i];
            out.push({ level, leaf: true, start: i, end: i + 1, label: f[nLevels * 3], hint: f[nLevels * 3 + 1], path: parentPath + SEP + i });
        }
        return out;
    }
    // various: Zusatz ist der Interpret; weicht er innerhalb der Gruppe ab, "Verschiedene Interpreten"
    const various = VIEWS[viewIdx].levels[level].various;
    let cur = null;
    for (let i = start; i < end; i++) {
        const f = fields[i], key = f[level * 3 + 2].toLowerCase();
        if (!cur || cur.key !== key) {
            cur = { level, leaf: false, key, start: i, end: i + 1, label: f[level * 3], hint: f[level * 3 + 1], path: parentPath + SEP + key, children: null };
            out.push(cur);
        } else {
            cur.end = i + 1;
            if (various && cur.hint !== f[level * 3 + 1]) cur.hint = 'Verschiedene Interpreten';
        }
    }
    return out;
}
function childrenOf(n) {
    if (!n.children) n.children = groupRange(n.level + 1, n.start, n.end, n.path);
    return n.children;
}
function expandDeep(n, depth) {
    if (n.leaf || depth <= 0) return;
    expanded.add(n.path);
    if (depth > 1) childrenOf(n).forEach((c) => expandDeep(c, depth - 1));
}
function flatten() {
    const keep = rowsList[selected] ? rowsList[selected].path : null;
    rowsList = [];
    if (isGrid()) { rowsList = roots.slice(); selected = keep ? rowsList.findIndex((n) => n.path === keep) : -1; clampOffset(); return; }
    const walk = (nodes) => nodes.forEach((n) => {
        rowsList.push(n);
        if (!n.leaf && expanded.has(n.path)) walk(childrenOf(n));
    });
    walk(roots);
    selected = keep ? rowsList.findIndex((n) => n.path === keep) : -1;
    clampOffset();
}
function toggle(i) {
    const n = rowsList[i];
    if (!n || n.leaf) return;
    if (expanded.has(n.path)) expanded.delete(n.path); else expanded.add(n.path);
    flatten();
    // Aufgeklappt: Kinder möglichst ins Bild holen
    if (expanded.has(n.path)) {
        const last = i + countOpen(n);  // Zeilen im Baum
        if (last >= offset + visibleRows()) offset = Math.min(i, last - visibleRows() + 1);
        clampOffset();
    }
    window.Repaint();
}
function countOpen(n) {
    if (n.leaf || !expanded.has(n.path)) return 0;
    return childrenOf(n).reduce((s, c) => s + 1 + countOpen(c), 0);
}
function handlesOf(n) {
    const hl = fb.CreateHandleList();
    for (let i = n.start; i < n.end; i++) hl.Add(sorted.Item(i));
    return hl;
}

// ---------- Aktionen ----------
function targetPlaylist() {
    let p = plman.ActivePlaylist;
    if (p < 0 || plman.IsPlaylistLocked(p)) p = plman.FindOrCreatePlaylist('Default', true);
    return p;
}
function addNode(n) {
    if (!n) return;
    const p = targetPlaylist();
    plman.InsertPlaylistItems(p, plman.PlaylistItemCount(p), handlesOf(n), false);
}
function playNode(n) {
    if (!n) return;
    const p = targetPlaylist(), base = plman.PlaylistItemCount(p);
    plman.InsertPlaylistItems(p, base, handlesOf(n), false);
    plman.ActivePlaylist = p;
    plman.ExecutePlaylistDefaultAction(p, base);
}
function newPlaylistNode(n) {
    if (!n) return;
    const p = plman.CreatePlaylist(plman.PlaylistCount, n.label);
    plman.InsertPlaylistItems(p, 0, handlesOf(n), false);
    plman.ActivePlaylist = p;
}
function setQuery(q) {
    query = q;
    offset = 0; selected = -1;
    scheduleRebuild(query ? 250 : 0);
    window.Repaint();
}

// ---------- Liste ----------
const visibleRows = () => Math.max(1, Math.floor((H - TOP()) / lineH()));
function clampOffset() { offset = clamp(offset, 0, Math.max(0, totalLines() - visibleRows())); }
function ensureVisible(i) {
    const line = isGrid() ? Math.floor(i / grid().cols) : i;
    if (line < offset) offset = line;
    else if (line >= offset + visibleRows()) offset = line - visibleRows() + 1;
    clampOffset();
}
// Eintrag unter der Maus: Zeile im Baum, Kachel im Raster
function itemAt(x, y) {
    if (y < TOP()) return -1;
    if (isGrid()) {
        const g = grid(), line = offset + Math.floor((y - TOP()) / g.rowH), c = Math.floor((x - g.pad) / (g.tile + g.gap));
        if (c < 0 || c >= g.cols || x - g.pad - c * (g.tile + g.gap) > g.tile) return -1;
        const i = line * g.cols + c;
        return i < rowsList.length ? i : -1;
    }
    const i = offset + Math.floor((y - TOP()) / ROW());
    return i < rowsList.length ? i : -1;
}

// ---------- Zeichnen ----------
function on_paint(gr) {
    if (!W || !H) return;
    hq(gr);
    gr.FillSolidRect(0, 0, W, H, C.sidebar);
    drawTabs(gr, 'lib', hoverBtn);

    // Suchfeld
    const s = searchBox();
    if (s.w > px(60)) {
        roundRect(gr, s.x, s.y, s.w, s.h, px(6), focused || query ? C.select : C.hover);
        const cx = s.x + px(14), cy = s.y + s.h / 2, lw = Math.max(1, px(1.5)), col = query ? C.text : C.faint;
        // Lupe: Kreis bei (1,1) Größe 9, Stiel von (9,9) nach (12,12), in einer 14er-Box
        ssIcon(gr, 'mag:' + col, cx - px(6), cy - px(6), px(14), px(14), (g, bb) => {
            const k = bb.w / px(14), q = (v) => px(v) * k;
            g.DrawEllipse(q(1), q(1), q(9), q(9), lw * k, col);
            g.DrawLine(q(9), q(9), q(12), q(12), lw * k, col);
        });
        const tx = s.x + px(28), tw = s.w - px(28) - (query ? px(30) : px(8));
        if (query) {
            gr.GdiDrawText(query, F.row, C.text, tx, s.y, tw, s.h, TXT);
            if (focused) {
                const cw = Math.min(tw, gr.CalcTextWidth(query, F.row));
                gr.FillSolidRect(tx + cw + 1, s.y + px(7), 1, s.h - px(14), C.text);
            }
            const c = clearBtn(), hot = hoverBtn === 'clear';
            if (hot) roundRect(gr, c.x, c.y, c.w, c.h, px(5), C.hover);
            const m = c.x + c.w / 2, n = c.y + c.h / 2, a = px(4);
            const xc = hot ? C.text : C.dim;
            ssIcon(gr, 'x:' + xc, m - a - px(2), n - a - px(2), a * 2 + px(4), a * 2 + px(4), (g, bb) => {
                const k = bb.w / (a * 2 + px(4)), o = px(2) * k, e = (px(2) + a * 2) * k;
                g.DrawLine(o, o, e, e, lw * k, xc);
                g.DrawLine(o, e, e, o, lw * k, xc);
            });
        } else {
            const ph = libTotal ? 'In ' + libTotal + ' Titeln suchen' : 'Suchen';
            gr.GdiDrawText(ph, F.row, C.faint, tx, s.y, tw, s.h, TXT);
            if (focused) gr.FillSolidRect(tx, s.y + px(7), 1, s.h - px(14), C.text);
        }
    }

    const rh = ROW();
    if (isGrid() && rowsList.length) { paintGrid(gr); paintScrollbar(gr); gr.FillSolidRect(W - 1, 0, 1, H, C.line); splitPaint(gr); return; }
    if (!rowsList.length) {
        const msg = query ? 'Keine Treffer' : libTotal ? '' : 'Die Bibliothek ist leer. Rechtsklick › Bibliothek einrichten…';
        gr.GdiDrawText(msg, F.small, C.faint, px(20), TOP(), W - px(40), rh * 2, TXT);
    }
    let y = TOP();
    const end = Math.min(rowsList.length, offset + visibleRows());
    for (let i = offset; i < end; i++, y += rh) {
        const n = rowsList[i], hot = i === hover;
        if (i === selected) roundRect(gr, px(8), y, W - px(16), rh, px(6), C.select);
        else if (hot) roundRect(gr, px(8), y, W - px(16), rh, px(6), C.hover);
        const x0 = px(14) + n.level * INDENT(), cy = y + rh / 2;
        if (!n.leaf) {
            const open = expanded.has(n.path), col = hot ? C.text : C.faint, a = px(4);
            // Dreieck ▾ / ▸ in einer Box von 2a × 2a ab (x0, cy − a)
            ssIcon(gr, 'tri:' + open + ':' + col, x0, cy - a, a * 2, a * 2, (g, bb) => {
                const k = bb.w / (a * 2), A = a * k;
                if (open) g.FillPolygon(col, 0, [0, A / 2, A * 2, A / 2, A, A * 2]);
                else g.FillPolygon(col, 0, [A / 2, 0, A * 2, A, A / 2, A * 2]);
            });
        }
        const tx = x0 + px(16);
        const right = hot ? W - px(42) : W - px(14);
        const count = n.leaf ? n.hint : String(n.end - n.start);
        const cw = hot ? 0 : Math.ceil(gr.CalcTextWidth(count, F.small)) + px(8);
        const avail = Math.max(0, right - cw - tx);
        const font = n.level === 0 && !n.leaf ? F.rowBold : F.row;
        const lw = Math.min(avail, Math.ceil(gr.CalcTextWidth(n.label, font)) + px(2));
        gr.GdiDrawText(n.label, font, hot || i === selected || n.level === 0 ? C.text : C.dim, tx, y, lw, rh, TXT);
        if (!n.leaf && n.hint && avail - lw > px(30)) gr.GdiDrawText(n.hint, F.small, C.faint, tx + lw + px(6), y, avail - lw - px(6), rh, TXT);
        if (!hot) gr.GdiDrawText(count, F.small, C.faint, right - cw, y, cw, rh, TXT | DT_RIGHT);
        else {
            const b = addBtn(y);
            if (hoverBtn === 'add') roundRect(gr, b.x, b.y, b.w, b.h, px(6), C.select);
            const m = Math.round(b.x + b.w / 2), q = Math.round(b.y + b.h / 2), a = px(5), lw2 = Math.max(1, px(2));
            gr.FillSolidRect(m - a, q - Math.floor(lw2 / 2), a * 2, lw2, hoverBtn === 'add' ? C.accent : C.dim);
            gr.FillSolidRect(m - Math.floor(lw2 / 2), q - a, lw2, a * 2, hoverBtn === 'add' ? C.accent : C.dim);
        }
    }
    paintScrollbar(gr);
    gr.FillSolidRect(W - 1, 0, 1, H, C.line);
    splitPaint(gr);
}

function paintScrollbar(gr) {
    const total = totalLines(), vis = visibleRows();
    if (total <= vis) return;
    const th = H - TOP() - px(8), h = Math.max(px(24), Math.round(th * vis / total));
    const ty = TOP() + px(4) + Math.round((th - h) * offset / (total - vis));
    roundRect(gr, W - px(6), ty, px(3), h, px(1.5), C.line);
}

function paintGrid(gr) {
    const g = grid(), first = offset * g.cols, last = Math.min(rowsList.length, (offset + visibleRows() + 1) * g.cols);
    for (let i = first; i < last; i++) {
        const n = rowsList[i], t = tileRect(i), hot = i === hover;
        if (t.y > H) break;
        const c = coverFor(n);
        if (c.img) gr.DrawImage(c.img, t.x, t.y, t.w, t.h, 0, 0, c.img.Width, c.img.Height);
        else {
            roundRect(gr, t.x, t.y, t.w, t.h, px(6), C.select);
            gr.GdiDrawText('\u266A', fNote, C.faint, t.x, t.y, t.w, t.h, TXT | DT_CENTER);
        }
        if (i === selected) gr.DrawRect(t.x - 1, t.y - 1, t.w + 1, t.h + 1, 2, C.accent);
        if (hot) {
            gr.FillSolidRect(t.x, t.y, t.w, t.h, RGBA(0, 0, 0, 70));
            const b = tileButtons(t);
            for (const id of ['play', 'add']) {
                const r = b[id], on = hoverBtn === id;
                const col = on ? C.bar : C.text, bg = on ? C.accent : RGBA(20, 21, 24, 220);
                // Runder Knopf mit ▶ bzw. +, als ein kantenglattes Bild
                ssIcon(gr, 'tbtn:' + id + ':' + bg + ':' + col, r.x, r.y, r.w, r.h, (g, bb) => {
                    const k = bb.w / r.w, m = bb.w / 2, a = px(5) * k;
                    g.FillEllipse(0, 0, bb.w, bb.h, bg);
                    if (id === 'play') g.FillPolygon(col, 0, [m - a * 0.6, m - a, m + a, m, m - a * 0.6, m + a]);
                    else {
                        const lw = Math.max(1, px(2)) * k;
                        g.FillSolidRect(m - a, m - lw / 2, a * 2, lw, col);
                        g.FillSolidRect(m - lw / 2, m - a, lw, a * 2, col);
                    }
                });
            }
        }
        gr.GdiDrawText(n.label, F.row, hot || i === selected ? C.text : C.dim, t.x, t.y + t.h + px(6), t.w, px(18), TXT);
        const sub = [n.hint, (n.end - n.start) + ' Titel'].filter(Boolean).join('  ·  ');
        gr.GdiDrawText(sub, F.small, C.faint, t.x, t.y + t.h + px(25), t.w, px(16), TXT);
    }
}

// ---------- Maus ----------
function hitButton(x, y) {
    const tab = tabAt(x, y);
    if (tab) return tab;
    if (query && inside(x, y, clearBtn())) return 'clear';
    if (inside(x, y, searchBox())) return 'search';
    const i = itemAt(x, y);
    if (i < 0) return '';
    if (isGrid()) {
        const b = tileButtons(tileRect(i));
        return inside(x, y, b.play) ? 'play' : inside(x, y, b.add) ? 'add' : '';
    }
    if (inside(x, y, addBtn(TOP() + (i - offset) * ROW()))) return 'add';
    return '';
}
function on_mouse_move(x, y, mask) {
    if (splitMove(x, y)) { if (hover !== -1 || hoverBtn) { hover = -1; hoverBtn = ''; window.Repaint(); } return; }
    // Ziehen: echte Titel-Handles, die Titelliste und die Playlists nehmen sie an
    if (down && (mask & MK_LBUTTON) && Math.abs(x - down.x) + Math.abs(y - down.y) > px(8)) {
        const n = rowsList[down.i];
        down = null; armed = false;
        if (n) fb.DoDragDrop(window.ID, handlesOf(n), 1);
        hover = -1; hoverBtn = '';
        window.Repaint();
        return;
    }
    const i = itemAt(x, y), b = hitButton(x, y);
    if (i !== hover || b !== hoverBtn) {
        hover = i; hoverBtn = b;
        window.SetCursor(b === 'search' ? 32513 : i >= 0 || b ? IDC_HAND : IDC_ARROW);   // 32513 = Textcursor
        window.Repaint();
    }
}
function on_mouse_leave() { splitLeave(); if (hover !== -1 || hoverBtn) { hover = -1; hoverBtn = ''; window.Repaint(); } }
function on_mouse_lbtn_down(x, y) {
    down = null;
    if (splitDown(x, y)) return;
    armed = true;
    const i = itemAt(x, y);
    down = i >= 0 && !hitButton(x, y) ? { x, y, i } : null;
}
function on_mouse_lbtn_up(x, y) {
    if (splitUp()) return;
    down = null;
    if (!armed) return;
    armed = false;
    const b = hitButton(x, y), i = itemAt(x, y);
    if (b.startsWith('tab:')) { if (b === 'tab:dir') switchLeft('dir'); }
    else if (b === 'clear') setQuery('');
    else if (b === 'add') { selected = i; addNode(rowsList[i]); window.Repaint(); }
    else if (b === 'play') { selected = i; playNode(rowsList[i]); window.Repaint(); }
    else if (i >= 0) {
        selected = i;
        if (!rowsList[i].leaf) toggle(i); else window.Repaint();
    }
}
function on_mouse_lbtn_dblclk(x, y) {
    if (splitDblclk(x, y)) return;
    const i = itemAt(x, y);
    if (i < 0 || i !== selected || hitButton(x, y)) return;
    if (isGrid()) playNode(rowsList[i]);           // Album-Kachel: abspielen
    else if (rowsList[i].leaf) addNode(rowsList[i]);
}
function on_mouse_wheel(step) { offset -= step * (isGrid() ? 1 : 3); clampOffset(); window.Repaint(); }
function on_focus(f) { focused = f; window.RepaintRect(0, 0, W, TOP()); }

function on_mouse_rbtn_up(x, y) {
    if (utils.IsKeyPressed(VK_SHIFT)) return false;
    const i = itemAt(x, y), n = rowsList[i] || null;
    if (i >= 0) { selected = i; window.Repaint(); }
    const menu = window.CreatePopupMenu();
    const ok = n ? MF_STRING : MF_GRAYED;
    menu.AppendMenuItem(ok, 1, 'Abspielen');
    menu.AppendMenuItem(ok, 2, 'Zur Playlist hinzufügen');
    menu.AppendMenuItem(ok, 3, 'Als neue Playlist öffnen');
    menu.AppendMenuSeparator();
    const views = window.CreatePopupMenu();
    VIEWS.forEach((v, k) => views.AppendMenuItem(MF_STRING, 40 + k, v.name));
    views.CheckMenuRadioItem(40, 40 + VIEWS.length - 1, 40 + viewIdx);
    views.AppendTo(menu, MF_STRING, 'Ansicht');
    menu.AppendMenuItem(expanded.size ? MF_STRING : MF_GRAYED, 4, 'Alles einklappen');
    menu.AppendMenuSeparator();
    menu.AppendMenuItem(MF_STRING, 5, 'Bibliothek einrichten…');
    appendAccentMenu(menu, 10);
    const id = menu.TrackPopupMenu(x, y);
    if (handleAccentMenu(id, 10)) return true;
    if (!n && id >= 1 && id <= 3) return true;
    if (id === 1) playNode(n);
    else if (id === 2) addNode(n);
    else if (id === 3) newPlaylistNode(n);
    else if (id === 4) { expanded.clear(); offset = 0; flatten(); window.Repaint(); }
    else if (id === 5) { if (!fb.RunMainMenuCommand('Library/Configure')) fb.ShowPreferences(); }
    else if (id >= 40 && id < 40 + VIEWS.length) {
        viewIdx = id - 40;
        window.SetProperty('Bibliothek: Ansicht', viewIdx);
        expanded.clear(); offset = 0; selected = -1;
        rebuild();
    }
    return true;
}

// ---------- Tastatur: Tippen sucht ----------
window.DlgCode = 0x0004;
function on_char(code) {
    if (code === VK_BACK) { if (query) setQuery(query.slice(0, -1)); return; }
    if (code === VK_ESCAPE) { if (query) setQuery(''); return; }
    if (code < 32) return;
    setQuery(query + String.fromCharCode(code));
}
function on_key_down(vk) {
    const n = rowsList.length;
    switch (vk) {
        case VK_UP: selected = Math.max(0, selected - (isGrid() ? grid().cols : 1)); break;
        case VK_DOWN: selected = Math.min(n - 1, selected + (isGrid() ? grid().cols : 1)); break;
        case VK_RIGHT: if (isGrid()) { selected = Math.min(n - 1, selected + 1); break; } if (rowsList[selected] && !rowsList[selected].leaf && !expanded.has(rowsList[selected].path)) toggle(selected); return true;
        case VK_LEFT: {
            if (isGrid()) { selected = Math.max(0, selected - 1); break; }
            const cur = rowsList[selected];
            if (!cur) return true;
            if (!cur.leaf && expanded.has(cur.path)) toggle(selected);
            else { for (let k = selected - 1; k >= 0; k--) if (rowsList[k].level < cur.level) { selected = k; break; } }
            break;
        }
        case VK_RETURN: if (rowsList[selected]) addNode(rowsList[selected]); return true;
        case VK_BACK: case VK_ESCAPE: return true;     // erledigt on_char
        default: return false;
    }
    if (n && selected >= 0) ensureVisible(selected);
    window.Repaint();
    return true;
}

// ---------- Ereignisse ----------
function on_size(w, h) { W = w; H = h; clampOffset(); }
function on_library_items_added() { scheduleRebuild(1000); }
function on_library_items_removed() { scheduleRebuild(1000); }
function on_library_items_changed() { scheduleRebuild(1500); }

rebuild();
