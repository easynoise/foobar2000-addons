'use strict';
// Steuerleiste: Cover, laufender Titel, Zufall / Zurück / Play / Weiter / Wiederholen,
// Seekbar, Lautstärke und Mini-Modus. Klick aufs Cover: Jetzt-läuft-Ansicht ein/aus,
// Klick auf den Titel: in der Titelliste zum laufenden Titel springen.
window.DefineScript('Dark Minimal: Steuerung', { author: 'Andrej Golenko', version: '0.1.0' });
include('common.js');

const VIEW_VAR = 'dm.view';
const npView = () => hasPui && panelsui.GetVariable(VIEW_VAR, '') === 'np';
function toggleView() { if (hasPui) panelsui.SetVariable(VIEW_VAR, npView() ? '' : 'np'); }
function showPlaying() { if (npView()) panelsui.SetVariable(VIEW_VAR, ''); window.NotifyOthers('dm.show_playing', 1); }
function onSkinVariable(name) { if (name === VIEW_VAR) window.Repaint(); }

const tfNpTitle = fb.TitleFormat('%title%');
const tfNpArtist = fb.TitleFormat('[%artist%][  ·  %album%]');

let W = 0, H = 0;
const R = {};
let buttons = [];
let hover = '', pressed = '', drag = null, dragValue = 0;
let coverHandle = null, coverSrc = null, cover = null;

// ---------- Layout ----------
function layout() {
    const cs = px(56);
    R.cover = { x: px(16), y: Math.round((H - cs) / 2), w: cs, h: cs };
    R.info = { x: R.cover.x + cs + px(12), y: R.cover.y, w: Math.round(clamp(W * 0.26, px(80), px(300))), h: cs };
    const cx = Math.round(W / 2), by = px(10), bs = px(32), ps = px(40), gap = px(44), oy = (ps - bs) / 2;
    buttons = [
        { id: 'shuffle', x: cx - gap * 2 - bs / 2, y: by + oy, w: bs, h: bs, draw: drawShuffle, run: toggleShuffle },
        { id: 'prev', x: cx - gap - bs / 2, y: by + oy, w: bs, h: bs, draw: drawPrev, run: () => fb.Prev() },
        { id: 'play', x: cx - ps / 2, y: by, w: ps, h: ps, draw: drawPlay, run: () => fb.PlayOrPause() },
        { id: 'next', x: cx + gap - bs / 2, y: by + oy, w: bs, h: bs, draw: drawNext, run: () => fb.Next() },
        { id: 'repeat', x: cx + gap * 2 - bs / 2, y: by + oy, w: bs, h: bs, draw: drawRepeat, run: cycleRepeat },
    ];
    const seekW = Math.round(clamp(W * 0.4, px(160), px(560)));
    R.seek = { x: cx - Math.round(seekW / 2), y: px(56), w: seekW, h: px(16) };
    R.timeL = { x: R.seek.x - px(52), y: R.seek.y, w: px(44), h: R.seek.h };
    R.timeR = { x: R.seek.x + R.seek.w + px(8), y: R.seek.y, w: px(44), h: R.seek.h };
    const vw = px(100);
    R.vol = { x: W - px(20) - vw, y: Math.round(H / 2) - px(8), w: vw, h: px(16) };
    buttons.push({ id: 'mute', x: R.vol.x - px(32), y: R.vol.y - px(4), w: px(24), h: px(24), draw: drawVolume, run: () => fb.VolumeMute() });
    buttons.push({ id: 'mini', x: R.vol.x - px(68), y: R.vol.y - px(4), w: px(24), h: px(24), draw: drawMini, run: () => panelsui.RunAction('MINIMODE:TOGGLE') });
    buttons.forEach((b) => { b.x = Math.round(b.x); b.y = Math.round(b.y); });
    R.info.w = Math.max(0, Math.min(R.info.w, R.timeL.x - px(16) - R.info.x));
    resizeCover();
}

// ---------- Cover ----------
function loadCover() {
    const np = fb.IsPlaying ? fb.GetNowPlaying() : null;
    coverHandle = np;
    if (!np) { coverSrc = cover = null; window.Repaint(); return; }
    utils.GetAlbumArtAsync(window.ID, np, 0);
}
function resizeCover() { cover = coverSrc && R.cover ? coverSrc.Resize(R.cover.w * 2, R.cover.h * 2) : null; }
function on_get_album_art_done(handle, art_id, image) {
    if (!coverHandle || !handle || !handle.Compare(coverHandle)) return;
    coverSrc = null;
    if (image) {
        const side = Math.min(image.Width, image.Height);
        coverSrc = image.Clone(Math.floor((image.Width - side) / 2), Math.floor((image.Height - side) / 2), side, side);
    }
    resizeCover();
    window.Repaint();
}

