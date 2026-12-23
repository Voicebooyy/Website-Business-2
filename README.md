# Café-Websites von Polywerk

Eine Vorlage, ein Skript, eine Kundendatei: Aus den Daten eines Cafés entsteht die komplette Website.
Die Demo (Ordner `beispiel/`) wird mit demselben Skript aus der Vorlage erzeugt. Es gibt also nur **eine** Vorlage, die gepflegt wird.

- Startseite von Polywerk: https://polywerk-websites.de/
- Demo: https://polywerk-websites.de/beispiel/

## Ordner

| Was | Wofür |
|---|---|
| `index.html`, `404.html` | Startseite von Polywerk und ihre Fehlerseite. Von Hand gepflegt, nicht vom Skript erzeugt. |
| `beispiel/` | Die Demo (Muster-Café), vom Skript erzeugt. |
| `vorlage/` | Die Vorlage (`index.html`, `impressum.html`, `datenschutz.html`, `404.html`, `uebergabe.txt`) und das Bearbeitungs-Werkzeug `bearbeiten.html`. **Nur hier ändern**, nie die erzeugten Seiten. |
| `neue-kundenseite.py` | Das Skript, das aus Vorlage + Kundendatei die Seite baut. |
| `kunden-beispiel.json` | Die Daten des Muster-Cafés (daraus entsteht die Demo). |
| `kunden-vorlage.json` | Leere Kundendatei zum Kopieren. |
| `vorschau/` | Vorschauen für Cafés (öffentlich, mit Zufallsendung im Ordnernamen). |
| `ausgabe/` | Fertige Kunden-Seiten und ZIP-Dateien (wird nicht hochgeladen). |

Kundendaten und Fotos der Cafés gehören **nicht** in dieses öffentliche Repo, sondern in das private (`Website-Business`).

## Eine Seite bauen

```bash
python3 neue-kundenseite.py pfad/zum-cafe.json --modus vorschau   # Vorschau zum Zeigen
python3 neue-kundenseite.py pfad/zum-cafe.json --modus fertig     # verkaufsfertige Seite + ZIP
python3 neue-kundenseite.py kunden-beispiel.json --modus demo     # die Demo neu bauen
```

| Modus | Hinweis-Pille + Kontakt-Fenster | „Hier könnte … stehen“ | Links | Google |
|---|---|---|---|---|
| `demo` | ja | ja | abgefangen | unsichtbar |
| `vorschau` | ja | nein | echt | unsichtbar |
| `fertig` | nein | nein | echt | sichtbar |

Die **fertige** Seite hat kein Formular: nur Telefon- und E-Mail-Links. Dadurch gibt es nichts zu betreiben und keinen Dienst, der später aktiviert werden müsste.

## Fotos

Die Originale (JPG/PNG) liegen neben der Kundendatei im Ordner `fotos/` (oder wie unter `bilder.ordner` angegeben). Das Skript macht automatisch:

- dunkle **Ränder von Screenshots abschneiden** (z. B. bei KI-Bildern), es meldet, was es abgeschnitten hat,
- das Titelbild in drei Größen (800 / 1200 / 1440 px) und als Vorschaubild (1200 × 630) speichern,
- die drei Galerie-Fotos auf 4:5 zuschneiden und verkleinern,
- vor zu kleinen Fotos warnen.

Titelbild: möglichst hell, ab 1600 px Breite, unten links ruhig (dort steht die Schrift). **Auf echten Café-Seiten nur echte Fotos des Cafés**, keine KI-Bilder von Speisen.

## Wichtige Felder der Kundendatei

