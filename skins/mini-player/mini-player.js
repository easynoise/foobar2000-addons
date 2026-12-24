'use strict';
// Mini-Player: kompaktes Wiedergabe-Fenster in einem einzigen JS Panel.
// Cover, Titel, Steuerung, Fortschritt; Hintergrund und Akzentfarbe aus dem Cover.
// Breites Fenster = Querformat, schmales/hohes Fenster = Hochformat.
// Benötigt: foobar2000 v2 + JS Panel (foo_js_panel).

window.DefineScript('Mini-Player', { author: 'Andrej Golenko', version: '0.1.0' });

// ---------- Konstanten ----------
const DT_CENTER = 0x1, DT_RIGHT = 0x2, DT_VCENTER = 0x4, DT_SINGLELINE = 0x20, DT_NOPREFIX = 0x800, DT_END_ELLIPSIS = 0x8000;
const TXT = DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX | DT_END_ELLIPSIS;
const VK_SHIFT = 16, VK_SPACE = 32, VK_LEFT = 37, VK_RIGHT = 39, VK_UP = 38, VK_DOWN = 40;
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
function withAlpha(c, a) { return RGBA(chan(c, 16), chan(c, 8), chan(c, 0), a); }

const ACCENTS = [
    ['Türkis', RGB(45, 212, 191)],
    ['Orange', RGB(255, 140, 66)],
    ['Pink', RGB(255, 92, 141)],
    ['Blau', RGB(77, 148, 255)],
    ['Lime', RGB(163, 230, 53)],
    ['Violett', RGB(167, 139, 250)],
];

const C = {
    bg: RGB(16, 17, 20),
    text: RGB(245, 245, 247),
    dim: RGB(178, 181, 189),
    faint: RGB(120, 124, 133),
    track: RGBA(255, 255, 255, 46),
};

const settings = {
    accent: window.GetProperty('Akzentfarbe', ACCENTS[0][1]),
    accentFromCover: window.GetProperty('Akzent aus Cover', true),
    blur: window.GetProperty('Unscharfer Hintergrund', true),
    mode: window.GetProperty('Layout (0 auto, 1 quer, 2 hoch)', 0),
};
let accent = settings.accent;

// ---------- Schriften ----------
let s = 1;
const F = {};
function makeFonts() {
    s = window.DPI / 96;
    const px = (n) => Math.round(n * s);
    F.title = gdi.Font('Segoe UI Semibold', px(15), 0);
    F.artist = gdi.Font('Segoe UI', px(12), 0);
    F.album = gdi.Font('Segoe UI', px(11), 0);
    F.time = gdi.Font('Segoe UI', px(10), 0);
    F.osd = gdi.Font('Segoe UI Semibold', px(12), 0);
    F.note = gdi.Font('Segoe UI Symbol', px(36), 0);
}
makeFonts();

// In Panels UI (Mini-Modus von "Dark Minimal (Panels UI)"): Der Textbereich zieht das Fenster,
// auch wenn ein Skin die Titelleiste ausblendet; ↗ und das Menü führen zur vollen Ansicht zurück.
const hasPui = typeof panelsui !== 'undefined' && panelsui.IsAvailable;
const uiHacks = hasPui ? new ActiveXObject('UIHacks') : null;

const tfTitle = fb.TitleFormat('%title%');
const tfArtist = fb.TitleFormat('[%artist%]');
const tfAlbum = fb.TitleFormat('[%album%][ (%date%)]');

