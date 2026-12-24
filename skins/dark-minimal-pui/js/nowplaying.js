'use strict';
// Jetzt-läuft-Ansicht: großes Cover auf einem unscharfen Hintergrund aus demselben Cover,
// Titel, Interpret, Album, Jahr und technische Angaben. Ersetzt die Titelliste, solange die
// Skin-Variable dm.view "np" ist. Zurück: "‹ Titelliste", Klick aufs Cover oder Esc.
window.DefineScript('Dark Minimal: Jetzt läuft', { author: 'Andrej Golenko', version: '0.1.0' });
include('common.js');

const VK_ESCAPE = 27, DT_WORDBREAK = 0x10;
const VIEW_VAR = 'dm.view';
const TF_BLOCK = DT_WORDBREAK | DT_NOPREFIX | DT_END_ELLIPSIS;

const tfTitle = fb.TitleFormat('%title%');
const tfArtist = fb.TitleFormat('[%artist%]');
const tfAlbum = fb.TitleFormat('[%album%][  ·  $left(%date%,4)]');
const tfTrack = fb.TitleFormat('[Titel %tracknumber%][ von %totaltracks%][  ·  CD %discnumber%]');
const tfTech = fb.TitleFormat('[%codec%][  ·  %bitrate% kbps][  ·  $div(%samplerate%,1000).$left($mod(%samplerate%,1000),1) kHz][  ·  %__bitspersample% Bit]');

const fBig = gdi.Font('Segoe UI Semibold', px(30), 0);
const fArtist = gdi.Font('Segoe UI', px(19), 0);
const fAlbum = gdi.Font('Segoe UI', px(15), 0);
const fNote = gdi.Font('Segoe UI Symbol', px(96), 0);

let W = 0, H = 0;
const R = {};
let hover = '';
let handle = null, coverSrc = null, cover = null, background = null, tint = C.accent;

// ---------- Layout ----------
function layout() {
    const pad = px(48);
    R.back = { x: px(20), y: px(18), w: px(120), h: px(32) };
    const wide = W >= H * 1.15;
    R.wide = wide;
    if (wide) {
        const cs = Math.max(0, Math.round(Math.min(H - px(120), W * 0.46, px(720))));
        R.cover = { x: pad, y: Math.round((H - cs) / 2) + px(12), w: cs, h: cs };
        const tx = R.cover.x + cs + px(44);
        R.text = { x: tx, y: R.cover.y, w: Math.max(0, W - tx - pad), h: cs };
    } else {
        const cs = Math.max(0, Math.round(Math.min(W - pad * 2, H * 0.56, px(720))));
        R.cover = { x: Math.round((W - cs) / 2), y: px(70), w: cs, h: cs };
        const ty = R.cover.y + cs + px(28);
        R.text = { x: pad, y: ty, w: Math.max(0, W - pad * 2), h: Math.max(0, H - ty - px(20)) };
    }
    build();
}

// ---------- Cover ----------
function load() {
    handle = fb.IsPlaying ? fb.GetNowPlaying() : null;
    if (!handle) { coverSrc = null; build(); window.Repaint(); return; }
    utils.GetAlbumArtAsync(window.ID, handle, 0);
}
function on_get_album_art_done(h, art_id, image) {
    if (!handle || !h || !h.Compare(handle)) return;
    coverSrc = null;
    if (image) {
        const side = Math.min(image.Width, image.Height);
        coverSrc = image.Clone(Math.floor((image.Width - side) / 2), Math.floor((image.Height - side) / 2), side, side);
    }
    build();
    window.Repaint();
}

// Hintergrund und skaliertes Cover einmal vorrendern, damit on_paint billig bleibt
function build() {
    cover = background = null;
    tint = C.accent;
    if (!W || !H) return;
    if (coverSrc && R.cover.w > 0) cover = coverSrc.Resize(R.cover.w, R.cover.h);
    if (coverSrc) tint = tintFrom(coverSrc);
    background = gdi.CreateImage(W, H);
    const g = background.GetGraphics();
    g.FillSolidRect(0, 0, W, H, C.bg);
    if (coverSrc) {
        const small = coverSrc.Resize(48, 48);
        small.StackBlur(12);
        // Ausschnitt im Seitenverhältnis des Panels; den Rand lassen (Unschärfe zieht dort Leere herein)
        const ar = W / H, inner = 36;
        const sw = ar >= 1 ? inner : Math.round(inner * ar), sh = ar >= 1 ? Math.round(inner / ar) : inner;
        g.DrawImage(small, 0, 0, W, H, Math.round((48 - sw) / 2), Math.round((48 - sh) / 2), sw, sh);
        g.FillSolidRect(0, 0, W, H, RGBA(12, 12, 14, 175));
    } else {
        g.FillGradRect(0, 0, W, H, 90, withAlpha(C.accent, 30), withAlpha(C.accent, 0));
    }
    background.ReleaseGraphics(g);
}
function withAlpha(c, a) { return RGBA(chan(c, 16), chan(c, 8), chan(c, 0), a); }

