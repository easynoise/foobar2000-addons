'use strict';
// Gemeinsame Teile aller Panels des Skins "Dark Minimal (Panels UI)":
// Farben, Akzentfarbe (als Skin-Variable geteilt), Schriften, Hilfsfunktionen, Icons.

// ---------- Konstanten ----------
const DT_CENTER = 0x1, DT_RIGHT = 0x2, DT_VCENTER = 0x4, DT_SINGLELINE = 0x20, DT_NOPREFIX = 0x800, DT_END_ELLIPSIS = 0x8000;
const TXT = DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX | DT_END_ELLIPSIS;
const MK_SHIFT = 0x4, MK_CONTROL = 0x8;
const VK_SHIFT = 16, VK_CONTROL = 17;
const IDC_ARROW = 32512, IDC_HAND = 32649;
const MF_STRING = 0x0, MF_GRAYED = 0x1, MF_CHECKED = 0x8;

// ---------- Farben ----------
function RGB(r, g, b) { return 0xff000000 | (r << 16) | (g << 8) | b; }
function RGBA(r, g, b, a) { return (a << 24) | (r << 16) | (g << 8) | b; }
const chan = (c, sh) => (c >>> sh) & 255;
function mix(c1, c2, t) {
    const m = (sh) => Math.round(chan(c1, sh) + (chan(c2, sh) - chan(c1, sh)) * t);
    return RGB(m(16), m(8), m(0));
}

const ACCENTS = [
    ['Türkis', RGB(45, 212, 191)],
    ['Orange', RGB(255, 140, 66)],
    ['Pink', RGB(255, 92, 141)],
    ['Blau', RGB(77, 148, 255)],
    ['Lime', RGB(163, 230, 53)],
    ['Violett', RGB(167, 139, 250)],
];

const C = {
    bg: RGB(18, 19, 22),
    sidebar: RGB(13, 14, 16),
    bar: RGB(23, 24, 28),
    line: RGB(34, 36, 42),
    hover: RGB(28, 30, 35),
    select: RGB(38, 41, 48),
    text: RGB(232, 233, 236),
    dim: RGB(138, 143, 153),
    faint: RGB(88, 93, 103),
    accent: ACCENTS[0][1],
};

// Die Akzentfarbe ist eine Skin-Variable: alle Panels lesen dieselbe und hören auf Änderungen.
const ACCENT_VAR = 'dm.accent';
const hasPui = typeof panelsui !== 'undefined' && panelsui.IsAvailable;
function readAccent() {
    const v = hasPui ? panelsui.GetVariable(ACCENT_VAR, '') : '';
    C.accent = v !== '' && !isNaN(Number(v)) ? Number(v) | 0 : ACCENTS[0][1];
}
function setAccent(col) {
    C.accent = col | 0;
    if (hasPui) panelsui.SetVariable(ACCENT_VAR, String(C.accent));
    window.Repaint();
}
readAccent();

// Andere Panels oder der Skin haben eine Variable geändert
function on_panelsui_variable_changed(name) {
    if (String(name).toLowerCase() === ACCENT_VAR) { readAccent(); window.Repaint(); }
    if (typeof onSkinVariable === 'function') onSkinVariable(String(name).toLowerCase());
}

// Akzentfarben-Untermenü (IDs base … base+ACCENTS.length, base+20 = eigene Farbe)
function appendAccentMenu(menu, base) {
    const sub = window.CreatePopupMenu();
    ACCENTS.forEach((a, k) => sub.AppendMenuItem(MF_STRING, base + k, a[0]));
    const preset = ACCENTS.findIndex((a) => a[1] === C.accent);
    if (preset >= 0) sub.CheckMenuRadioItem(base, base + ACCENTS.length - 1, base + preset);
    sub.AppendMenuSeparator();
    sub.AppendMenuItem(preset < 0 ? MF_CHECKED : MF_STRING, base + 20, 'Eigene Farbe…');
    sub.AppendTo(menu, MF_STRING, 'Akzentfarbe');
}
function handleAccentMenu(id, base) {
    if (id >= base && id < base + ACCENTS.length) { setAccent(ACCENTS[id - base][1]); return true; }
    if (id === base + 20) { setAccent(utils.ColourPicker(window.ID, C.accent)); return true; }
    return false;
}