// ---------- Zustand ----------
let W = 0, H = 0, vertical = false;
const R = {};
let buttons = [];
let fullBtn = null;
let hover = '', pressed = '';
let seeking = false, seekValue = 0;
let coverHandle = null, coverSrc = null, cover = null, background = null;
let osd = { text: '', value: -1, until: 0 }, osdTimer = 0;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const inside = (x, y, r) => r && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
// Längen runden wie %length%, laufende Zeit abrunden
function fmtTime(sec, round) {
    sec = Math.max(0, round ? Math.round(sec) : Math.floor(sec));
    const m = Math.floor(sec / 60), ss = sec % 60;
    return m + ':' + (ss < 10 ? '0' : '') + ss;
}
function volToPos(db) { return clamp((Math.pow(10, db / 50) - 0.01) / 0.99, 0, 1); }
function posToVol(p) { return clamp(50 * Math.log10(0.99 * p + 0.01), -100, 0); }
function roundRect(gr, x, y, w, h, r, col) {
    if (w <= 0 || h <= 0) return;
    r = Math.min(r, w / 2, h / 2);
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
    vertical = settings.mode === 2 || (settings.mode === 0 && W < H * 1.3);
    const pad = px(14), ctrlH = px(44), bs = px(30), ps = px(40), gap = px(46);

    if (!vertical) {
        // Querformat: Cover links, rechts ein Block aus Text, Steuerung und Fortschritt,
        // der bei viel Platz vertikal zentriert wird
        const cs = Math.max(0, H - pad * 2);
        R.cover = { x: pad, y: pad, w: cs, h: cs };
        const x = R.cover.x + cs + px(16), w = Math.max(0, W - x - pad);
        const avail = H - pad * 2, rest = px(6) + ctrlH + px(2) + px(10);
        const textH = Math.max(0, Math.min(px(62), avail - rest));
        const y0 = pad + Math.max(0, Math.round((avail - textH - rest) / 2));
        R.text = { x, y: y0, w, h: textH };
        R.ctrl = { x, y: y0 + textH + px(6), w, h: ctrlH };
        R.seek = { x, y: R.ctrl.y + ctrlH + px(2), w, h: px(10) };
    } else {
        // Hochformat: Cover oben, darunter Text, Fortschritt, Steuerung
        const textH = px(64), bottom = textH + px(22) + ctrlH + pad;
        const cs = Math.max(0, Math.min(W - pad * 2, H - bottom - pad));
        R.cover = { x: Math.round((W - cs) / 2), y: pad, w: cs, h: cs };
        const top = R.cover.y + cs + px(10);
        R.text = { x: pad, y: top, w: W - pad * 2, h: textH };
        R.seek = { x: pad + px(6), y: top + textH, w: W - pad * 2 - px(12), h: px(10) };
        R.ctrl = { x: pad, y: R.seek.y + px(22), w: W - pad * 2, h: ctrlH };
    }

    const cx = vertical ? Math.round(W / 2) : R.ctrl.x + Math.min(gap + ps / 2, Math.round(R.ctrl.w / 2));
    const cy = R.ctrl.y + Math.round(R.ctrl.h / 2);
    buttons = [
        { id: 'prev', x: cx - gap - bs / 2, y: cy - bs / 2, w: bs, h: bs, draw: drawPrev, run: () => fb.Prev() },
        { id: 'play', x: cx - ps / 2, y: cy - ps / 2, w: ps, h: ps, draw: drawPlay, run: () => fb.PlayOrPause() },
        { id: 'next', x: cx + gap - bs / 2, y: cy - bs / 2, w: bs, h: bs, draw: drawNext, run: () => fb.Next() },
    ];
    buttons.forEach((b) => { b.x = Math.round(b.x); b.y = Math.round(b.y); });
    // Zeiten rechts neben der Steuerung (Querformat) bzw. unter der Seekbar (Hochformat)
    R.times = vertical
        ? { x: R.seek.x, y: R.seek.y + R.seek.h, w: R.seek.w, h: px(14) }
        : { x: cx + gap + bs, y: R.ctrl.y, w: Math.max(0, R.ctrl.x + R.ctrl.w - cx - gap - bs), h: R.ctrl.h };
    // In Panels UI: Button oben rechts zurück zur vollen Ansicht; der Textbereich zieht das Fenster
    fullBtn = hasPui ? { id: 'full', x: W - px(30), y: px(6), w: px(24), h: px(24) } : null;
    if (uiHacks) uiHacks.SetPseudoCaption(R.text.x, R.text.y, Math.max(0, Math.min(R.text.w, W - px(34) - R.text.x)), R.text.h);
    buildCover();
}