// Kräftigste Farbe des Covers, aufgehellt für dunklen Grund
function tintFrom(img) {
    let best = C.accent, bestScore = -1, scheme = [];
    try { scheme = JSON.parse(img.GetColourSchemeJSON(8)); } catch (e) { return best; }
    for (const entry of scheme) {
        const col = entry.col !== undefined ? entry.col : entry.colour;
        if (col === undefined) continue;
        const r = chan(col, 16) / 255, gg = chan(col, 8) / 255, b = chan(col, 0) / 255;
        const max = Math.max(r, gg, b), min = Math.min(r, gg, b), sat = max === 0 ? 0 : (max - min) / max;
        const score = sat * 0.75 + max * 0.25 + Math.sqrt(entry.freq || 0) * 0.3;
        if (max > 0.25 && sat > 0.2 && score > bestScore) { bestScore = score; best = col; }
    }
    const lum = 0.299 * chan(best, 16) + 0.587 * chan(best, 8) + 0.114 * chan(best, 0);
    if (lum < 150) best = mix(best, RGB(255, 255, 255), (150 - lum) / 255);
    return RGB(chan(best, 16), chan(best, 8), chan(best, 0));
}

// ---------- Zeichnen ----------
function on_paint(gr) {
    if (!W || !H) return;
    hq(gr);
    if (background) gr.DrawImage(background, 0, 0, W, H, 0, 0, W, H);
    else gr.FillSolidRect(0, 0, W, H, C.bg);

    // Zurück-Knopf
    const b = R.back, hotBack = hover === 'back';
    roundRect(gr, b.x, b.y, b.w, b.h, b.h / 2, hotBack ? RGBA(255, 255, 255, 28) : RGBA(255, 255, 255, 12));
    const ax = b.x + px(18), ay = b.y + b.h / 2, u = px(1), lw = Math.max(1.5, 1.8 * u);
    const bc = hotBack ? C.text : C.dim;
    // Pfeil ‹ in einer 10 × 14-Box ab (ax − 4, ay − 7)
    ssIcon(gr, 'back:' + bc, ax - 4 * u, ay - 7 * u, 10 * u, 14 * u, (g, bb) => {
        const k = bb.w / (10 * u), q = (v) => v * u * k;
        g.DrawLine(q(7), q(2), q(2), q(7), lw * k, bc);
        g.DrawLine(q(2), q(7), q(7), q(12), lw * k, bc);
    });
    gr.GdiDrawText('Titelliste', F.small, hotBack ? C.text : C.dim, b.x + px(30), b.y, b.w - px(36), b.h, TXT);

    // Cover mit weichem Schatten
    const c = R.cover;
    if (c.w > 0) {
        for (let k = 1; k <= 4; k++) {
            const o = px(k * 4);
            roundRect(gr, c.x - o + px(4), c.y - o + px(10), c.w + o * 2 - px(8), c.h + o * 2 - px(8), o, RGBA(0, 0, 0, 22));
        }
        if (cover) gr.DrawImage(cover, c.x, c.y, c.w, c.h, 0, 0, cover.Width, cover.Height);
        else {
            roundRect(gr, c.x, c.y, c.w, c.h, px(10), C.select);
            gr.GdiDrawText('\u266A', fNote, C.faint, c.x, c.y, c.w, c.h, TXT | DT_CENTER);
        }
        if (hover === 'cover') gr.DrawRect(c.x, c.y, c.w - 1, c.h - 1, 1, RGBA(255, 255, 255, 60));
    }

    // Text
    const t = R.text;
    if (t.w < px(40) || t.h < px(40)) return;
    const align = R.wide ? 0 : DT_CENTER;
    if (!handle) {
        gr.GdiDrawText('Keine Wiedergabe', fBig, C.faint, t.x, t.y, t.w, R.wide ? t.h : px(44), TXT | align);
        return;
    }
    const lines = [
        [tfTitle.Eval(), fBig, C.text, px(84)],
        [tfArtist.Eval(), fArtist, tint, px(30)],
        [tfAlbum.Eval(), fAlbum, C.dim, px(24)],
        ['', null, 0, px(14)],
        [tfTrack.Eval(), F.small, C.faint, px(20)],
        [tfTech.Eval(), F.small, C.faint, px(20)],
    ];
    // Titel: eine Zeile, wenn er passt, sonst zwei (umbrochen, Rest mit …)
    lines[0][3] = gr.CalcTextWidth(lines[0][0], fBig) > t.w ? px(84) : px(44);
    const total = lines.reduce((s, l) => s + (l[0] || !l[1] ? l[3] : 0), 0);
    let y = R.wide ? t.y + Math.max(0, Math.round((t.h - total) / 2)) : t.y;
    for (const [text, font, col, h] of lines) {
        if (!font) { y += h; continue; }
        if (!text) continue;
        if (y + h > t.y + t.h + px(4)) break;
        gr.GdiDrawText(text, font, col, t.x, y, t.w, h, (font === fBig ? TF_BLOCK : TXT) | align);
        y += h;
    }
    // Fortschritt als dünne Linie in der Cover-Farbe
    if (fb.PlaybackLength > 0 && y + px(24) <= t.y + t.h + px(4)) {
        const bw = R.wide ? Math.min(t.w, px(360)) : Math.min(t.w, px(360)), bx = R.wide ? t.x : t.x + Math.round((t.w - bw) / 2);
        const by = y + px(16), p = clamp(fb.PlaybackTime / fb.PlaybackLength, 0, 1);
        R.progress = { x: bx, y: by, w: bw };
        roundRect(gr, bx, by, bw, px(3), px(1.5), RGBA(255, 255, 255, 30));
        roundRect(gr, bx, by, Math.round(bw * p), px(3), px(1.5), tint);
    } else R.progress = null;
}