// ---------- Schriften ----------
let s = 1;
const F = {};
const px = (n) => Math.round(n * s);
function makeFonts() {
    s = window.DPI / 96;
    F.row = gdi.Font('Segoe UI', px(13), 0);
    F.rowBold = gdi.Font('Segoe UI Semibold', px(13), 0);
    F.small = gdi.Font('Segoe UI', px(11), 0);
    F.label = gdi.Font('Segoe UI Semibold', px(10), 0);
    F.title = gdi.Font('Segoe UI Semibold', px(24), 0);
    F.npTitle = gdi.Font('Segoe UI Semibold', px(14), 0);
    F.npArtist = gdi.Font('Segoe UI', px(12), 0);
    F.time = gdi.Font('Segoe UI', px(11), 0);
    F.note = gdi.Font('Segoe UI Symbol', px(22), 0);
}
makeFonts();

// ---------- Hilfsfunktionen ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const inside = (x, y, r) => r && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

// Längen runden wie %length%, laufende Zeit abrunden
function fmtTime(sec, round) {
    sec = Math.max(0, round ? Math.round(sec) : Math.floor(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), ss = sec % 60;
    const two = (n) => (n < 10 ? '0' : '') + n;
    return h > 0 ? h + ':' + two(m) + ':' + two(ss) : m + ':' + two(ss);
}

function volToPos(db) { return clamp((Math.pow(10, db / 50) - 0.01) / 0.99, 0, 1); }
function posToVol(p) { return clamp(50 * Math.log10(0.99 * p + 0.01), -100, 0); }

// Am Anfang jedes on_paint aufgerufen; bleibt als Stelle für Zeichen-Einstellungen.
// (SetSmoothingMode nimmt JS Panel an, glättet aber nicht – dafür gibt es ssIcon.)
function hq(gr) {}

// Kantenglatte Symbole: in 4-facher Größe einmal vorzeichnen, beim Zeichnen verkleinert
// einsetzen (das Verkleinern glättet die Kanten). fn(g, box) zeichnet in box = {x:0, y:0, w, h};
// key muss alles enthalten, was das Aussehen ändert (Farbe, Zustand).
const SS = 4, ssCache = new Map();
function ssIcon(gr, key, x, y, w, h, fn) {
    w = Math.round(w); h = Math.round(h);
    if (w <= 0 || h <= 0) return;
    const k = key + '@' + w + 'x' + h;
    let img = ssCache.get(k);
    if (!img) {
        if (ssCache.size > 600) ssCache.clear();
        img = gdi.CreateImage(w * SS, h * SS);
        const g = img.GetGraphics();
        fn(g, { x: 0, y: 0, w: w * SS, h: h * SS });
        img.ReleaseGraphics(g);
        ssCache.set(k, img);
    }
    gr.DrawImage(img, Math.round(x), Math.round(y), w, h, 0, 0, img.Width, img.Height);
}
// Häufige Formen, kantenglatt
function ssCircle(gr, x, y, d, col) { ssIcon(gr, 'circle:' + col, x, y, d, d, (g, b) => g.FillEllipse(0, 0, b.w, b.h, col)); }
function ssPlus(gr, b, col, armPx, lwPx) {
    ssIcon(gr, 'plus:' + col + ':' + armPx + ':' + lwPx, b.x, b.y, b.w, b.h, (g, bb) => {
        const k = bb.w / b.w, cx = bb.w / 2, cy = bb.h / 2, a = armPx * k, lw = lwPx * k;
        g.FillSolidRect(cx - a, cy - lw / 2, a * 2, lw, col);
        g.FillSolidRect(cx - lw / 2, cy - a, lw, a * 2, col);
    });
}

function roundRect(gr, x, y, w, h, r, col) {
    if (w <= 0 || h <= 0) return;
    r = Math.min(r, w / 2, h / 2);
    if (r < 1) gr.FillSolidRect(x, y, w, h, col);
    else gr.FillRoundRect(x, y, w, h, r, r, col);
}

// ---------- Reiter oben links: Bibliothek | Ordner ----------
// Welches Panel oben links steht, sagt die Skin-Variable dm.left ('dir' = Ordner, sonst Bibliothek).
const LEFT_VAR = 'dm.left';
const LEFT_TABS = [['lib', 'BIBLIOTHEK', 76], ['dir', 'ORDNER', 54]];
function tabRects() {
    let x = px(20);
    return LEFT_TABS.map(([id, label, w]) => {
        const r = { id, label, x, y: px(14), w: px(w), h: px(22) };
        x += r.w + px(8);
        return r;
    });
}
function drawTabs(gr, active, hoverId) {
    for (const t of tabRects()) {
        const on = t.id === active;
        gr.GdiDrawText(t.label, F.label, on ? C.text : hoverId === 'tab:' + t.id ? C.dim : C.faint, t.x, t.y, t.w, px(16), TXT);
        if (on) gr.FillSolidRect(t.x, t.y + px(18), Math.min(t.w, gr.CalcTextWidth(t.label, F.label)), px(2), C.accent);
    }
}
function tabAt(x, y) { const t = tabRects().find((r) => inside(x, y, r)); return t ? 'tab:' + t.id : ''; }
function switchLeft(id) { if (hasPui) panelsui.SetVariable(LEFT_VAR, id); }

// ---------- Trennlinien der linken Spalte ----------
// Breite der linken Spalte (dm.sbw) und Höhe von Ordner-Browser/Bibliothek darin (dm.bh),
// beides in Promille, damit das Verhältnis beim Vergrößern des Fensters bleibt. main.txt
// liest die Variablen; ein Panel mit Trennlinie am Rand ruft die split*-Funktionen auf.
const SPLIT_W = 'dm.sbw', SPLIT_H = 'dm.bh', SPLIT_W_DEF = 400, SPLIT_H_DEF = 550;
const IDC_SIZEWE = 32644, IDC_SIZENS = 32645;
const split = { edges: {}, hover: '', drag: null };
function pvarNum(name, def) { const v = hasPui ? Number(panelsui.GetVariable(name, '')) : NaN; return v > 0 ? v : def; }
function setPvarNum(name, v) { if (hasPui && String(v) !== panelsui.GetVariable(name, '')) panelsui.SetVariable(name, String(v)); }
// edges: { right, bottom, top } – welche Ränder dieses Panels Trennlinien sind
function splitEdges(edges) { split.edges = edges; }
function splitAt(x, y) {
    if (!hasPui) return '';
    const e = split.edges, g = px(5);
    if (typeof e.top === 'function' ? e.top() : e.top) { if (y < g) return 'top'; }
    if (e.bottom && y >= window.Height - g) return 'bottom';
    if (e.right && x >= window.Width - g) return 'right';
    return '';
}
function splitCursor(k) { window.SetCursor(k === 'right' ? IDC_SIZEWE : IDC_SIZENS); }
// true: die Maus gehört gerade der Trennlinie
function splitMove(x, y) {
    const d = split.drag;
    if (d) {
        splitCursor(d.kind);
        if (d.kind === 'right') {
            const min = Math.max(150, Math.ceil(px(200) * 1000 / d.total));
            setPvarNum(SPLIT_W, clamp(Math.round(x * 1000 / d.total), min, 700));
        } else {
            const cur = pvarNum(SPLIT_H, SPLIT_H_DEF);
            const top = d.kind === 'bottom' ? y : d.mid * cur / 1000 + y;   // Ränder oben verschieben sich mit
            const min = Math.max(150, Math.ceil(px(110) * 1000 / d.mid));
            setPvarNum(SPLIT_H, clamp(Math.round(top * 1000 / d.mid), min, 1000 - min));
        }
        return true;
    }
    const k = splitAt(x, y);
    if (k !== split.hover) { split.hover = k; window.Repaint(); }
    if (k) splitCursor(k);
    return !!k;
}
function splitDown(x, y) {
    const k = splitAt(x, y);
    if (!k) return false;
    const w = pvarNum(SPLIT_W, SPLIT_W_DEF), h = pvarNum(SPLIT_H, SPLIT_H_DEF);
    split.drag = {
        kind: k,
        total: window.Width * 1000 / w,                                                    // Fensterbreite
        mid: k === 'bottom' ? window.Height * 1000 / h : window.Height * 1000 / (1000 - h), // Spaltenhöhe
    };
    return true;
}
function splitUp() { if (!split.drag) return false; split.drag = null; window.Repaint(); return true; }
function splitDblclk(x, y) {
    const k = splitAt(x, y);
    if (!k) return false;
    if (k === 'right') setPvarNum(SPLIT_W, SPLIT_W_DEF); else setPvarNum(SPLIT_H, SPLIT_H_DEF);
    return true;
}
function splitLeave() { if (split.hover && !split.drag) { split.hover = ''; window.Repaint(); } }
// Am Ende von on_paint: Linie der Trennlinie unter der Maus hervorheben
function splitPaint(gr) {
    const k = split.drag ? split.drag.kind : split.hover;
    if (!k) return;
    const W = window.Width, H = window.Height;
    if (k === 'right') gr.FillSolidRect(W - px(2), 0, px(2), H, C.accent);
    else if (k === 'bottom') gr.FillSolidRect(0, H - px(2), W, px(2), C.accent);
    else gr.FillSolidRect(0, 0, W, px(2), C.accent);
}