// ---------- Cover, Hintergrund, Akzent ----------
function loadCover() {
    const np = fb.IsPlaying ? fb.GetNowPlaying() : null;
    coverHandle = np;
    if (!np) { coverSrc = null; buildCover(); window.Repaint(); return; }
    utils.GetAlbumArtAsync(window.ID, np, 0);
}

function on_get_album_art_done(handle, art_id, image) {
    if (!coverHandle || !handle || !handle.Compare(coverHandle)) return;
    coverSrc = null;
    if (image) {
        const side = Math.min(image.Width, image.Height);
        coverSrc = image.Clone(Math.floor((image.Width - side) / 2), Math.floor((image.Height - side) / 2), side, side);
    }
    buildCover();
    window.Repaint();
}

function buildCover() {
    cover = null;
    background = null;
    accent = settings.accent;
    if (!W || !H) return;
    if (coverSrc && R.cover && R.cover.w > 0) cover = coverSrc.Resize(R.cover.w, R.cover.h);
    if (coverSrc && settings.accentFromCover) accent = accentFrom(coverSrc);

    // Hintergrund einmal vorrendern, damit on_paint billig bleibt
    background = gdi.CreateImage(W, H);
    const g = background.GetGraphics();
    g.FillSolidRect(0, 0, W, H, C.bg);
    if (coverSrc && settings.blur) {
        const small = coverSrc.Resize(48, 48);
        small.StackBlur(12);
        // Ausschnitt mit dem Seitenverhältnis des Fensters, damit nichts verzerrt.
        // Der Rand (6 px) bleibt weg: dort zieht die Unschärfe leere Pixel herein.
        const ar = W / H, inner = 36;
        const sw = ar >= 1 ? inner : Math.round(inner * ar), sh = ar >= 1 ? Math.round(inner / ar) : inner;
        g.DrawImage(small, 0, 0, W, H, Math.round((48 - sw) / 2), Math.round((48 - sh) / 2), sw, sh);
        g.FillSolidRect(0, 0, W, H, RGBA(10, 10, 12, 165));
    } else {
        // Ohne Cover: weicher Verlauf von der Akzentfarbe nach unten
        g.FillGradRect(0, 0, W, H, 90, withAlpha(accent, 34), withAlpha(accent, 0));
    }
    background.ReleaseGraphics(g);
}

function accentFrom(img) {
    let best = settings.accent, bestScore = -1;
    let scheme = [];
    try { scheme = JSON.parse(img.GetColourSchemeJSON(8)); } catch (e) { return best; }
    for (const entry of scheme) {
        const col = entry.col !== undefined ? entry.col : entry.colour;
        if (col === undefined) continue;
        const r = chan(col, 16) / 255, g = chan(col, 8) / 255, b = chan(col, 0) / 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        const sat = max === 0 ? 0 : (max - min) / max;
        const score = sat * 0.75 + max * 0.25 + Math.sqrt(entry.freq || 0) * 0.3;
        if (max > 0.25 && sat > 0.2 && score > bestScore) { bestScore = score; best = col; }
    }
    // Dunkle Farben aufhellen, damit sie auf dem dunklen Grund lesbar sind
    const lum = 0.299 * chan(best, 16) + 0.587 * chan(best, 8) + 0.114 * chan(best, 0);
    if (lum < 140) best = mix(best, RGB(255, 255, 255), (140 - lum) / 255);
    return RGB(chan(best, 16), chan(best, 8), chan(best, 0));
}

