# Dark Minimal (Panels UI)

Dark Minimal als vollständiger Skin für **Panels UI**: Unter der normalen Windows-Titelleiste und dem foobar2000-Menü gehört das ganze Fenster dem Skin. Jeder Bereich ist ein eigenes JS Panel.

```
┌──────────┬────────────────────────────────────────────────┐
│ Browser  │ Playlist                                       │
├──────────┤                                                │
│ Sidebar  │                                                │
├──────────┴──────────── Controls ──────────────────────────┤
```

| Panel | Skript | Inhalt |
|---|---|---|
| Browser | `js/browser.js` | Ordner-Browser: Laufwerke und Ordner durchklicken, Musik zur Playlist hinzufügen |
| Library | `js/library.js` | Bibliothek an Stelle des Ordner-Browsers (Reiter): Suche und Baum Interpret › Album › Titel, weitere Ansichten |
| Sidebar | `js/sidebar.js` | Alle Playlists, Rechtsklick: neu, umbenennen, duplizieren, löschen |
| Playlist | `js/playlist.js` | Titelliste, nach Alben gruppiert (Albumkopf mit Cover, Interpret, Jahr, Dauer), mit Auswahl, Tastatur, Drag & Drop, Kontextmenü |
| NowPlaying | `js/nowplaying.js` | Jetzt-läuft-Ansicht an Stelle der Titelliste: großes Cover, Hintergrund und Farbe aus dem Cover |
| Controls | `js/controls.js` | Cover, laufender Titel, Zufall/Zurück/Play/Weiter/Wiederholen, Seekbar, Lautstärke, Mini-Modus |
| Mini | `js/mini-player.js` | Mini-Modus (440 × 140): der [Mini-Player](../mini-player/) |

`js/common.js` enthält, was alle Panels teilen: Farben, Schriften und Hilfsfunktionen. Das Layout steht in `main.txt`, die Zuordnung der Skripte und die Fenstergrößen in `foo_ui_panels.ini`.

## Voraussetzungen

- foobar2000 v2
- [Panels UI](https://www.foobar2000.org/components/view/foo_ui_panels) (`foo_ui_panels`), ab 1.35
- [JS Panel](https://www.foobar2000.org/components/view/foo_js_panel) (`foo_js_panel`), ab 1.20

## Installation

1. Beide Komponenten installieren (*File › Preferences › Components › Install…*) und foobar2000 neu starten.
2. *Preferences › Display › User interface module* › **Panels UI (reborn)**, neu starten. Den Layout-Assistenten schließen.
3. Diesen Ordner nach `%APPDATA%\foobar2000-v2\foo_ui_panels-skins\Dark Minimal` kopieren.
4. *Preferences › Display › Panels UI (reborn)* › Skin **Dark Minimal** wählen.

Zum Weiterentwickeln kann der Ordner statt einer Kopie auch eine Verknüpfung (Junction) auf das Repo sein. Dann erscheint jede gespeicherte Änderung sofort:

```powershell
New-Item -ItemType Junction -Path "$env:APPDATA\foobar2000-v2\foo_ui_panels-skins\Dark Minimal" -Target "<Repo>\skins\dark-minimal-pui"
```

## Bedienung

Bedienung der Titelliste und der Steuerleiste wie bei [Dark Minimal](../dark-minimal/). Dazu kommt:

| Aktion | Wirkung |
|---|---|
| Trennlinien ziehen (rechter Rand der linken Spalte, Linie zwischen Ordner/Bibliothek und Playlists) | Breite bzw. Höhe ändern, als Anteil gespeichert (Skin-Variablen `dm.sbw`, `dm.bh`); Doppelklick stellt 40 % bzw. 55 % wieder her |
| Reiter BIBLIOTHEK / ORDNER oben links | zwischen Bibliothek (Standard) und Ordner-Browser wechseln (Skin-Variable `dm.left`) |
| Bibliothek: tippen | suchen (einfache Wörter oder foobar2000-Abfragen wie `genre IS rock`); Esc leert die Suche |
| Bibliothek: Klick / + / Doppelklick auf Titel | auf- und zuklappen / zur Playlist hinzufügen / Titel hinzufügen (Tastatur: Pfeile, Enter) |
| Bibliothek: Rechtsklick | Abspielen, Zur Playlist hinzufügen, Als neue Playlist öffnen, Ansicht (Interpret › Album, Album, Genre › Interpret › Album, Jahr › Album, Album-Cover), Bibliothek einrichten |
| Bibliothek, Ansicht Album-Cover | Raster aller Alben; beim Überfahren ▶ (abspielen) und + (hinzufügen), Doppelklick spielt |
| Ziehen aus Bibliothek oder Ordner-Browser | in die Titelliste (eine Linie zeigt, wo eingefügt wird) oder auf eine Playlist in der Seitenleiste |
| Ordner-Browser: Klick auf Ordner / ↑ / Laufwerk-Symbol | Ordner öffnen / eine Ebene hoch / Laufwerksliste (Tastatur: Pfeile, Enter, Rücktaste) |
| Ordner-Browser: + beim Überfahren, Doppelklick auf Datei | Ordner bzw. Datei zur aktiven Playlist hinzufügen |
| Ordner-Browser: Rechtsklick | Zur Playlist hinzufügen, Als neue Playlist öffnen, Im Explorer zeigen |
| Klick auf einen Albumkopf / Doppelklick | alle Titel des Albums wählen / Album abspielen |
| Rechtsklick auf die Titelliste › Nach Album gruppieren | Gruppen ein/aus (Titel ohne Album-Tag werden nach Ordner gruppiert) |
| Klick aufs Cover in der Steuerleiste | Jetzt-läuft-Ansicht ein/aus (Skin-Variable `dm.view`); zurück auch mit „‹ Titelliste“, Klick aufs große Cover oder Esc |
| Klick auf den Titel in der Steuerleiste | in der Titelliste zum laufenden Titel springen |
| Rechtsklick auf die Titelliste › Dateien / Ordner hinzufügen, Playlist laden | foobar2000-Dialoge; die aktive Playlist bekommt die Titel |
| Mini-Button neben der Lautstärke, *View › Panels UI › Skin commands › Mini-Modus* | Mini-Modus ein/aus |
| Mini-Modus: Textbereich ziehen | Fenster verschieben |
| Mini-Modus: ↗ oben rechts oder Rechtsklick › Volle Ansicht | zurück zur vollen Ansicht |
| Rechtsklick (überall) › Akzentfarbe | gilt sofort für alle Panels (Skin-Variable `dm.accent`) |
| Rechtsklick auf die Titelliste › Seitenleiste / Ordner-Browser | linke Spalte bzw. nur den Ordner-Browser ein/aus (Skin-Variablen `dm.sidebar`, `dm.browser`) |
| Umschalt+Rechtsklick | Menü von JS Panel (Skript bearbeiten, neu laden …) |

## Hinweis zu `js/mini-player.js`

Die Datei ist eine Kopie von [`../mini-player/mini-player.js`](../mini-player/mini-player.js), damit der Skin-Ordner für sich allein funktioniert. Änderungen am Mini-Player gehören in beide Dateien.
