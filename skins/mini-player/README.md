# Mini-Player

Ein kompakter Player für ein kleines foobar2000-Fenster: Cover, Titel, Interpret, Album, Steuerung und Fortschritt. Der Hintergrund ist das unscharfe Cover, und die Akzentfarbe wird aus dem Cover gewonnen.

Das Layout richtet sich nach der Fenstergröße:

- **Querformat** (breites Fenster, z. B. 420 × 130): Cover links, Text und Steuerung rechts
- **Hochformat** (schmales oder hohes Fenster, z. B. 300 × 440): Cover oben, darunter Text, Fortschritt und Steuerung

## Voraussetzungen

- foobar2000 v2 (entwickelt mit v2.26) mit Default UI
- [JS Panel](https://www.foobar2000.org/components/view/foo_js_panel) (`foo_js_panel`), ab Version 1.20

## Installation

1. JS Panel installieren: *File › Preferences › Components › Install…*, die Datei `foo_js_panel_<version>.fb2k-component` wählen und foobar2000 neu starten.
2. `mini-player.js` in den Profilordner kopieren, z. B. nach `%APPDATA%\foobar2000-v2\foo_js_panel\skins\mini-player.js`.
3. *View › Layout › Enable layout editing mode*.
4. Rechtsklick ins Fenster › *Replace UI Element…* › **JS Panel**.
5. Rechtsklick auf das Panel › **Choose script file…** › `mini-player.js` wählen.
6. *Enable layout editing mode* ausschalten, *View › Status bar* ausblenden und das Fenster klein ziehen.

Der Mini-Player läuft auch als einzelnes Panel in einem größeren Layout, z. B. als Now-Playing-Bereich neben der Playlist.

## Bedienung

| Aktion | Wirkung |
|---|---|
| Klick auf das Cover, Leertaste | Play/Pause |
| Buttons | Zurück, Play/Pause, Weiter |
| Klick oder Ziehen auf dem Fortschrittsbalken | Springen |
| ← / → | 5 Sekunden zurück / vor |
| Mausrad, ↑ / ↓ | Lautstärke (mit Einblendung) |
| Rechtsklick | Menü (siehe unten) |
| Umschalt+Rechtsklick | Menü von JS Panel |

## Menü (Rechtsklick)

- **Aktueller Titel:** foobar2000-Kontextmenü des laufenden Titels
- **Akzentfarbe:** aus dem Cover (Standard), eine der sechs Vorgaben oder eine eigene Farbe
- **Layout:** Automatisch, Querformat, Hochformat
- **Unscharfer Cover-Hintergrund** ein/aus
- **Immer im Vordergrund:** hält das foobar2000-Fenster über allen anderen
- **Einstellungen…**

## Anpassen

Farben, Vorgaben und Schriften stehen am Anfang von `mini-player.js` (`C`, `ACCENTS`, `makeFonts`). Wie stark der Hintergrund verwischt und abgedunkelt wird, steht in `buildCover()` (`StackBlur(12)` und `RGBA(10, 10, 12, 165)`).