// ---------- Icons ----------
function drawPlay(gr, b) {
    const playing = fb.IsPlaying && !fb.IsPaused;
    gr.FillEllipse(b.x, b.y, b.w, b.h, hover === 'play' ? accent : C.text);
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, u = b.w / 40, ink = RGB(16, 17, 20);
    if (playing) {
        gr.FillSolidRect(Math.round(cx - 7 * u), Math.round(cy - 8 * u), Math.round(4 * u), Math.round(16 * u), ink);
        gr.FillSolidRect(Math.round(cx + 3 * u), Math.round(cy - 8 * u), Math.round(4 * u), Math.round(16 * u), ink);
    } else {
        gr.FillPolygon(ink, 0, [cx - 5 * u, cy - 9 * u, cx + 9 * u, cy, cx - 5 * u, cy + 9 * u]);
    }
}
function drawPrev(gr, b) {
    const col = hover === b.id ? C.text : C.dim, cx = b.x + b.w / 2, cy = b.y + b.h / 2, u = b.w / 30;
    gr.FillSolidRect(Math.round(cx - 8 * u), Math.round(cy - 7 * u), Math.max(2, Math.round(2.5 * u)), Math.round(14 * u), col);
    gr.FillPolygon(col, 0, [cx + 7 * u, cy - 7 * u, cx + 7 * u, cy + 7 * u, cx - 5 * u, cy]);
}
function drawNext(gr, b) {
    const col = hover === b.id ? C.text : C.dim, cx = b.x + b.w / 2, cy = b.y + b.h / 2, u = b.w / 30;
    gr.FillSolidRect(Math.round(cx + 5.5 * u), Math.round(cy - 7 * u), Math.max(2, Math.round(2.5 * u)), Math.round(14 * u), col);
    gr.FillPolygon(col, 0, [cx - 7 * u, cy - 7 * u, cx - 7 * u, cy + 7 * u, cx + 5 * u, cy]);
}