| Feld | Bedeutung |
|---|---|
| `name`, `strasse`, `plz`, `ort`, `telefon`, `email` | Stammdaten, erscheinen überall (Seite, Impressum, Google-Daten). |
| `hero_woerter` | 2 bis 4 Wörter, worum es im Café geht (für Suchmaschinen; ohne `hero_titel` auch die Überschrift: „Frühstück, Kuchen & Kaffee“). |
| `hero_titel` | **Empfohlen.** Die große Überschrift als echter, kurzer Satz, z. B. „Frühstück und hausgemachter Kuchen in Musterstadt“ (ohne Punkt, höchstens etwa 50 Zeichen). |
| `hero_text` | **Optional.** Ein Satz darunter, z. B. seit wann es das Café gibt und was es besonders macht. |
| `oeffnungszeiten` | Zeilen mit `tage` (Anzeige), `tage_nr` (0 = So … 6 = Sa) und `zeiten` (Format `8:00 – 18:00` oder `Ruhetag`; mit Mittagspause `8:00 – 12:00, 14:00 – 18:00`; nach Mitternacht `17:00 – 1:00`). Das Türschild „Geöffnet/Geschlossen“ richtet sich automatisch danach und rechnet immer mit deutscher Zeit. |
| `schliesstage`, `hinweis` | Feiertage/Urlaub (`JJJJ-MM-TT`); ein Hinweis verschwindet nach seinem Datum (`bis`) von selbst. |
| `karte.kategorien` | Teile der Speisekarte mit Gerichten (`name`, `preis`, `beschreibung`, optional `schild`). `karte.start` bestimmt optional, welcher Reiter zu welcher Uhrzeit zuerst offen ist (ohne Angabe startet immer der erste Reiter, so auch die Demo). |
| `ueber_uns` | `aussage` (ein Satz) und `text`. |
| `bewertungslink` | Link aus dem Google-Unternehmensprofil, leer lassen = Block entfällt. |
| `bewertungen` | **Optional.** Block „Bewertungen“ mit `durchschnitt`, `anzahl` und 1 bis 3 `eintraege` (`name`, `sterne` 1–5, `text`, optional `wann`). Dazu optional `bewertungslink_profil` für „Alle Bewertungen auf Google“. **Bei echten Cafés nur Bewertungen eintragen, die wörtlich im Google-Profil stehen**, nichts erfinden. Ohne Bewertungen ist der Bereich samt Menüpunkt unsichtbar; er bleibt leer in der Datei, damit der Kunde ihn später mit `bearbeiten.html` füllen kann. |
| `inhaber`, `rechtsform`, `ust_id`, `hoster` | Für Impressum und Datenschutz (Vorlagen, bitte prüfen lassen). |
| `webadresse` | Endgültige Adresse der Seite, nötig für die Bildvorschau beim Teilen. |
| `farben` | Optional: eigene Farben (`bg`, `paper`, `soft`, `text`, `muted`, `line`, `akzent`, `akzent_hell`). Das Skript prüft die Lesbarkeit. |
| `events` | **Optional.** Termine mit `titel`, `datum` (`JJJJ-MM-TT`) oder `wochentag` (0 = So … 6 = Sa, wiederkehrend), `zeit`, `text`, `schild`. Sortiert wird automatisch: Termine mit Datum zuerst, dann die wöchentlichen. Vergangene Termine verschwinden von selbst; ohne kommende Termine ist der Bereich samt Menüpunkt unsichtbar (er bleibt leer in der Datei, damit der Kunde später mit `bearbeiten.html` Termine eintragen kann). |
| `hauptknopf`, `hauptknopf_text` | Der eine klare Handlungsaufruf im Startbereich und Menü: `route` (Standard, „Route“) oder `anrufen` („Jetzt anrufen“). `hauptknopf_text` ändert die Beschriftung. |
| `statistik` | **Optional, standardmäßig aus.** `{"script": "https://…", "attribute": {"data-domain": "…"}}` für einen cookiefreien Zähl-Dienst (GoatCounter, Plausible). Das Skript warnt dann wegen Datenschutzerklärung. |
| `polywerk_hinweis` | `true` = „Website von Polywerk“ im Fußbereich. |

Das Skript bricht bei fehlenden Pflichtfeldern mit einer verständlichen Meldung ab und **warnt**, wenn noch Beispielwerte (`Muster`, `[…]`, `.example` …) in der Datei stehen.

## Übergabe an den Kunden

`--modus fertig` erzeugt `ausgabe/<name>/` und `ausgabe/<name>.zip` mit einer `ANLEITUNG.txt`, die jeder Webspace-Support ohne Rückfrage umsetzen kann. Danach hat der Kunde alles, und es gibt nichts weiter zu betreiben.

Im Zip liegen oben nur zwei Dateien, `ANLEITUNG.txt` und `bearbeiten.html` (das Werkzeug, bleibt auf dem Computer des Kunden). Alles andere liegt im Ordner `hochladen/` und kommt auf den Webspace: `index.html`, `impressum.html`, `datenschutz.html`, `404.html`, `.htaccess` (HTTPS, Fehlerseite, schnelleres Laden, Sicherheits-Header), `robots.txt`, `sitemap.xml` (nur mit `webadresse`), Icons (`favicon.ico`, `favicon.svg`, `apple-touch-icon.png`) und `bilder/`.

