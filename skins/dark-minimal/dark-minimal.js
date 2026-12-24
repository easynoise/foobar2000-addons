'use strict';
// Dark Minimal: ein komplettes foobar2000-Fenster in einem einzigen JS Panel.
// Playlist-Seitenleiste, Titelliste, Cover, Steuerung, Seekbar und Lautstärke.
// Benötigt: foobar2000 v2 + JS Panel (foo_js_panel).

window.DefineScript('Dark Minimal', { author: 'Andrej Golenko', version: '0.1.0' });

// ---------- Konstanten ----------
const DT_CENTER = 0x1, DT_RIGHT = 0x2, DT_VCENTER = 0x4, DT_SINGLELINE = 0x20, DT_NOPREFIX = 0x800, DT_END_ELLIPSIS = 0x8000;
const TXT = DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX | DT_END_ELLIPSIS;
const MK_SHIFT = 0x4, MK_CONTROL = 0x8;
const VK_SHIFT = 16, VK_CONTROL = 17, VK_RETURN = 13, VK_DELETE = 46, VK_UP = 38, VK_DOWN = 40;
const VK_PGUP = 33, VK_PGDN = 34, VK_HOME = 36, VK_END = 35, VK_SPACE = 32, VK_A = 65;
const IDC_ARROW = 32512, IDC_HAND = 32649;
const MF_STRING = 0x0, MF_GRAYED = 0x1, MF_CHECKED = 0x8;
const ORDER_NAMES = ['Standard', 'Playlist wiederholen', 'Titel wiederholen', 'Zufall', 'Titel mischen', 'Alben mischen', 'Ordner mischen'];

// ---------- Farben ----------
function RGB(r, g, b) { return 0xff000000 | (r << 16) | (g << 8) | b; }
function RGBA(r, g, b, a) { return (a << 24) | (r << 16) | (g << 8) | b; }
function mix(c1, c2, t) {
    const ch = (c, sh) => (c >>> sh) & 255;
    const m = (sh) => Math.round(ch(c1, sh) + (ch(c2, sh) - ch(c1, sh)) * t);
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
    accent: 0,
};

const settings = {
    accent: window.GetProperty('Akzentfarbe', ACCENTS[0][1]),
    sidebar: window.GetProperty('Seitenleiste anzeigen', true),
    albumColumn: window.GetProperty('Album-Spalte anzeigen', true),
};
C.accent = settings.accent;