// ---------- Zeichnen ----------
function on_paint(gr) {
    if (!W || !H) return;
    const px = (n) => Math.round(n * s);
    if (background) gr.DrawImage(background, 0, 0, W, H, 0, 0, W, H);
    else gr.FillSolidRect(0, 0, W, H, C.bg);

    // Cover
    const c = R.cover;
    if (c.w > px(8)) {
        if (cover) {
            gr.FillRoundRect(c.x - 1, c.y - 1, c.w + 2, c.h + 2, px(4), px(4), RGBA(0, 0, 0, 90));
            gr.DrawImage(cover, c.x, c.y, c.w, c.h, 0, 0, cover.Width, cover.Height);
        } else {
            roundRect(gr, c.x, c.y, c.w, c.h, px(8), RGBA(255, 255, 255, 18));
            gr.GdiDrawText('\u266A', F.note, C.faint, c.x, c.y, c.w, c.h, TXT | DT_CENTER);
        }
    }

    // Text
    const t = R.text, align = vertical ? DT_CENTER : 0;
    if (t.w > px(20) && t.h > px(16)) {
        if (fb.IsPlaying) {
            const lines = [[tfTitle.Eval(), F.title, C.text, px(22)], [tfArtist.Eval(), F.artist, C.dim, px(18)]];
            if (t.h >= px(62)) lines.push([tfAlbum.Eval(), F.album, C.faint, px(17)]);
            const total = lines.reduce((a, l) => a + l[3], 0);
            let y = vertical ? t.y + Math.round((t.h - total) / 2) : t.y + Math.max(0, Math.round((t.h - total) / 2));
            for (const [text, font, col, lh] of lines) {
                if (y + lh > t.y + t.h + px(2)) break;
                gr.GdiDrawText(text, font, col, t.x, y, t.w, lh, TXT | align);
                y += lh;
            }
        } else {
            gr.GdiDrawText('Keine Wiedergabe', F.title, C.dim, t.x, t.y, t.w, t.h, TXT | align);
        }
    }

    // Steuerung
    if (R.ctrl.w >= px(120)) buttons.forEach((b) => {
        // kantenglatt über ssIcon; Schlüssel: Knopf, Hover, Wiedergabezustand, Akzentfarbe
        const key = b.id + ':' + (hover === b.id) + ':' + (fb.IsPlaying && !fb.IsPaused) + ':' + accent;
        ssIcon(gr, key, b.x, b.y, b.w, b.h, (g, bb) => b.draw(g, Object.assign({}, b, bb)));
    });

    // Fortschritt
    const sk = R.seek, len = fb.PlaybackLength, active = fb.IsPlaying && len > 0;
    const hot = active && (hover === 'seek' || seeking);
    const pos = seeking ? seekValue : active ? clamp(fb.PlaybackTime / len, 0, 1) : 0;
    const th = hot ? px(5) : px(3), ty = sk.y + Math.round((sk.h - th) / 2);
    roundRect(gr, sk.x, ty, sk.w, th, th / 2, C.track);
    roundRect(gr, sk.x, ty, Math.round(sk.w * pos), th, th / 2, accent);
    if (hot) {
        const k = px(11);
        ssCircle(gr, sk.x + Math.round(sk.w * pos) - k / 2, sk.y + (sk.h - k) / 2, k, C.text);
    }

    // Zeiten
    if (active && R.times.w > px(60)) {
        const cur = seeking ? seekValue * len : fb.PlaybackTime;
        const tm = R.times;
        if (vertical) {
            gr.GdiDrawText(fmtTime(cur), F.time, C.faint, tm.x, tm.y, tm.w / 2, tm.h, TXT);
            gr.GdiDrawText('-' + fmtTime(len - cur), F.time, C.faint, tm.x + tm.w / 2, tm.y, tm.w / 2, tm.h, TXT | DT_RIGHT);
        } else {
            gr.GdiDrawText(fmtTime(cur) + ' / ' + fmtTime(len, true), F.time, C.faint, tm.x, tm.y, tm.w, tm.h, TXT | DT_RIGHT);
        }
    }

    // Zurück zur vollen Ansicht (nur Panels UI): Rahmen mit Pfeil nach oben rechts
    if (fullBtn) {
        const b = fullBtn, hot = hover === 'full', col = hot ? C.text : C.faint;
        if (hot) roundRect(gr, b.x, b.y, b.w, b.h, px(5), RGBA(255, 255, 255, 30));
        const lw = Math.max(1, px(1.4));
        // Pfeil ↗ in der Knopf-Box: Linie (6,18)→(18,6), Spitze nach links und unten
        ssIcon(gr, 'full:' + col, b.x, b.y, b.w, b.h, (g, bb) => {
            const k = bb.w / b.w, q = (v) => px(v) * k;
            g.DrawLine(q(6), q(18), q(18), q(6), lw * k, col);
            g.DrawLine(q(11), q(6), q(18), q(6), lw * k, col);
            g.DrawLine(q(18), q(6), q(18), q(13), lw * k, col);
        });
    }

    // Einblendung (Lautstärke usw.)
    if (osd.text && Date.now() < osd.until) {
        const ow = Math.min(W - px(24), px(170)), oh = px(osd.value >= 0 ? 46 : 30);
        const ox = Math.round((W - ow) / 2), oy = Math.round((H - oh) / 2);
        roundRect(gr, ox, oy, ow, oh, px(10), RGBA(12, 12, 14, 225));
        gr.GdiDrawText(osd.text, F.osd, C.text, ox, oy + px(4), ow, px(22), TXT | DT_CENTER);
        if (osd.value >= 0) {
            roundRect(gr, ox + px(16), oy + oh - px(14), ow - px(32), px(4), px(2), C.track);
            roundRect(gr, ox + px(16), oy + oh - px(14), Math.round((ow - px(32)) * osd.value), px(4), px(2), accent);
        }
    }
}

function showOsd(text, value) {
    osd = { text, value, until: Date.now() + 1200 };
    if (osdTimer) window.ClearTimeout(osdTimer);
    osdTimer = window.SetTimeout(() => { osdTimer = 0; window.Repaint(); }, 1250);
    window.Repaint();
}