// ---------- Wiedergabe-Reihenfolge ----------
const isShuffle = () => plman.PlaybackOrder >= 3;
const repeatMode = () => (plman.PlaybackOrder === 1 ? 1 : plman.PlaybackOrder === 2 ? 2 : 0);
function toggleShuffle() { plman.PlaybackOrder = isShuffle() ? 0 : 4; }
function cycleRepeat() { plman.PlaybackOrder = [1, 2, 0][repeatMode()]; }

// ---------- Icons ----------
function drawPlay(gr, b) {
    gr.FillEllipse(b.x, b.y, b.w, b.h, hover === 'play' ? RGB(255, 255, 255) : C.text);
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, u = b.w / 40;
    if (fb.IsPlaying && !fb.IsPaused) {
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
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, u = b.w / 24, lw = Math.max(1, 1.6 * u);
    gr.FillSolidRect(Math.round(cx - 8 * u), Math.round(cy - 3 * u), Math.round(4 * u), Math.round(6 * u), col);
    gr.FillPolygon(col, 0, [cx - 5 * u, cy - 3 * u, cx, cy - 7 * u, cx, cy + 7 * u, cx - 5 * u, cy + 3 * u]);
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

// Mini-Modus: Fensterrahmen mit kleinem gefülltem Fenster unten rechts
function drawMini(gr, b, col) {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, u = b.w / 24, lw = Math.max(1, Math.round(1.5 * u));
    gr.DrawRoundRect(Math.round(cx - 8 * u), Math.round(cy - 6 * u), Math.round(16 * u), Math.round(12 * u), 2 * u, 2 * u, lw, col);
    gr.FillSolidRect(Math.round(cx + 0.5 * u), Math.round(cy + 0.5 * u), Math.round(5 * u), Math.round(3.5 * u), col);
}

function iconState(id) {
    switch (id) {
        case 'play': return (fb.IsPlaying && !fb.IsPaused ? 'pause' : 'play') + (hover === 'play' ? ':h' : '') + ':' + C.bar;
        case 'shuffle': return isShuffle() + ':' + C.accent;
        case 'repeat': return repeatMode() + ':' + C.accent + ':' + C.bar;
        case 'mute': { const p = volToPos(fb.Volume); return fb.Volume <= -100 ? 'm' : p > 0.75 ? 3 : p > 0.4 ? 2 : p > 0.05 ? 1 : 0; }
        default: return '';
    }
}

// ---------- Zeichnen ----------
function on_paint(gr) {
    if (!W || !H) return;
    hq(gr);
    gr.FillSolidRect(0, 0, W, H, C.bar);
    gr.FillSolidRect(0, 0, W, 1, C.line);

    const c = R.cover;
    if (cover) gr.DrawImage(cover, c.x, c.y, c.w, c.h, 0, 0, cover.Width, cover.Height);
    else {
        roundRect(gr, c.x, c.y, c.w, c.h, px(6), C.hover);
        gr.GdiDrawText('\u266A', F.note, C.faint, c.x, c.y, c.w, c.h, TXT | DT_CENTER);
    }
    // Rahmen: Akzentfarbe, solange die Jetzt-läuft-Ansicht offen ist; hell beim Überfahren
    if (npView()) gr.DrawRect(c.x, c.y, c.w - 1, c.h - 1, 2, C.accent);
    else if (hover === 'cover') gr.DrawRect(c.x, c.y, c.w - 1, c.h - 1, 1, C.dim);
    const i = R.info;
    if (i.w > px(20)) {
        if (fb.IsPlaying) {
            gr.GdiDrawText(tfNpTitle.Eval(), F.npTitle, hover === 'info' ? C.accent : C.text, i.x, i.y + px(8), i.w, px(20), TXT);
            gr.GdiDrawText(tfNpArtist.Eval(), F.npArtist, C.dim, i.x, i.y + px(29), i.w, px(18), TXT);
        } else {
            gr.GdiDrawText('Keine Wiedergabe', F.npTitle, C.faint, i.x, i.y, i.w, i.h, TXT);
        }
    }

    // Symbole kantenglatt über ssIcon; der Schlüssel enthält alles, was ihr Aussehen ändert
    buttons.forEach((b) => {
        const col = pressed === b.id ? C.accent : hover === b.id ? C.text : C.dim;
        ssIcon(gr, b.id + ':' + col + ':' + iconState(b.id), b.x, b.y, b.w, b.h, (g, bb) => b.draw(g, bb, col));
        if (b.id === 'repeat' && repeatMode() === 2) {
            const u = b.h / 32;
            gr.GdiDrawText('1', F.label, C.accent, b.x, Math.round(b.y + b.h / 2 - 5 * u), b.w, Math.round(10 * u), DT_CENTER | TXT);
        }
    });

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

    const v = R.vol, vp = drag === 'vol' ? dragValue : volToPos(fb.Volume), volHot = hover === 'vol' || drag === 'vol';
    const vy = v.y + Math.round((v.h - th) / 2);
    roundRect(gr, v.x, vy, v.w, th, th / 2, C.line);
    roundRect(gr, v.x, vy, Math.round(v.w * vp), th, th / 2, C.accent);
    if (volHot) {
        const k = px(12);
        ssCircle(gr, v.x + Math.round(v.w * vp) - k / 2, v.y + (v.h - k) / 2, k, RGB(255, 255, 255));
    }
}

// ---------- Maus ----------
function hitTest(x, y) {
    for (const b of buttons) if (inside(x, y, b)) return b.id;
    if (inside(x, y, { x: R.seek.x, y: R.seek.y - px(6), w: R.seek.w, h: R.seek.h + px(12) })) return 'seek';
    if (inside(x, y, { x: R.vol.x - px(4), y: R.vol.y - px(6), w: R.vol.w + px(8), h: R.vol.h + px(12) })) return 'vol';
    if (inside(x, y, R.cover)) return 'cover';
    if (inside(x, y, R.info) && fb.IsPlaying) return 'info';
    return '';
}
const posIn = (r, x) => clamp((x - r.x) / r.w, 0, 1);

function on_mouse_move(x, y) {
    if (drag === 'seek') { dragValue = posIn(R.seek, x); window.Repaint(); return; }
    if (drag === 'vol') { dragValue = posIn(R.vol, x); fb.Volume = posToVol(dragValue); return; }
    const id = hitTest(x, y);
    if (id !== hover) { hover = id; window.SetCursor(id ? IDC_HAND : IDC_ARROW); window.Repaint(); }
}
function on_mouse_leave() { if (!drag && hover) { hover = ''; window.Repaint(); } }
function on_mouse_lbtn_down(x, y) {
    const id = hitTest(x, y);
    pressed = '';
    if (buttons.some((b) => b.id === id)) pressed = id;
    else if (id === 'seek' && fb.IsPlaying && fb.PlaybackLength > 0) { drag = 'seek'; dragValue = posIn(R.seek, x); }
    else if (id === 'vol') { drag = 'vol'; dragValue = posIn(R.vol, x); fb.Volume = posToVol(dragValue); }
    window.Repaint();
}
function on_mouse_lbtn_up(x, y) {
    if (drag === 'seek') fb.PlaybackTime = dragValue * fb.PlaybackLength;
    const wasDrag = drag;
    drag = null;
    const id = hitTest(x, y);
    if (!wasDrag && pressed && pressed === id) buttons.find((b) => b.id === id).run();
    else if (!wasDrag && id === 'info') showPlaying();
    else if (!wasDrag && id === 'cover') toggleView();
    pressed = '';
    window.Repaint();
}
function on_mouse_lbtn_dblclk(x, y) { on_mouse_lbtn_down(x, y); }
function on_mouse_wheel(step) {
    if (hover === 'vol' || hover === 'mute') fb.Volume = posToVol(clamp(volToPos(fb.Volume) + step * 0.05, 0, 1));
}

function on_mouse_rbtn_up(x, y) {
    if (utils.IsKeyPressed(VK_SHIFT)) return false;
    const menu = window.CreatePopupMenu();
    const cm = fb.CreateContextMenuManager();
    if (fb.IsPlaying) {
        menu.AppendMenuItem(MF_STRING, 1, 'In der Titelliste zeigen');
        const sub = window.CreatePopupMenu();
        cm.InitNowPlaying();
        cm.BuildMenu(sub, 100);
        sub.AppendTo(menu, MF_STRING, 'Aktueller Titel');
        menu.AppendMenuSeparator();
    }
    appendAccentMenu(menu, 10);
    menu.AppendMenuItem(npView() ? MF_CHECKED : MF_STRING, 3, 'Jetzt-läuft-Ansicht');
    menu.AppendMenuItem(MF_STRING, 2, 'Mini-Modus');
    const id = menu.TrackPopupMenu(x, y);
    if (handleAccentMenu(id, 10)) return true;
    if (id === 1) showPlaying();
    else if (id === 3) toggleView();
    else if (id === 2) panelsui.RunAction('MINIMODE:TOGGLE');
    else if (id >= 100) cm.ExecuteByID(id - 100);
    return true;
}

// ---------- Ereignisse ----------
function on_size(w, h) { W = w; H = h; if (W && H) layout(); }
function on_playback_new_track() { loadCover(); window.Repaint(); }
function on_playback_stop(reason) { if (reason !== 2) loadCover(); window.Repaint(); }
function on_playback_pause() { window.Repaint(); }
function on_playback_seek() { window.Repaint(); }
function on_playback_time() { if (!drag) window.Repaint(); }
function on_playback_order_changed() { window.Repaint(); }
function on_volume_change() { window.Repaint(); }

window.SetInterval(() => {
    if (fb.IsPlaying && !fb.IsPaused && !drag && R.seek) window.RepaintRect(R.seek.x, R.seek.y, R.seek.w, R.seek.h);
}, 250);

loadCover();