// ---------- Maus / Tastatur ----------
function hitTest(x, y) {
    if (inside(x, y, R.back)) return 'back';
    if (inside(x, y, R.cover)) return 'cover';
    return '';
}
function back() { if (hasPui) panelsui.SetVariable(VIEW_VAR, ''); }
function on_mouse_move(x, y) {
    const id = hitTest(x, y);
    if (id !== hover) { hover = id; window.SetCursor(id ? IDC_HAND : IDC_ARROW); window.Repaint(); }
}
function on_mouse_leave() { if (hover) { hover = ''; window.Repaint(); } }
function on_mouse_lbtn_up(x, y) { if (hitTest(x, y)) back(); }
window.DlgCode = 0x0004;
function on_key_down(vk) { if (vk === VK_ESCAPE) { back(); return true; } return false; }

function on_mouse_rbtn_up(x, y) {
    if (utils.IsKeyPressed(VK_SHIFT)) return false;
    const menu = window.CreatePopupMenu();
    const cm = fb.CreateContextMenuManager();
    menu.AppendMenuItem(MF_STRING, 1, 'Zurück zur Titelliste');
    if (handle) {
        menu.AppendMenuItem(MF_STRING, 2, 'In der Titelliste zeigen');
        const sub = window.CreatePopupMenu();
        cm.InitNowPlaying();
        cm.BuildMenu(sub, 100);
        sub.AppendTo(menu, MF_STRING, 'Aktueller Titel');
    }
    menu.AppendMenuSeparator();
    appendAccentMenu(menu, 10);
    const id = menu.TrackPopupMenu(x, y);
    if (handleAccentMenu(id, 10)) { build(); window.Repaint(); return true; }
    if (id === 1) back();
    else if (id === 2) { back(); window.NotifyOthers('dm.show_playing', 1); }
    else if (id >= 100) cm.ExecuteByID(id - 100);
    return true;
}

// ---------- Ereignisse ----------
function on_size(w, h) { W = w; H = h; if (W && H) layout(); }
function on_playback_new_track() { load(); }
function on_playback_stop(reason) { if (reason !== 2) load(); }
function on_playback_pause() { window.Repaint(); }
function on_playback_dynamic_info_track() { window.Repaint(); }
function on_metadb_changed() { window.Repaint(); }
function onSkinVariable(name) { if (name === ACCENT_VAR && !coverSrc) { build(); window.Repaint(); } }

window.SetInterval(() => {
    if (fb.IsPlaying && !fb.IsPaused && R.progress) window.RepaintRect(R.progress.x, R.progress.y - px(2), R.progress.w, px(8));
}, 1000);

load();