// ---------- Maus ----------
function hitTest(x, y) {
    if (inside(x, y, fullBtn)) return 'full';
    if (R.ctrl.w >= 120 * s) for (const b of buttons) if (inside(x, y, b)) return b.id;
    const sk = R.seek;
    if (inside(x, y, { x: sk.x - 4 * s, y: sk.y - 6 * s, w: sk.w + 8 * s, h: sk.h + 12 * s })) return 'seek';
    if (inside(x, y, R.cover)) return 'cover';
    return '';
}

function on_mouse_move(x, y) {
    if (seeking) { seekValue = clamp((x - R.seek.x) / R.seek.w, 0, 1); window.Repaint(); return; }
    const id = hitTest(x, y);
    if (id !== hover) {
        hover = id;
        window.SetCursor(id ? IDC_HAND : IDC_ARROW);
        window.Repaint();
    }
}

function on_mouse_leave() {
    if (!seeking && hover) { hover = ''; window.Repaint(); }
}

function on_mouse_lbtn_down(x, y) {
    const id = hitTest(x, y);
    pressed = id;
    if (id === 'seek' && fb.IsPlaying && fb.PlaybackLength > 0) {
        seeking = true;
        seekValue = clamp((x - R.seek.x) / R.seek.w, 0, 1);
        window.Repaint();
    }
}

function on_mouse_lbtn_up(x, y) {
    if (seeking) {
        fb.PlaybackTime = seekValue * fb.PlaybackLength;
        seeking = false;
    } else {
        const id = hitTest(x, y);
        if (id && id === pressed) {
            const b = buttons.find((bb) => bb.id === id);
            if (b) b.run();
            else if (id === 'full') panelsui.RunAction('MINIMODE:TOGGLE');
            else if (id === 'cover') fb.PlayOrPause();
        }
    }
    pressed = '';
    on_mouse_move(x, y);
    window.Repaint();
}

function on_mouse_lbtn_dblclk(x, y) { on_mouse_lbtn_down(x, y); }

function on_mouse_wheel(step) {
    fb.Volume = posToVol(clamp(volToPos(fb.Volume) + step * 0.05, 0, 1));
}

// ---------- Tastatur ----------
window.DlgCode = 0x0004;
function on_key_down(vk) {
    switch (vk) {
        case VK_SPACE: fb.PlayOrPause(); return true;
        case VK_LEFT: if (fb.IsPlaying) fb.PlaybackTime = Math.max(0, fb.PlaybackTime - 5); return true;
        case VK_RIGHT: if (fb.IsPlaying) fb.PlaybackTime = Math.min(fb.PlaybackLength, fb.PlaybackTime + 5); return true;
        case VK_UP: on_mouse_wheel(1); return true;
        case VK_DOWN: on_mouse_wheel(-1); return true;
        default: return false;
    }
}

