'use strict';
// Seitenleiste: alle Playlists (die laufende in der Akzentfarbe). Klick zeigt sie an, Doppelklick spielt sie ab,
// Rechtsklick: neu, umbenennen, duplizieren, löschen.
window.DefineScript('Dark Minimal: Playlists', { author: 'Andrej Golenko', version: '0.1.0' });
include('common.js');
splitEdges({ right: true, top: () => browserShown() });   // Trennlinien an diesen Rändern

let W = 0, H = 0;
let offset = 0, hover = -1, dropTarget = -1;   // dropTarget: Playlist, auf die gerade gezogen wird
const TOP = () => px(56), ROW = () => px(30);

function visibleRows() { return Math.max(1, Math.floor((H - TOP()) / ROW())); }
function clampOffset() { offset = clamp(offset, 0, Math.max(0, plman.PlaylistCount - visibleRows())); }
function indexAt(y) {
    if (y < TOP()) return -1;
    const i = offset + Math.floor((y - TOP()) / ROW());
    return i < plman.PlaylistCount ? i : -1;
}

const browserShown = () => hasPui && panelsui.GetVariable('dm.browser', '1') !== '0';
function onSkinVariable(name) { if (name === 'dm.browser') window.Repaint(); }

function on_size(w, h) { W = w; H = h; clampOffset(); }

function on_paint(gr) {
    if (!W || !H) return;
    hq(gr);
    gr.FillSolidRect(0, 0, W, H, C.sidebar);
    if (browserShown()) gr.FillSolidRect(px(12), 0, W - px(24), 1, C.line);   // Trennlinie zum Ordner-Browser
    gr.GdiDrawText('PLAYLISTS', F.label, C.faint, px(20), px(20), W - px(40), px(20), TXT);
    const n = plman.PlaylistCount, playing = fb.IsPlaying ? plman.PlayingPlaylist : -1, rh = ROW();
    let y = TOP();
    for (let i = offset; i < n && y + rh <= H; i++, y += rh) {
        const active = i === plman.ActivePlaylist;
        if (active) {
            roundRect(gr, px(8), y, W - px(16), rh, px(6), C.select);
            roundRect(gr, px(8), y + px(8), px(3), rh - px(16), px(1.5), C.accent);
        }
        else if (i === hover) roundRect(gr, px(8), y, W - px(16), rh, px(6), C.hover);
        if (i === dropTarget) gr.DrawRoundRect(px(8), y, W - px(17), rh - 1, px(6), px(6), 2, C.accent);
        const cntW = px(44);
        gr.GdiDrawText(plman.GetPlaylistName(i), active ? F.rowBold : F.row, i === playing ? C.accent : active ? C.text : C.dim, px(24), y, W - px(34) - cntW, rh, TXT);
        gr.GdiDrawText(String(plman.PlaylistItemCount(i)), F.small, C.faint, W - px(12) - cntW, y, cntW, rh, TXT | DT_RIGHT);
    }
    gr.FillSolidRect(W - 1, 0, 1, H, C.line);
    splitPaint(gr);
}

function on_mouse_move(x, y) {
    if (splitMove(x, y)) { if (hover !== -1) { hover = -1; window.Repaint(); } return; }
    const i = indexAt(y);
    if (i !== hover) { hover = i; window.SetCursor(i >= 0 ? IDC_HAND : IDC_ARROW); window.Repaint(); }
}
function on_mouse_leave() { splitLeave(); if (hover !== -1) { hover = -1; window.Repaint(); } }
function on_mouse_lbtn_down(x, y) { if (splitDown(x, y)) return; const i = indexAt(y); if (i >= 0) plman.ActivePlaylist = i; }
function on_mouse_lbtn_up() { splitUp(); }
function on_mouse_lbtn_dblclk(x, y) {
    if (splitDblclk(x, y)) return;
    const i = indexAt(y);
    if (i >= 0 && plman.PlaylistItemCount(i)) plman.ExecutePlaylistDefaultAction(i, 0);
}
function on_mouse_wheel(step) { offset -= step; clampOffset(); window.Repaint(); }

function on_mouse_rbtn_up(x, y) {
    if (utils.IsKeyPressed(VK_SHIFT)) return false;
    const p = indexAt(y);
    const menu = window.CreatePopupMenu();
    menu.AppendMenuItem(MF_STRING, 1, 'Neue Playlist');
    menu.AppendMenuItem(p >= 0 ? MF_STRING : MF_GRAYED, 2, 'Umbenennen…');
    menu.AppendMenuItem(p >= 0 ? MF_STRING : MF_GRAYED, 3, 'Duplizieren');
    menu.AppendMenuItem(p >= 0 ? MF_STRING : MF_GRAYED, 4, 'Löschen');
    menu.AppendMenuSeparator();
    appendAccentMenu(menu, 10);
    const id = menu.TrackPopupMenu(x, y);
    if (handleAccentMenu(id, 10)) return true;
    if (id === 1) {
        plman.ActivePlaylist = plman.CreatePlaylist(plman.PlaylistCount, 'Neue Playlist');
    } else if (id === 2) {
        const old = plman.GetPlaylistName(p);
        const name = utils.InputBox(window.ID, 'Neuer Name der Playlist:', 'Playlist umbenennen', old, false);
        if (name && name !== old) plman.RenamePlaylist(p, name);
    } else if (id === 3) {
        plman.DuplicatePlaylist(p, plman.GetPlaylistName(p) + ' (Kopie)');
    } else if (id === 4) {
        plman.RemovePlaylistSwitch(p);
    }
    return true;
}

// Titel auf eine Playlist ziehen: dort anhängen (Bibliothek, Explorer, andere Panels)
const dropOk = (p) => p >= 0 && !plman.IsPlaylistLocked(p);
function setDropTarget(p) { if (p !== dropTarget) { dropTarget = p; window.Repaint(); } }
function on_drag_enter(action, x, y) { on_drag_over(action, x, y); }
function on_drag_over(action, x, y) { const p = indexAt(y); action.Effect = dropOk(p) ? 1 : 0; setDropTarget(dropOk(p) ? p : -1); }
function on_drag_leave() { setDropTarget(-1); }
function on_drag_drop(action, x, y) {
    const p = indexAt(y);
    setDropTarget(-1);
    action.Effect = dropOk(p) ? 1 : 0;
    if (!action.Effect) return;
    action.Playlist = p;
    action.Base = plman.PlaylistItemCount(p);
    action.ToSelect = false;
}
// Vom Ordner-Browser (skin-internes Ziehen, y relativ zu diesem Panel)
function on_notify_data(name, info) {
    if (name === 'dm.vdrag_side') setDropTarget(info && info.active ? (dropOk(indexAt(info.y)) ? indexAt(info.y) : -1) : -1);
    else if (name === 'dm.vdrop_side' && info && Array.isArray(info.paths)) {
        const p = indexAt(info.y);
        setDropTarget(-1);
        if (dropOk(p)) plman.AddLocations(p, info.paths, false);
    }
}

function on_playlists_changed() { clampOffset(); window.Repaint(); }
function on_playlist_switch() { window.Repaint(); }
function on_playlist_items_added() { window.Repaint(); }
function on_playlist_items_removed() { window.Repaint(); }
function on_playback_new_track() { window.Repaint(); }
function on_playback_stop() { window.Repaint(); }
