# Dark Minimal

Ein dunkler, flacher Skin für foobar2000 mit einer Akzentfarbe. Das ganze Fenster ist ein einziges JS Panel:

- Seitenleiste mit allen Playlists (der laufenden ist ein Punkt in der Akzentfarbe vorangestellt)
- Titelliste mit den Spalten Nummer, Titel, Interpret, Album und Dauer. Der laufende Titel erscheint in der Akzentfarbe.
- Unterer Balken mit Cover, Titel und Interpret, Zufall, Zurück, Play/Pause, Weiter, Wiederholen, Seekbar und Lautstärke

## Voraussetzungen

- foobar2000 v2 (entwickelt mit v2.26) mit Default UI
- [JS Panel](https://www.foobar2000.org/components/view/foo_js_panel) (`foo_js_panel`), ab Version 1.20

> JScript Panel 3 wird nicht mehr angeboten. JS Panel ist der Nachfolger und hat dieselbe Art von API (Spider Monkey Panel).

## Installation

1. JS Panel installieren: *File › Preferences › Components › Install…*, die Datei `foo_js_panel_<version>.fb2k-component` wählen und foobar2000 neu starten.
2. `dark-minimal.js` in den foobar2000-Profilordner kopieren, z. B. nach `%APPDATA%\foobar2000-v2\foo_js_panel\skins\dark-minimal.js`. Liegt das Skript im Profil, merkt sich JS Panel den Pfad relativ dazu.
3. *View › Layout › Enable layout editing mode*.
4. Rechtsklick ins Fenster › *Replace UI Element…* › **JS Panel**. Damit wird das ganze Layout ein einziges Panel.
5. Rechtsklick auf das Panel › **Choose script file…** › `dark-minimal.js` wählen.
6. *Enable layout editing mode* wieder ausschalten.

Tipp: *View › Status bar* ausblenden, dann bleibt nur der Skin.

## Bedienung

| Aktion | Wirkung |
|---|---|
| Klick auf eine Playlist | Playlist anzeigen |
| Doppelklick auf eine Playlist | Playlist ab dem ersten Titel abspielen |
| Klick / Strg+Klick / Umschalt+Klick auf einen Titel | Titel auswählen |
| Doppelklick, Enter | Titel abspielen |
| Entf | Auswahl aus der Playlist entfernen |
| Pfeiltasten, Bild↑/↓, Pos1/Ende | In der Liste bewegen |
| Strg+A | Alle Titel auswählen |
| Leertaste | Play/Pause |
| Klick auf Cover oder Titel unten | Zum laufenden Titel springen |
| Mausrad über der Lautstärke | Lautstärke ändern |
| Dateien ins Fenster ziehen | Am Ende der Playlist anfügen |
| Rechtsklick auf einen Titel | foobar2000-Kontextmenü der Auswahl |
| Rechtsklick auf eine Playlist | Neu, Umbenennen, Duplizieren, Löschen |
| Rechtsklick auf freie Fläche | Skin-Menü (siehe unten) |
| Umschalt+Rechtsklick | Menü von JS Panel (Skript bearbeiten, neu laden …) |

## Einstellungen (Rechtsklick auf freie Fläche)

- **Akzentfarbe:** Türkis, Orange, Pink, Blau, Lime, Violett oder eine eigene Farbe
- **Wiedergabe-Reihenfolge:** alle Modi von foobar2000
- **Playlist-Seitenleiste** ein/aus. Unter 640 px Fensterbreite wird sie automatisch ausgeblendet.
- **Album-Spalte** ein/aus. Bei wenig Platz wird sie automatisch ausgeblendet.
- **Cursor folgt der Wiedergabe**

Die Einstellungen speichert JS Panel pro Skript.

## Anpassen

Farben und Schriften stehen am Anfang von `dark-minimal.js` (Objekte `C` und `ACCENTS`, Funktion `makeFonts`). Die Spalten der Titelliste legt `tfRow` fest; jedes foobar2000-Titelformat geht. JS Panel lädt das Skript automatisch neu, sobald die Datei gespeichert wird.