// ---------- Schriften (werden in on_size an die DPI angepasst) ----------
let s = 1;
const F = {};
function makeFonts() {
    s = window.DPI / 96;
    const px = (n) => Math.round(n * s);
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

// ---------- Titelformatierung ----------
const SEP = '\u0001';
const tfRow = fb.TitleFormat(['[%tracknumber%]', '%title%', '[%artist%]', '[%album%]', '[%length%]'].join(SEP));
const tfNpTitle = fb.TitleFormat('%title%');
const tfNpArtist = fb.TitleFormat('[%artist%][  ·  %album%]');

// ---------- Zustand ----------
let W = 0, H = 0;
const R = { visible: 1, plRowH: 30 }; // Layout-Rechtecke (gefüllt in layout())
let buttons = [];        // Steuer-Buttons im unteren Balken
let hover = '';          // Kennung des Elements unter der Maus
let pressed = '';        // Button, auf dem die Maustaste gedrückt wurde
let drag = null;         // 'seek' | 'vol' | 'scroll'
let dragValue = 0;       // 0..1 beim Ziehen von Seekbar oder Lautstärke
let dragGrab = 0;
let mouseY = 0;

const list = { p: -1, items: null, count: 0, cache: [], offset: 0, anchor: -1, duration: 0 };
let plOffset = 0;        // Scrollposition der Playlist-Seitenleiste

let coverSrc = null;     // quadratisch zugeschnittenes Cover
let cover = null;        // auf Anzeigegröße skaliert
let coverHandle = null;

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

function roundRect(gr, x, y, w, h, r, col) {
    r = Math.min(r, w / 2, h / 2);
    if (w <= 0 || h <= 0) return;
    if (r < 1) gr.FillSolidRect(x, y, w, h, col);
    else gr.FillRoundRect(x, y, w, h, r, r, col);
}

// Kantenglatte Symbole: JS Panel glättet Formen nicht (SetSmoothingMode wirkt nicht). Darum
// in 4-facher Größe einmal vorzeichnen und verkleinert einsetzen; fn(g, box) zeichnet in
// box = {x:0, y:0, w, h}, key enthält alles, was das Aussehen ändert.
const SS = 4, ssCache = new Map();
function ssIcon(gr, key, x, y, w, h, fn) {
    w = Math.round(w); h = Math.round(h);
    if (w <= 0 || h <= 0) return;
    const k = key + '@' + w + 'x' + h;
    let img = ssCache.get(k);
    if (!img) {
        if (ssCache.size > 300) ssCache.clear();
        img = gdi.CreateImage(w * SS, h * SS);
        const g = img.GetGraphics();
        fn(g, { x: 0, y: 0, w: w * SS, h: h * SS });
        img.ReleaseGraphics(g);
        ssCache.set(k, img);
    }
    gr.DrawImage(img, Math.round(x), Math.round(y), w, h, 0, 0, img.Width, img.Height);
}
function ssCircle(gr, x, y, d, col) { ssIcon(gr, 'circle:' + col, x, y, d, d, (g, b) => g.FillEllipse(0, 0, b.w, b.h, col)); }

// ---------- Layout ----------
function layout() {
    const px = (n) => Math.round(n * s);
    R.barH = px(84);
    R.sidebar = { x: 0, y: 0, w: settings.sidebar && W >= px(640) ? px(210) : 0, h: H - R.barH };
    const mx = R.sidebar.w;
    R.header = { x: mx, y: 0, w: W - mx, h: px(72) };
    R.colHdr = { x: mx, y: R.header.h, w: W - mx, h: px(28) };
    R.rowH = px(30);
    R.list = { x: mx, y: R.header.h + R.colHdr.h, w: W - mx, h: Math.max(0, H - R.barH - R.header.h - R.colHdr.h) };
    R.visible = Math.max(1, Math.floor(R.list.h / R.rowH));
    R.plRowH = px(30);
    R.plList = { x: 0, y: px(56), w: R.sidebar.w, h: Math.max(0, R.sidebar.h - px(56)) };

    // Spalten der Titelliste
    const pad = px(24), numW = px(40), durW = px(64);
    const flex = R.list.w - pad * 2 - numW - durW - px(8);
    const showAlbum = settings.albumColumn && flex > px(560);
    const x0 = R.list.x + pad;
    R.cols = { num: { x: x0, w: numW } };
    R.cols.title = { x: x0 + numW, w: Math.round(flex * (showAlbum ? 0.44 : 0.6)) };
    R.cols.artist = { x: R.cols.title.x + R.cols.title.w, w: Math.round(flex * (showAlbum ? 0.28 : 0.4)) };
    R.cols.album = showAlbum ? { x: R.cols.artist.x + R.cols.artist.w, w: flex - R.cols.title.w - R.cols.artist.w } : null;
    R.cols.dur = { x: R.list.x + R.list.w - pad - durW, w: durW };

    // Unterer Balken
    const top = H - R.barH;
    R.bar = { x: 0, y: top, w: W, h: R.barH };
    const cs = px(56);
    R.cover = { x: px(16), y: top + Math.round((R.barH - cs) / 2), w: cs, h: cs };
    R.info = { x: R.cover.x + cs + px(12), y: R.cover.y, w: Math.round(clamp(W * 0.26, px(80), px(300))), h: cs };

    const cx = Math.round(W / 2), by = top + px(10), bs = px(32), ps = px(40), gap = px(44);
    buttons = [
        { id: 'shuffle', x: cx - gap * 2 - bs / 2, y: by + (ps - bs) / 2, w: bs, h: bs, draw: drawShuffle, run: toggleShuffle },
        { id: 'prev', x: cx - gap - bs / 2, y: by + (ps - bs) / 2, w: bs, h: bs, draw: drawPrev, run: () => fb.Prev() },
        { id: 'play', x: cx - ps / 2, y: by, w: ps, h: ps, draw: drawPlay, run: () => fb.PlayOrPause() },
        { id: 'next', x: cx + gap - bs / 2, y: by + (ps - bs) / 2, w: bs, h: bs, draw: drawNext, run: () => fb.Next() },
        { id: 'repeat', x: cx + gap * 2 - bs / 2, y: by + (ps - bs) / 2, w: bs, h: bs, draw: drawRepeat, run: cycleRepeat },
    ];
    buttons.forEach((b) => { b.x = Math.round(b.x); b.y = Math.round(b.y); });

    const seekW = Math.round(clamp(W * 0.4, px(160), px(560)));
    R.seek = { x: cx - Math.round(seekW / 2), y: top + px(56), w: seekW, h: px(16) };
    R.timeL = { x: R.seek.x - px(52), y: R.seek.y, w: px(44), h: R.seek.h };
    R.timeR = { x: R.seek.x + R.seek.w + px(8), y: R.seek.y, w: px(44), h: R.seek.h };

    const vw = px(100);
    R.vol = { x: W - px(20) - vw, y: top + Math.round(R.barH / 2) - px(8), w: vw, h: px(16) };
    R.volIcon = { id: 'mute', x: R.vol.x - px(32), y: R.vol.y - px(4), w: px(24), h: px(24) };
    buttons.push({ id: 'mute', x: R.volIcon.x, y: R.volIcon.y, w: R.volIcon.w, h: R.volIcon.h, draw: drawVolume, run: () => fb.VolumeMute() });

    // Ist die Mitte zu schmal, rückt die Info-Box nicht in die Buttons hinein
    R.info.w = Math.max(0, Math.min(R.info.w, R.timeL.x - px(16) - R.info.x));
    resizeCover();
    clampOffsets();
}

// ---------- Playlist-Daten ----------
function refreshList(keepOffset) {
    const p = plman.ActivePlaylist;
    if (p !== list.p) { list.offset = 0; list.anchor = -1; keepOffset = false; }
    list.p = p;
    list.items = p >= 0 ? plman.GetPlaylistItems(p) : null;
    list.count = list.items ? list.items.Count : 0;
    list.cache = [];
    list.duration = list.items ? list.items.CalcTotalDuration() : 0;
    if (!keepOffset) list.offset = 0;
    clampOffsets();
    window.Repaint();
}

function rowText(i) {
    let t = list.cache[i];
    if (!t) {
        t = tfRow.EvalWithMetadb(list.items.Item(i)).split(SEP);
        list.cache[i] = t;
    }
    return t;
}

function clampOffsets() {
    list.offset = clamp(list.offset, 0, Math.max(0, list.count - R.visible));
    const plVisible = Math.max(1, Math.floor((R.plList ? R.plList.h : 0) / (R.plRowH || 1)));
    plOffset = clamp(plOffset, 0, Math.max(0, plman.PlaylistCount - plVisible));
}

function ensureVisible(i) {
    if (i < 0) return;
    if (i < list.offset) list.offset = i;
    else if (i >= list.offset + R.visible) list.offset = i - R.visible + 1;
    clampOffsets();
}

function playingIndex() {
    const loc = plman.GetPlayingItemLocation();
    return loc.IsValid && loc.PlaylistIndex === list.p ? loc.PlaylistItemIndex : -1;
}

// ---------- Cover ----------
function loadCover() {
    const np = fb.IsPlaying ? fb.GetNowPlaying() : null;
    coverHandle = np;
    if (!np) { coverSrc = cover = null; window.Repaint(); return; }
    utils.GetAlbumArtAsync(window.ID, np, 0);
}

function resizeCover() {
    if (!coverSrc || !R.cover) { cover = null; return; }
    cover = coverSrc.Resize(R.cover.w * 2, R.cover.h * 2);
}

function on_get_album_art_done(handle, art_id, image) {
    if (!coverHandle || !handle || !handle.Compare(coverHandle)) return;
    if (image) {
        const side = Math.min(image.Width, image.Height);
        coverSrc = image.Clone(Math.floor((image.Width - side) / 2), Math.floor((image.Height - side) / 2), side, side);
    } else {
        coverSrc = null;
    }
    resizeCover();
    if (R.cover) window.RepaintRect(R.cover.x, R.cover.y, R.cover.w, R.cover.h);
}

// ---------- Wiedergabe-Reihenfolge ----------
const isShuffle = () => plman.PlaybackOrder >= 3;
const repeatMode = () => (plman.PlaybackOrder === 1 ? 1 : plman.PlaybackOrder === 2 ? 2 : 0);
function toggleShuffle() { plman.PlaybackOrder = isShuffle() ? 0 : 4; }
function cycleRepeat() { plman.PlaybackOrder = [1, 2, 0][repeatMode()]; }

// ---------- Icons ----------
function iconState(id) {
    switch (id) {
        case 'play': return (fb.IsPlaying && !fb.IsPaused ? 'pause' : 'play') + (hover === 'play' ? ':h' : '');
        case 'shuffle': return isShuffle() + ':' + C.accent;
        case 'repeat': return repeatMode() + ':' + C.accent;
        case 'mute': { const p = volToPos(fb.Volume); return fb.Volume <= -100 ? 'm' : p > 0.75 ? 3 : p > 0.4 ? 2 : p > 0.05 ? 1 : 0; }
        default: return '';
    }
}
function drawPlay(gr, b, col) {
    const playing = fb.IsPlaying && !fb.IsPaused;
    gr.FillEllipse(b.x, b.y, b.w, b.h, hover === 'play' ? RGB(255, 255, 255) : C.text);
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, u = b.w / 40;
    if (playing) {
        gr.FillSolidRect(Math.round(cx - 7 * u), Math.round(cy - 8 * u), Math.round(4 * u), Math.round(16 * u), C.bar);
        gr.FillSolidRect(Math.round(cx + 3 * u), Math.round(cy - 8 * u), Math.round(4 * u), Math.round(16 * u), C.bar);
    } else {
        gr.FillPolygon(C.bar, 0, [cx - 5 * u, cy - 9 * u, cx + 9 * u, cy, cx - 5 * u, cy + 9 * u]);
    }
}

function drawPrev(gr, b, col) {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, u = b.w / 32;
    gr.FillSolidRect(Math.round(cx - 8 * u), Math.round(cy - 7 * u), Math.max(2, Math.round(2.5 * u)), Math.round(14 * u), col);
    gr.FillPolygon(col, 0, [cx + 7 * u, cy - 7 * u, cx + 7 * u, cy + 7 * u, cx - 5 * u, cy]);
}

function drawNext(gr, b, col) {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, u = b.w / 32;
    gr.FillSolidRect(Math.round(cx + 5.5 * u), Math.round(cy - 7 * u), Math.max(2, Math.round(2.5 * u)), Math.round(14 * u), col);
    gr.FillPolygon(col, 0, [cx - 7 * u, cy - 7 * u, cx - 7 * u, cy + 7 * u, cx + 5 * u, cy]);
}

function drawShuffle(gr, b, col) {
    if (isShuffle()) col = C.accent;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, u = b.w / 32, lw = Math.max(1.5, 1.8 * u);
    gr.DrawLine(cx - 8 * u, cy - 5 * u, cx + 5 * u, cy + 5 * u, lw, col);
    gr.DrawLine(cx - 8 * u, cy + 5 * u, cx + 5 * u, cy - 5 * u, lw, col);
    gr.FillPolygon(col, 0, [cx + 4 * u, cy - 9 * u, cx + 9 * u, cy - 5 * u, cx + 4 * u, cy - 1 * u]);
    gr.FillPolygon(col, 0, [cx + 4 * u, cy + 1 * u, cx + 9 * u, cy + 5 * u, cx + 4 * u, cy + 9 * u]);
    if (isShuffle()) gr.FillEllipse(cx - 1.5 * u, b.y + b.h - 2 * u, 3 * u, 3 * u, col);
}

function drawRepeat(gr, b, col) {
    const mode = repeatMode();
    if (mode) col = C.accent;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, u = b.w / 32, lw = Math.max(1, Math.round(1.8 * u));
    gr.DrawRoundRect(Math.round(cx - 8 * u), Math.round(cy - 5 * u), Math.round(16 * u), Math.round(10 * u), 3 * u, 3 * u, lw, col);
    gr.FillSolidRect(Math.round(cx - 1 * u), Math.round(cy - 7 * u), Math.round(4 * u), Math.round(4 * u), C.bar);
    gr.FillPolygon(col, 0, [cx - 1 * u, cy - 8.5 * u, cx + 3.5 * u, cy - 5 * u, cx - 1 * u, cy - 1.5 * u]);
    if (mode) gr.FillEllipse(cx - 1.5 * u, b.y + b.h - 2 * u, 3 * u, 3 * u, col);
}

function drawVolume(gr, b, col) {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, u = b.w / 24;
    gr.FillSolidRect(Math.round(cx - 8 * u), Math.round(cy - 3 * u), Math.round(4 * u), Math.round(6 * u), col);
    gr.FillPolygon(col, 0, [cx - 5 * u, cy - 3 * u, cx, cy - 7 * u, cx, cy + 7 * u, cx - 5 * u, cy + 3 * u]);
    const lw = Math.max(1, 1.6 * u);
    if (fb.Volume <= -100) {
        gr.DrawLine(cx + 3 * u, cy - 3 * u, cx + 9 * u, cy + 3 * u, lw, col);
        gr.DrawLine(cx + 3 * u, cy + 3 * u, cx + 9 * u, cy - 3 * u, lw, col);
        return;
    }
    const p = volToPos(fb.Volume);
    if (p > 0.05) gr.DrawLine(cx + 3 * u, cy - 2.5 * u, cx + 3 * u, cy + 2.5 * u, lw, col);
    if (p > 0.4) gr.DrawLine(cx + 6 * u, cy - 5 * u, cx + 6 * u, cy + 5 * u, lw, col);
    if (p > 0.75) gr.DrawLine(cx + 9 * u, cy - 7.5 * u, cx + 9 * u, cy + 7.5 * u, lw, col);
}

// ---------- Zeichnen ----------
function on_paint(gr) {
    if (!W || !H) return;
    gr.FillSolidRect(0, 0, W, H, C.bg);
    if (R.sidebar.w) paintSidebar(gr);
    paintHeader(gr);
    paintList(gr);
    paintBar(gr);
}

function paintSidebar(gr) {
    const r = R.sidebar, px = (n) => Math.round(n * s);
    gr.FillSolidRect(r.x, r.y, r.w, r.h, C.sidebar);
    gr.GdiDrawText('PLAYLISTS', F.label, C.faint, px(20), px(20), r.w - px(40), px(20), TXT);
    const playing = plman.PlayingPlaylist;
    const n = plman.PlaylistCount;
    let y = R.plList.y;
    for (let i = plOffset; i < n && y + R.plRowH <= R.plList.y + R.plList.h; i++, y += R.plRowH) {
        const active = i === plman.ActivePlaylist;
        if (active) {
            roundRect(gr, px(8), y, r.w - px(16), R.plRowH, px(6), C.select);
            roundRect(gr, px(8), y + px(8), px(3), R.plRowH - px(16), px(1.5), C.accent);
        }
        else if (hover === 'pl:' + i) roundRect(gr, px(8), y, r.w - px(16), R.plRowH, px(6), C.hover);
        if (i === playing && fb.IsPlaying) ssCircle(gr, px(14), y + R.plRowH / 2 - px(3), px(6), C.accent);
        const cntW = px(44);
        gr.GdiDrawText(plman.GetPlaylistName(i), active ? F.rowBold : F.row, active ? C.text : C.dim, px(26), y, r.w - px(34) - cntW, R.plRowH, TXT);
        gr.GdiDrawText(String(plman.PlaylistItemCount(i)), F.small, C.faint, r.w - px(12) - cntW, y, cntW, R.plRowH, TXT | DT_RIGHT);
    }
    gr.FillSolidRect(r.x + r.w - 1, r.y, 1, r.h, C.line);
}

function paintHeader(gr) {
    const r = R.header, px = (n) => Math.round(n * s);
    const name = list.p >= 0 ? plman.GetPlaylistName(list.p) : 'Keine Playlist';
    gr.GdiDrawText(name, F.title, C.text, r.x + px(24), r.y + px(12), r.w - px(48), px(34), TXT);
    const sub = list.count === 1 ? '1 Titel' : list.count + ' Titel';
    gr.GdiDrawText(list.count ? sub + '  ·  ' + fmtTime(list.duration, true) : sub, F.small, C.dim, r.x + px(24), r.y + px(46), r.w - px(48), px(18), TXT);

    const h = R.colHdr, cols = R.cols;
    const head = (text, c, flags) => gr.GdiDrawText(text, F.label, C.faint, c.x, h.y, c.w - px(12), h.h, TXT | (flags || 0));
    head('#', cols.num);
    head('TITEL', cols.title);
    head('INTERPRET', cols.artist);
    if (cols.album) head('ALBUM', cols.album);
    head('DAUER', { x: cols.dur.x + px(12), w: cols.dur.w }, DT_RIGHT);
    gr.FillSolidRect(h.x + px(16), h.y + h.h - 1, h.w - px(32), 1, C.line);
}

function paintList(gr) {
    const r = R.list, px = (n) => Math.round(n * s), cols = R.cols;
    if (!list.count) {
        gr.GdiDrawText('Diese Playlist ist leer. Dateien hierher ziehen.', F.row, C.faint, r.x, r.y, r.w, Math.min(r.h, px(120)), TXT | DT_CENTER);
        return;
    }
    const playIdx = playingIndex();
    const end = Math.min(list.count, list.offset + R.visible);
    for (let i = list.offset, y = r.y; i < end; i++, y += R.rowH) {
        const sel = plman.IsPlaylistItemSelected(list.p, i);
        const isPlaying = i === playIdx;
        if (sel) roundRect(gr, r.x + px(12), y + 1, r.w - px(24), R.rowH - 2, px(6), C.select);
        else if (hover === 'row:' + i) roundRect(gr, r.x + px(12), y + 1, r.w - px(24), R.rowH - 2, px(6), C.hover);

        const t = rowText(i);
        const main = isPlaying ? C.accent : C.text;
        const second = isPlaying ? mix(C.accent, C.bg, 0.25) : C.dim;
        if (isPlaying) {
            const u = R.rowH / 30, cx = cols.num.x + px(6), cy = y + R.rowH / 2;
            if (fb.IsPaused) {
                gr.FillSolidRect(Math.round(cx), Math.round(cy - 5 * u), Math.round(3 * u), Math.round(10 * u), C.accent);
                gr.FillSolidRect(Math.round(cx + 6 * u), Math.round(cy - 5 * u), Math.round(3 * u), Math.round(10 * u), C.accent);
            } else {
                ssIcon(gr, 'pl-play:' + C.accent, cx, cy - 6 * u, 10 * u, 12 * u, (g, bb) => g.FillPolygon(C.accent, 0, [0, 0, bb.w, bb.h / 2, 0, bb.h]));
            }
        } else {
            gr.GdiDrawText(t[0], F.small, C.faint, cols.num.x, y, cols.num.w - px(8), R.rowH, TXT);
        }
        gr.GdiDrawText(t[1], isPlaying ? F.rowBold : F.row, main, cols.title.x, y, cols.title.w - px(16), R.rowH, TXT);
        gr.GdiDrawText(t[2], F.row, second, cols.artist.x, y, cols.artist.w - px(16), R.rowH, TXT);
        if (cols.album) gr.GdiDrawText(t[3], F.row, second, cols.album.x, y, cols.album.w - px(16), R.rowH, TXT);
        gr.GdiDrawText(t[4], F.small, isPlaying ? main : C.dim, cols.dur.x, y, cols.dur.w, R.rowH, TXT | DT_RIGHT);
    }

    // Scrollbalken
    const sb = scrollbarRect();
    if (sb) {
        const active = drag === 'scroll' || hover === 'scroll';
        roundRect(gr, sb.thumb.x, sb.thumb.y, sb.thumb.w, sb.thumb.h, sb.thumb.w / 2, active ? C.dim : C.line);
    }
}

function scrollbarRect() {
    if (list.count <= R.visible) return null;
    const px = (n) => Math.round(n * s), r = R.list;
    const track = { x: r.x + r.w - px(10), y: r.y + px(4), w: px(10), h: r.h - px(8) };
    const th = Math.max(px(28), Math.round(track.h * R.visible / list.count));
    const maxOff = list.count - R.visible;
    const ty = track.y + Math.round((track.h - th) * list.offset / maxOff);
    return { track, thumb: { x: track.x + px(3), y: ty, w: px(4), h: th }, maxOff };
}

function paintBar(gr) {
    const r = R.bar, px = (n) => Math.round(n * s);
    gr.FillSolidRect(r.x, r.y, r.w, r.h, C.bar);
    gr.FillSolidRect(r.x, r.y, r.w, 1, C.line);

    // Cover und Titel
    const c = R.cover;
    if (cover) {
        gr.DrawImage(cover, c.x, c.y, c.w, c.h, 0, 0, cover.Width, cover.Height);
    } else {
        roundRect(gr, c.x, c.y, c.w, c.h, px(6), C.hover);
        gr.GdiDrawText('\u266A', F.note, C.faint, c.x, c.y, c.w, c.h, TXT | DT_CENTER);
    }
    const i = R.info;
    if (i.w > px(20)) {
        if (fb.IsPlaying) {
            gr.GdiDrawText(tfNpTitle.Eval(), F.npTitle, hover === 'info' ? C.accent : C.text, i.x, i.y + px(8), i.w, px(20), TXT);
            gr.GdiDrawText(tfNpArtist.Eval(), F.npArtist, C.dim, i.x, i.y + px(29), i.w, px(18), TXT);
        } else {
            gr.GdiDrawText('Keine Wiedergabe', F.npTitle, C.faint, i.x, i.y, i.w, i.h, TXT);
        }
    }

    // Buttons
    buttons.forEach((b) => {
        let col = hover === b.id ? C.text : C.dim;
        if (pressed === b.id) col = C.accent;
        // kantenglatt über ssIcon; der Schlüssel enthält alles, was das Aussehen ändert
        ssIcon(gr, b.id + ':' + col + ':' + iconState(b.id), b.x, b.y, b.w, b.h, (g, bb) => b.draw(g, bb, col));
        if (b.id === 'repeat' && repeatMode() === 2) {
            const u = b.h / 32;
            gr.GdiDrawText('1', F.label, C.accent, b.x, Math.round(b.y + b.h / 2 - 5 * u), b.w, Math.round(10 * u), DT_CENTER | TXT);
        }
    });

    // Seekbar
    const sk = R.seek, len = fb.PlaybackLength, playing = fb.IsPlaying && len > 0;
    const pos = drag === 'seek' ? dragValue : playing ? clamp(fb.PlaybackTime / len, 0, 1) : 0;
    const th = px(4), ty = sk.y + Math.round((sk.h - th) / 2);
    const seekHot = playing && (hover === 'seek' || drag === 'seek');
    roundRect(gr, sk.x, ty, sk.w, th, th / 2, C.line);
    roundRect(gr, sk.x, ty, Math.round(sk.w * pos), th, th / 2, C.accent);
    if (seekHot) {
        const k = px(12);
        ssCircle(gr, sk.x + Math.round(sk.w * pos) - k / 2, sk.y + (sk.h - k) / 2, k, RGB(255, 255, 255));
    }
    const cur = drag === 'seek' ? dragValue * len : fb.PlaybackTime;
    gr.GdiDrawText(playing ? fmtTime(cur) : '0:00', F.time, C.dim, R.timeL.x, R.timeL.y, R.timeL.w, R.timeL.h, TXT | DT_RIGHT);
    gr.GdiDrawText(playing ? fmtTime(len, true) : '0:00', F.time, C.dim, R.timeR.x, R.timeR.y, R.timeR.w, R.timeR.h, TXT);

    // Lautstärke
    const v = R.vol;
    const vp = drag === 'vol' ? dragValue : volToPos(fb.Volume);
    const volHot = hover === 'vol' || drag === 'vol';
    roundRect(gr, v.x, ty - sk.y + v.y, v.w, th, th / 2, C.line);
    roundRect(gr, v.x, ty - sk.y + v.y, Math.round(v.w * vp), th, th / 2, C.accent);
    if (volHot) {
        const k = px(12);
        ssCircle(gr, v.x + Math.round(v.w * vp) - k / 2, v.y + (v.h - k) / 2, k, RGB(255, 255, 255));
    }
}

// ---------- Maus ----------
function hitTest(x, y) {
    for (const b of buttons) if (inside(x, y, b)) return b.id;
    if (inside(x, y, R.seek) || (inside(x, y, { x: R.seek.x, y: R.seek.y - 6 * s, w: R.seek.w, h: R.seek.h + 12 * s }))) return 'seek';
    if (inside(x, y, { x: R.vol.x - 4 * s, y: R.vol.y - 6 * s, w: R.vol.w + 8 * s, h: R.vol.h + 12 * s })) return 'vol';
    if (inside(x, y, R.cover) || inside(x, y, R.info)) return fb.IsPlaying ? 'info' : '';
    if (R.sidebar.w && inside(x, y, R.plList)) {
        const i = plOffset + Math.floor((y - R.plList.y) / R.plRowH);
        return i < plman.PlaylistCount ? 'pl:' + i : 'sidebar';
    }
    if (R.sidebar.w && inside(x, y, R.sidebar)) return 'sidebar';
    const sb = scrollbarRect();
    if (sb && inside(x, y, sb.track)) return 'scroll';
    if (inside(x, y, R.list)) {
        const i = list.offset + Math.floor((y - R.list.y) / R.rowH);
        return i < list.count ? 'row:' + i : 'list';
    }
    return '';
}

function setHover(id) {
    if (id === hover) return;
    hover = id;
    const clickable = id && id !== 'list' && id !== 'sidebar' && !id.startsWith('row:');
    window.SetCursor(clickable ? IDC_HAND : IDC_ARROW);
    window.Repaint();
}

function posIn(r, x) { return clamp((x - r.x) / r.w, 0, 1); }

function on_mouse_move(x, y) {
    mouseY = y;
    if (drag === 'seek') { dragValue = posIn(R.seek, x); window.Repaint(); return; }
    if (drag === 'vol') { dragValue = posIn(R.vol, x); fb.Volume = posToVol(dragValue); return; }
    if (drag === 'scroll') {
        const sb = scrollbarRect();
        if (sb) {
            const t = clamp((y - dragGrab - sb.track.y) / (sb.track.h - sb.thumb.h), 0, 1);
            const off = Math.round(t * sb.maxOff);
            if (off !== list.offset) { list.offset = off; window.Repaint(); }
        }
        return;
    }
    setHover(hitTest(x, y));
}

function on_mouse_leave() {
    if (!drag) setHover('');
}

function on_mouse_lbtn_down(x, y, mask) {
    const id = hitTest(x, y);
    pressed = '';
    if (buttons.some((b) => b.id === id)) { pressed = id; window.Repaint(); return; }
    if (id === 'seek' && fb.IsPlaying && fb.PlaybackLength > 0) { drag = 'seek'; dragValue = posIn(R.seek, x); window.Repaint(); return; }
    if (id === 'vol') { drag = 'vol'; dragValue = posIn(R.vol, x); fb.Volume = posToVol(dragValue); return; }
    if (id === 'scroll') {
        const sb = scrollbarRect();
        if (y >= sb.thumb.y && y < sb.thumb.y + sb.thumb.h) {
            drag = 'scroll';
            dragGrab = y - sb.thumb.y;
        } else {
            list.offset += (y < sb.thumb.y ? -1 : 1) * R.visible;
            clampOffsets();
        }
        window.Repaint();
        return;
    }
    if (id.startsWith('pl:')) { plman.ActivePlaylist = Number(id.slice(3)); return; }
    if (id.startsWith('row:')) { clickRow(Number(id.slice(4)), mask); return; }
    if (id === 'list' && list.p >= 0) { plman.ClearPlaylistSelection(list.p); window.Repaint(); }
}

function on_mouse_lbtn_up(x, y) {
    if (drag === 'seek') {
        fb.PlaybackTime = dragValue * fb.PlaybackLength;
    }
    const wasDrag = drag;
    drag = null;
    const id = hitTest(x, y);
    if (!wasDrag && pressed && pressed === id) {
        const b = buttons.find((bb) => bb.id === id);
        if (b) b.run();
    } else if (!wasDrag && id === 'info') {
        showPlaying();
    }
    pressed = '';
    setHover(id);
    window.Repaint();
}

function on_mouse_lbtn_dblclk(x, y) {
    const id = hitTest(x, y);
    if (id.startsWith('row:')) plman.ExecutePlaylistDefaultAction(list.p, Number(id.slice(4)));
    else if (id.startsWith('pl:')) {
        const p = Number(id.slice(3));
        if (plman.PlaylistItemCount(p)) plman.ExecutePlaylistDefaultAction(p, 0);
    } else on_mouse_lbtn_down(x, y, 0);
}

function on_mouse_wheel(step) {
    const id = hover;
    if (id === 'vol' || id === 'mute') {
        fb.Volume = posToVol(clamp(volToPos(fb.Volume) + step * 0.05, 0, 1));
        return;
    }
    if (id === 'sidebar' || id.startsWith('pl:')) {
        plOffset -= step;
        clampOffsets();
    } else {
        list.offset -= step * 3;
        clampOffsets();
    }
    // Hover-Zeile nach dem Scrollen neu bestimmen
    window.Repaint();
}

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

function showPlaying() {
    const loc = plman.GetPlayingItemLocation();
    if (!loc.IsValid) return;
    if (plman.ActivePlaylist !== loc.PlaylistIndex) plman.ActivePlaylist = loc.PlaylistIndex;
    refreshList(true);
    plman.ClearPlaylistSelection(list.p);
    plman.SetPlaylistSelectionSingle(list.p, loc.PlaylistItemIndex, true);
    plman.SetPlaylistFocusItem(list.p, loc.PlaylistItemIndex);
    list.offset = loc.PlaylistItemIndex - Math.floor(R.visible / 2);
    clampOffsets();
    window.Repaint();
}

// ---------- Kontextmenüs ----------
function on_mouse_rbtn_up(x, y) {
    if (utils.IsKeyPressed(VK_SHIFT)) return false; // Shift+Rechtsklick: Menü von JS Panel
    const id = hitTest(x, y);
    if (id.startsWith('row:')) trackMenu(x, y, Number(id.slice(4)));
    else if (id.startsWith('pl:')) playlistMenu(x, y, Number(id.slice(3)));
    else if (id === 'sidebar') playlistMenu(x, y, -1);
    else if (id === 'info') nowPlayingMenu(x, y);
    else skinMenu(x, y);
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

function nowPlayingMenu(x, y) {
    const menu = window.CreatePopupMenu();
    const cm = fb.CreateContextMenuManager();
    menu.AppendMenuItem(MF_STRING, 1, 'In der Playlist zeigen');
    menu.AppendMenuSeparator();
    cm.InitNowPlaying();
    cm.BuildMenu(menu, 100);
    const id = menu.TrackPopupMenu(x, y);
    if (id === 1) showPlaying();
    else if (id >= 100) cm.ExecuteByID(id - 100);
}

function playlistMenu(x, y, p) {
    const menu = window.CreatePopupMenu();
    menu.AppendMenuItem(MF_STRING, 1, 'Neue Playlist');
    menu.AppendMenuItem(p >= 0 ? MF_STRING : MF_GRAYED, 2, 'Umbenennen…');
    menu.AppendMenuItem(p >= 0 ? MF_STRING : MF_GRAYED, 3, 'Duplizieren');
    menu.AppendMenuItem(p >= 0 ? MF_STRING : MF_GRAYED, 4, 'Löschen');
    const id = menu.TrackPopupMenu(x, y);
    if (id === 1) {
        const np = plman.CreatePlaylist(plman.PlaylistCount, 'Neue Playlist');
        plman.ActivePlaylist = np;
    } else if (id === 2) {
        const old = plman.GetPlaylistName(p);
        const name = utils.InputBox(window.ID, 'Neuer Name der Playlist:', 'Playlist umbenennen', old, false);
        if (name && name !== old) plman.RenamePlaylist(p, name);
    } else if (id === 3) {
        plman.DuplicatePlaylist(p, plman.GetPlaylistName(p) + ' (Kopie)');
    } else if (id === 4) {
        plman.RemovePlaylistSwitch(p);
    }
}

function skinMenu(x, y) {
    const menu = window.CreatePopupMenu();
    const accentMenu = window.CreatePopupMenu();
    ACCENTS.forEach((a, k) => accentMenu.AppendMenuItem(MF_STRING, 10 + k, a[0]));
    const preset = ACCENTS.findIndex((a) => a[1] === settings.accent);
    if (preset >= 0) accentMenu.CheckMenuRadioItem(10, 10 + ACCENTS.length - 1, 10 + preset);
    accentMenu.AppendMenuSeparator();
    accentMenu.AppendMenuItem(preset < 0 ? MF_CHECKED : MF_STRING, 30, 'Eigene Farbe…');
    accentMenu.AppendTo(menu, MF_STRING, 'Akzentfarbe');

    const orderMenu = window.CreatePopupMenu();
    ORDER_NAMES.forEach((n, k) => orderMenu.AppendMenuItem(MF_STRING, 40 + k, n));
    orderMenu.CheckMenuRadioItem(40, 40 + ORDER_NAMES.length - 1, 40 + plman.PlaybackOrder);
    orderMenu.AppendTo(menu, MF_STRING, 'Wiedergabe-Reihenfolge');

    menu.AppendMenuSeparator();
    menu.AppendMenuItem(settings.sidebar ? MF_CHECKED : MF_STRING, 2, 'Playlist-Seitenleiste');
    menu.AppendMenuItem(settings.albumColumn ? MF_CHECKED : MF_STRING, 3, 'Album-Spalte');
    menu.AppendMenuItem(fb.CursorFollowPlayback ? MF_CHECKED : MF_STRING, 4, 'Cursor folgt der Wiedergabe');
    menu.AppendMenuSeparator();
    menu.AppendMenuItem(MF_STRING, 5, 'Einstellungen…');
    menu.AppendMenuItem(MF_STRING, 6, 'Konsole');

    const id = menu.TrackPopupMenu(x, y);
    if (id >= 10 && id < 10 + ACCENTS.length) setAccent(ACCENTS[id - 10][1]);
    else if (id === 30) setAccent(utils.ColourPicker(window.ID, settings.accent));
    else if (id >= 40 && id < 40 + ORDER_NAMES.length) plman.PlaybackOrder = id - 40;
    else if (id === 2) { settings.sidebar = !settings.sidebar; window.SetProperty('Seitenleiste anzeigen', settings.sidebar); layout(); window.Repaint(); }
    else if (id === 3) { settings.albumColumn = !settings.albumColumn; window.SetProperty('Album-Spalte anzeigen', settings.albumColumn); layout(); window.Repaint(); }
    else if (id === 4) fb.CursorFollowPlayback = !fb.CursorFollowPlayback;
    else if (id === 5) fb.ShowPreferences();
    else if (id === 6) fb.ShowConsole();
}

function setAccent(col) {
    settings.accent = col;
    C.accent = col;
    window.SetProperty('Akzentfarbe', col);
    window.Repaint();
}

// ---------- Tastatur ----------
window.DlgCode = 0x0004; // DLGC_WANTALLKEYS: Pfeiltasten kommen beim Panel an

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
        case VK_SPACE: fb.PlayOrPause(); return true;
        case VK_A:
            if (!ctrl) return false;
            plman.SetPlaylistSelection(p, Array.from({ length: list.count }, (_, k) => k), true);
            window.Repaint();
            return true;
        default: return false;
    }
    if (to < 0 || !list.count) return true;
    clickRow(to, shift ? MK_SHIFT : 0);
    if (!shift) {
        plman.ClearPlaylistSelection(p);
        plman.SetPlaylistSelectionSingle(p, to, true);
    }
    ensureVisible(to);
    window.Repaint();
    return true;
}

