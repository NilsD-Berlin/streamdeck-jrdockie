# Dock Layouts for OBS — Stream Deck Plugin

Eine Taste pro OBS-Dock-Layout. · One key per OBS dock layout.

**[Deutsch](#deutsch) · [English](#english)**

> Dieses Plugin ist eine Ergänzung zu **[jrDockie](https://obsproject.com/forum/resources/jrdockie-save-and-load-window-and-dock-layouts.1955/)** von *dcmouser* und tut ohne dieses OBS-Plugin gar nichts.
> This plugin is a companion to **[jrDockie](https://obsproject.com/forum/resources/jrdockie-save-and-load-window-and-dock-layouts.1955/)** by *dcmouser* and does nothing without that OBS plugin.

---

## Deutsch

### Wozu

OBS kann von Haus aus **keine** Dock-Presets. Das Docks-Menü bietet nur Zurücksetzen, Sperren, Volle Höhe und eigene Browser-Docks, und das Layout liegt als ein einziger globaler Qt-Block in `user.ini` unter `[BasicWindow] DockState`.

**jrDockie** behebt das — meldet aber nur **einen** Hotkey an: *zum nächsten Layout weiterschalten*. Bei zwei, drei Layouts geht das. Bei fünf drückst du viermal und siehst drei Layouts vorbeifliegen, die du nicht wolltest.

Dieses Plugin bringt die Direktauswahl: eine Taste, ein Layout, kein Durchschalten.

### Voraussetzungen

| | |
|---|---|
| OBS Studio | 30 oder neuer |
| obs-websocket | 5.x (in OBS 28+ eingebaut, unter *Werkzeuge → WebSocket-Servereinstellungen* aktivieren) |
| jrDockie | **1.3 oder neuer** — ältere Fassungen können kein WebSocket |
| Stream Deck | 6.4 oder neuer |
| Betriebssystem | Windows 10/11 (jrDockie selbst ist Windows-only) |

### Installieren

`Dock-Layouts-for-OBS.streamDeckPlugin` herunterladen und doppelklicken — Stream Deck erledigt den Rest.

Alternativ von Hand: den Ordner `de.nilsd.jrdockie.sdPlugin` nach `%APPDATA%\Elgato\StreamDeck\Plugins\` kopieren und Stream Deck neu starten.

### Aktionen

**Dockset laden** — springt direkt auf ein Layout. Du wählst es aus einem **Dropdown**, das aus deinen echten `.dockset`-Dateien gefüllt wird. Speicherst oder löschst du in OBS ein Layout, aktualisiert sich die Liste von selbst. Auf Wunsch schreibt die Taste den Namen als Beschriftung.

**Docksets durchschalten** — schaltet zum nächsten Layout, dasselbe wie jrDockies eigener Hotkey. Nur vorwärts, eine Gegenrichtung gibt es in jrDockie nicht.

### Einstellungen

Beide Aktionen teilen sich eine OBS-Verbindung, einzustellen in den Tasteneinstellungen unter *OBS-Verbindung*: Adresse, Port, Passwort. Vorgabe ist `127.0.0.1:4455` ohne Passwort. Die Verbindung baut sich alle vier Sekunden von selbst neu auf, du kannst OBS also jederzeit neu starten.

Das Feld **Dockset-Ordner** bleibt normalerweise leer. Die Erkennung geht in drei Stufen: deine eigene Angabe, dann `%APPDATA%\obs-studio\plugin_config\jrdockie\docksets`, dann — falls OBS läuft — der Ordner einer **portablen** Installation, hergeleitet aus der laufenden `obs64.exe`. Portable Installationen werden nur gefunden solange OBS läuft, deshalb versucht es das Plugin erneut, sobald die OBS-Verbindung steht.

Grüner Haken heißt geladen, rotes X heißt nicht geladen — der Grund steht im Stream-Deck-Log. Fehlt jrDockie in OBS, sagen die Tasteneinstellungen das ausdrücklich, statt still zu scheitern.

### Wie es mit OBS spricht

Über jrDockies obs-websocket-Vendor-Requests:

```json
{ "requestType": "CallVendorRequest",
  "requestData": {
    "vendorName":  "jrDockie",
    "requestType": "LoadDockset",
    "requestData": { "filename": "Mein Stream" } }}
```

Der Vendor heißt `jrDockie` mit **kleinem j**, obwohl sich das Plugin sonst fast überall `JrDockie` schreibt. Der falsche Name liefert Fehlercode 600, *„No vendor was found by that name."*

`CycleDockset` nimmt ein leeres `requestData` und hat keinen Richtungsparameter.

### Aufbau

Reines JavaScript, keine Abhängigkeiten, kein Build-Schritt. Das Plugin läuft in Stream Decks Node-Umgebung, damit es die `.dockset`-Dateien lesen kann — im Browser-Sandkasten ginge das nicht.

`bin/ws.js` ist ein selbstgeschriebener WebSocket-Client. Stream Deck liefert Node 20 mit, wo der eingebaute `WebSocket` nur hinter `--experimental-websocket` steht, und ein Plugin kann seinem eigenen Start keine Node-Schalter mitgeben.

### Dank

jrDockie ist von **dcmouser** — die gesamte Layout-Arbeit ist seine Leistung, dieses Plugin schickt ihm nur Befehle. Quelle: [dcmouser/obsPlugins](https://github.com/dcmouser/obsPlugins/tree/main/jr/jrdockie)

---

## English

### Why

OBS has **no** dock presets of its own. Its Docks menu offers only Reset, Lock, Full-Height and Custom Browser Docks, and the layout lives as a single global Qt blob in `user.ini` under `[BasicWindow] DockState`.

**jrDockie** fixes that, but registers exactly **one** hotkey: *cycle to the next dockset*. With two or three layouts that is fine. With five you press a key four times and watch three layouts you did not want flash past.

This plugin adds direct selection: one key, one layout, no cycling.

### Requirements

| | |
|---|---|
| OBS Studio | 30 or newer |
| obs-websocket | 5.x (built into OBS 28+, enable under *Tools → WebSocket Server Settings*) |
| jrDockie | **1.3 or newer** — earlier versions have no websocket support |
| Stream Deck | 6.4 or newer |
| OS | Windows 10/11 (jrDockie itself is Windows-only) |

### Installing

Download `Dock-Layouts-for-OBS.streamDeckPlugin` and double-click it — Stream Deck does the rest.

Manually: copy the `de.nilsd.jrdockie.sdPlugin` folder into `%APPDATA%\Elgato\StreamDeck\Plugins\` and restart Stream Deck.

### Actions

**Load Dockset** — jumps straight to one layout, picked from a **dropdown** filled from your actual `.dockset` files. Saving or deleting a layout in OBS updates the list by itself. Optionally writes the name onto the key as its title.

**Cycle Docksets** — steps to the next layout, the same thing jrDockie's own hotkey does. Forward only; jrDockie has no reverse.

### Settings

Both actions share one OBS connection, configured in the key settings under *OBS connection*: address, port, password. Default is `127.0.0.1:4455` with no password. The plugin reconnects on its own every four seconds, so restarting OBS is fine.

Leave **Dockset folder** empty as a rule. Detection runs in three stages: your own entry, then `%APPDATA%\obs-studio\plugin_config\jrdockie\docksets`, then — if OBS is running — the folder of a **portable** install, derived from the running `obs64.exe`. Portable installs are only found while OBS is running, so the plugin retries as soon as it connects to OBS.

A green check means the layout was loaded, a red X means it was not — the reason goes to the Stream Deck log. If jrDockie is missing in OBS, the key settings say so explicitly instead of failing silently.

### How it talks to OBS

Through jrDockie's obs-websocket vendor requests:

```json
{ "requestType": "CallVendorRequest",
  "requestData": {
    "vendorName":  "jrDockie",
    "requestType": "LoadDockset",
    "requestData": { "filename": "My Streaming Layout" } }}
```

The vendor name is `jrDockie` with a **lowercase j**, even though the plugin spells itself `JrDockie` nearly everywhere else. The wrong spelling returns error code 600, *"No vendor was found by that name."*

`CycleDockset` takes an empty `requestData` and has no direction parameter.

### Build

Plain JavaScript, no dependencies, no build step. The plugin runs in Stream Deck's Node runtime so it can read the `.dockset` files — the browser sandbox cannot.

`bin/ws.js` is a hand-written WebSocket client. Stream Deck ships Node 20, where the global `WebSocket` sits behind `--experimental-websocket`, and a plugin cannot add node flags to its own launch.

### Credits

jrDockie is by **dcmouser** — all of the layout handling is his work; this plugin only sends it commands. Source: [dcmouser/obsPlugins](https://github.com/dcmouser/obsPlugins/tree/main/jr/jrdockie)

---

## Lizenz · License

MIT — siehe [LICENSE](LICENSE).