**Wichtig:** Der Kunde muss **vor** dem Hochladen HTTPS (SSL-Zertifikat) bei seinem Anbieter aktivieren, sonst ist die Seite durch die Weiterleitung in der `.htaccess` nicht erreichbar. Das steht in der Anleitung.

## Qualitäts-Regeln (die 18 Punkte)

Für jede Website gelten feste Qualitäts-Regeln (Sicherheit, HTTPS, Datenschutz, Suchmaschinen, Barrierefreiheit, Geschwindigkeit, Handy, Fehlerseite, Formulare, ein klarer Handlungsaufruf). Alles dazu mit Prüfweg und den bewussten Entscheidungen (z. B. warum kein Cookie-Banner nötig ist, solange die Seite keine Cookies nutzt) steht in `CLAUDE.md`.

## Änderungen nach der Übergabe: `bearbeiten.html`

Jede Seite (Demo, Vorschau, fertig) bekommt das Werkzeug `bearbeiten.html` mit. Damit ändert der Kunde ohne Vorkenntnisse **Öffnungszeiten, Feiertage/Urlaub mit Hinweis, Speisekarte, Events und Bewertungen**:

1. Im Zip `bearbeiten.html` doppelklicken und `index.html` aus `hochladen/` auswählen. Das Werkzeug wird nicht auf den Webspace geladen.
2. Ändern, mit „Vorschau“ ansehen, „Speichern“: es entsteht eine neue `index.html`.
3. Diese eine Datei auf den Webspace hochladen (alte ersetzen).

Bedienung am Computer und am Handy: Die Bereichs-Leiste oben läuft mit, die Kategorien der Speisekarte sind zugeklappt (antippen klappt auf), mehrzeilige Felder wachsen mit dem Text, Fehler in der roten Liste springen per Klick ins Feld (auch in zugeklappte Kategorien).

Das Werkzeug schickt nichts ins Internet und kann nichts auf dem Webspace verändern. Es prüft die Eingaben (z. B. „8-18“ wird zu „8:00 – 18:00“, „4,5“ zu „4,50 €“) und speichert nur, wenn alles stimmt. Ausprobieren an der Demo: https://polywerk-websites.de/beispiel/bearbeiten.html

Nicht im Werkzeug: Fotos, „Über uns“, Adresse, Telefon, Farben. Das bleibt Handarbeit (bzw. ein Auftrag für Polywerk).

**Wichtig für Polywerk:** Ab der Übergabe ist die `index.html` des Kunden die aktuelle Fassung, nicht mehr die Kundendatei. Für spätere Aufträge nie einfach aus der alten Kundendatei neu bauen, sonst sind die Änderungen des Kunden weg. Stattdessen die aktuelle `index.html` vom Kunden holen (oder von seiner Website laden) und darauf aufbauen.

## Test

`node tests/tuerschild.test.js` prüft Türschild, Urlaubshinweis und Events (Mittagspause, nach Mitternacht, Feiertage, drei Zeitzonen). `node tests/verhalten.test.js` prüft Start oben beim Neuladen, Reiter-Start, das Gleiten der Galerie und die Scroll-Sperre hinter dem Kontakt-Fenster. `node tests/bearbeiten.test.js` prüft das Bearbeitungs-Werkzeug wie ein Kunde (laden, ändern, speichern, Ergebnis auf der Website, Fehlerprüfung, lokal ohne Webspace, fertige Kundenseite). `node tests/handy.test.js` prüft das Handy-Verhalten der Demo (Kontakt-Pille, Hinweis, Kontakt-Blatt, kein seitliches Verschieben). `node tests/qualitaet.test.js` prüft die 18 Qualitäts-Punkte (Geheimnisse, Cookies, Meta-Tags, Vorschaubild, Icons, sitemap/robots, Alt-Texte, Ladegewicht, Kontrast, Handy, 404, Links, Formular, Spam-Schutz, Statistik, Handlungsaufruf, Barrierefreiheit mit axe-core). Braucht Playwright; für axe zusätzlich `npm install axe-core` und `NODE_PATH` (siehe `CLAUDE.md`). Das Skript selbst hat einen eingebauten Selbsttest, der bei jedem Bauen läuft.