// ---------- Drag & Drop von Dateien ----------
function acceptDrop(action) {
    if (list.p < 0 || plman.IsPlaylistLocked(list.p)) { action.Effect = 0; return; }
    action.Effect = 1;
}
function on_drag_enter(action) { acceptDrop(action); }
function on_drag_over(action) { acceptDrop(action); }
function on_drag_drop(action) {
    acceptDrop(action);
    if (!action.Effect) return;
    action.Playlist = list.p;
    action.Base = list.count;
    action.ToSelect = true;
}

// ---------- foobar2000-Ereignisse ----------
function on_size(w, h) {
    W = w; H = h;
    if (window.DPI / 96 !== s) makeFonts();
    layout();
}

function on_playback_new_track() {
    loadCover();
    if (fb.CursorFollowPlayback) {
        const i = playingIndex();
        if (i >= 0) ensureVisible(i);
    }
    window.Repaint();
}
function on_playback_stop(reason) { if (reason !== 2) loadCover(); window.Repaint(); }
function on_playback_pause() { window.Repaint(); }
function on_playback_seek() { window.Repaint(); }
function on_playback_time() { if (!drag && R.bar) window.RepaintRect(R.bar.x, R.bar.y, R.bar.w, R.bar.h); }
function on_playback_order_changed() { window.Repaint(); }
function on_volume_change() { if (R.bar) window.RepaintRect(R.bar.x, R.bar.y, R.bar.w, R.bar.h); }

function on_playlist_switch() { refreshList(false); }
function on_playlists_changed() { clampOffsets(); if (plman.ActivePlaylist !== list.p) refreshList(false); else window.Repaint(); }
function on_playlist_items_added(p) { if (p === list.p) refreshList(true); else window.Repaint(); }
function on_playlist_items_removed(p) { if (p === list.p) refreshList(true); else window.Repaint(); }
function on_playlist_items_reordered(p) { if (p === list.p) refreshList(true); }
function on_playlist_items_selection_change() { window.Repaint(); }
function on_item_focus_change(p, from, to) { if (p === list.p) { ensureVisible(to); window.Repaint(); } }
function on_playlist_item_ensure_visible(p, i) { if (p === list.p) { ensureVisible(i); window.Repaint(); } }
function on_metadb_changed() { list.cache = []; window.Repaint(); }

// Seekbar flüssig bewegen (on_playback_time kommt nur einmal pro Sekunde)
window.SetInterval(() => {
    if (fb.IsPlaying && !fb.IsPaused && !drag && R.seek) window.RepaintRect(R.seek.x, R.seek.y, R.seek.w, R.seek.h);
}, 250);

refreshList(false);
loadCover();