// ---------- Kontextmenü ----------
function on_mouse_rbtn_up(x, y) {
    if (utils.IsKeyPressed(VK_SHIFT)) return false; // Shift+Rechtsklick: Menü von JS Panel
    const menu = window.CreatePopupMenu();

    const trackMenu = window.CreatePopupMenu();
    const cm = fb.CreateContextMenuManager();
    if (fb.IsPlaying) {
        cm.InitNowPlaying();
        cm.BuildMenu(trackMenu, 1000);
        trackMenu.AppendTo(menu, MF_STRING, 'Aktueller Titel');
    } else {
        menu.AppendMenuItem(MF_GRAYED, 999, 'Aktueller Titel');
    }
    menu.AppendMenuSeparator();

    const accentMenu = window.CreatePopupMenu();
    accentMenu.AppendMenuItem(settings.accentFromCover ? MF_CHECKED : MF_STRING, 10, 'Aus dem Cover');
    accentMenu.AppendMenuSeparator();
    ACCENTS.forEach((a, k) => accentMenu.AppendMenuItem(MF_STRING, 20 + k, a[0]));
    const preset = ACCENTS.findIndex((a) => a[1] === settings.accent);
    if (!settings.accentFromCover && preset >= 0) accentMenu.CheckMenuRadioItem(20, 20 + ACCENTS.length - 1, 20 + preset);
    accentMenu.AppendMenuItem(!settings.accentFromCover && preset < 0 ? MF_CHECKED : MF_STRING, 40, 'Eigene Farbe…');
    accentMenu.AppendTo(menu, MF_STRING, 'Akzentfarbe');

    const layoutMenu = window.CreatePopupMenu();
    ['Automatisch', 'Querformat', 'Hochformat'].forEach((n, k) => layoutMenu.AppendMenuItem(MF_STRING, 50 + k, n));
    layoutMenu.CheckMenuRadioItem(50, 52, 50 + settings.mode);
    layoutMenu.AppendTo(menu, MF_STRING, 'Layout');

    menu.AppendMenuItem(settings.blur ? MF_CHECKED : MF_STRING, 2, 'Unscharfer Cover-Hintergrund');
    menu.AppendMenuItem(fb.AlwaysOnTop ? MF_CHECKED : MF_STRING, 3, 'Immer im Vordergrund');
    menu.AppendMenuSeparator();
    menu.AppendMenuItem(MF_STRING, 4, 'Einstellungen…');
    if (hasPui) {
        menu.AppendMenuItem(MF_STRING, 5, 'Volle Ansicht');
        menu.AppendMenuItem(MF_STRING, 6, 'Beenden');
    }

    const id = menu.TrackPopupMenu(x, y);
    if (id >= 1000) cm.ExecuteByID(id - 1000);
    else if (id === 10) { settings.accentFromCover = !settings.accentFromCover; save(); }
    else if (id >= 20 && id < 20 + ACCENTS.length) { settings.accent = ACCENTS[id - 20][1]; settings.accentFromCover = false; save(); }
    else if (id === 40) { settings.accent = utils.ColourPicker(window.ID, settings.accent); settings.accentFromCover = false; save(); }
    else if (id >= 50 && id <= 52) { settings.mode = id - 50; save(); }
    else if (id === 2) { settings.blur = !settings.blur; save(); }
    else if (id === 3) fb.AlwaysOnTop = !fb.AlwaysOnTop;
    else if (id === 4) fb.ShowPreferences();
    else if (id === 5 && hasPui) panelsui.RunAction('MINIMODE:TOGGLE');
    else if (id === 6 && hasPui) fb.Exit();
    return true;
}

function save() {
    window.SetProperty('Akzentfarbe', settings.accent);
    window.SetProperty('Akzent aus Cover', settings.accentFromCover);
    window.SetProperty('Unscharfer Hintergrund', settings.blur);
    window.SetProperty('Layout (0 auto, 1 quer, 2 hoch)', settings.mode);
    layout();
    window.Repaint();
}

// ---------- foobar2000-Ereignisse ----------
function on_size(w, h) {
    W = w; H = h;
    if (window.DPI / 96 !== s) makeFonts();
    if (W > 0 && H > 0) layout();
}

function on_playback_new_track() { loadCover(); window.Repaint(); }
function on_playback_stop(reason) { if (reason !== 2) loadCover(); window.Repaint(); }
function on_playback_pause() { window.Repaint(); }
function on_playback_seek() { window.Repaint(); }
function on_playback_time() { window.Repaint(); }
function on_volume_change(db) {
    const p = volToPos(db);
    showOsd(db <= -100 ? 'Stumm' : 'Lautstärke ' + Math.round(p * 100) + ' %', p);
}
function on_always_on_top_changed(state) { showOsd(state ? 'Immer im Vordergrund' : 'Normales Fenster', -1); }

window.SetInterval(() => {
    if (fb.IsPlaying && !fb.IsPaused && !seeking && R.seek) window.RepaintRect(R.seek.x, R.seek.y - 4, R.seek.w, R.seek.h + 8);
}, 250);

loadCover();
