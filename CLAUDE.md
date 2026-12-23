# Arbeitsregeln für die Café-Websites von Polywerk

Gilt für die Demo hier und für **jede** neue Kundenseite. Antworten an den Inhaber (Nicolas) auf Deutsch, kurz und einfach, ohne Fachwörter.

## So ist das Projekt aufgebaut
- **Nur `vorlage/` ändern**, nie die erzeugten Seiten. Danach immer neu bauen: `python3 neue-kundenseite.py kunden-beispiel.json --modus demo`. Sonst zeigt die Demo den alten Stand.
- **Startseite von Polywerk** = `index.html` und `404.html` im Hauptordner, von Hand gepflegt, Sie-Form, kein Preis. Die Demo liegt in `beispiel/` (erzeugt). Sie soll **einheitlich wie eine normale Website** aussehen und trotzdem nicht wie die Demo (Anweisungen des Inhabers): eine Schrift für alles (`schrift/`, liegt lokal), Braun ohne Grün, jeder Abschnitt gleich (Überschrift, darunter drei gleiche Spalten), überall derselbe Abstand. Keine Sonderlösungen: keine Kacheln, Schritt-Nummern, Speisekarten-Spielereien, Werbesprüche. In Laptop und Handy oben läuft die echte Demo (`beispiel/` im iframe, ohne Hinweis-Pille), zum Selber-Scrollen; auf Handys wird nur das Handy gezeigt. Das Kontakt-Formular ist eine Kopie der Logik aus `vorlage/index.html`: Änderungen an beiden Stellen machen. Referenzen erst zeigen, wenn ein echter Kunde zugestimmt hat.
- Eine Seite = Vorlage + Kundendatei (JSON) + Skript. Kundendaten und Fotos gehören nur ins **private** Repo `Website-Business`, nie hierher.
- Ab der Übergabe ist die `index.html` des Kunden die aktuelle Fassung (er ändert selbst mit `bearbeiten.html`). Für spätere Aufträge nie aus der alten Kundendatei neu bauen, sondern von seiner aktuellen `index.html` ausgehen.
- Auf `main` pushen ist für dieses Repo erlaubt (der Inhaber hat es ausdrücklich erlaubt). Keinen Pull Request anlegen, wenn nicht verlangt.
- **Alles, was der Inhaber verlangt, sofort auf `main` einbauen, testen und pushen, damit es auf der Live-Seite steht (keine Entwurfs-Zweige). Aber nur das, was er verlangt: Layout, Texte und Design nie von sich aus umbauen. Wünscht er nur neue Fotos, werden nur die Fotos getauscht.**

## Die 18 Punkte: für jede Website, die wir bauen (vom Inhaber festgelegt)
Jeder Punkt ist umgesetzt, der Prüfweg steht dahinter. **Bei jeder Änderung und jeder neuen Seite alle Tests laufen lassen** (Befehle unten) und nichts davon aufweichen.

| # | Punkt | Umsetzung / Prüfweg |
|---|---|---|
| 1 | Geheimnisse nicht im Seitencode | Es gibt keine Schlüssel, Passwörter oder Tokens in HTML/JS. Nie welche einbauen; Dienste mit Schlüssel nur über einen Server (nicht im Browser). Test scannt Demo und fertige Seite. Einzige Außenadresse: das Kontakt-Fenster (nur Demo/Vorschau) schickt über FormSubmit an die Polywerk-Mail. Die Mail steht im Code, ist aber kein Schlüssel. Besser: nach der Aktivierung bei FormSubmit die zufällige Kennung statt der Mail-Adresse eintragen (sie kommt per Mail, hier nicht verfügbar). |
| 2 | HTTPS erzwingen | `.htaccess` (nur fertige Seite) leitet auf https um, auch hinter Proxys (`X-Forwarded-Proto`). **Voraussetzung: Der Kunde aktiviert vorher das SSL-Zertifikat** (steht in der Anleitung). Auf einem echten Apache getestet (Weiterleitung, 404, Komprimierung, Zwischenspeicher, Header, und: fehlen Module, bleibt die Seite erreichbar). Die Demo liegt auf GitHub Pages, das erzwingt HTTPS selbst (Repo-Einstellung „Enforce HTTPS“, hier nicht prüfbar). |
| 3 | Cookie-Banner | **Bewusst keiner**, solange die Seite keine Cookies setzt, nichts speichert und nichts von Fremdservern lädt. Das belegt der Test (0 Cookies, 0 Speicher, 0 Fremdanfragen), Schriften und Fotos liegen lokal, Karte ist nur ein Link. Ein Banner auf einer cookiefreien Seite wäre überflüssig und schadet. **Sobald** etwas davon dazukommt (Karten-Einbettung, YouTube, Zähler mit Cookies, Google-Schriften): Banner mit echter Einwilligung bauen und den Dienst erst nach „Ja“ laden. |
| 4 | Meta-Titel und -Beschreibung | Aus der Kundendatei gebaut (`titel_zusatz`, `beschreibung`), das Skript warnt außerhalb 15–65 / 70–165 Zeichen. Auch Impressum, Datenschutz, 404 haben Titel/Beschreibung. |
| 5 | Vorschaubild beim Teilen | `bilder/vorschau.jpg` (1200×630) plus `og:`-Tags mit Größe, Alt-Text, `og:url`, `twitter:card`. Braucht `webadresse` (sonst Warnung im Bau). |
| 6 | Favicon | `favicon.ico` (16/32/48), `favicon.svg`, `apple-touch-icon.png`, automatisch aus Name und Farben der Seite. |
| 7 | sitemap.xml und robots.txt | Nur fertige Seite (mit `webadresse`). Demo/Vorschau sind per `noindex` gesperrt (Demo auf polywerk-websites.de/beispiel/, auch die Startseite ist noch gesperrt, Vorschauen unter /vorschau/). |
| 8 | Alt-Texte | Pflichtfelder `bilder.titelbild.alt` und `galerie[].alt`; das Skript warnt bei leer, Dateiname oder zu knapp. Test + axe prüfen jedes `<img>`. |
| 9 | Bilder komprimieren | Automatisch WebP (Qualität 82/86), Titelbild in 3 Größen, Galerie 4:5 auf 640 px. Warnung ab 200 KB, Test mit Grenze. |
| 10 | Ladezeit | Gemessen (Handy, „Slow 4G“, CPU 4× langsamer): erste Anzeige 0,5 s, größtes Element 2,2 s, keine Layout-Sprünge, 8 Anfragen, 423 KB. Test hält Budget (≤ 12 Anfragen, ≤ 500 KB, CLS < 0,1). `.htaccess` komprimiert und speichert Bilder/Schriften zwischen, die Seite selbst nicht. Alles inline, keine externen Skripte. |
| 11 | Farbkontrast | Skript prüft die Farbpalette (`farben`) und das Titelbild hinter der Überschrift (Näherung, Warnung unter 3,5:1). Die Vorlage dunkelt das Foto von unten **und von links** ab (gemessen: schlechtester Fall 3,3:1, vorher 2,5:1). Test misst echte Pixel bei 1280/1440/1920 px und Handy; axe-core prüft den Rest. |
| 12 | Handy-tauglich | Test bei 320/360/390/768 px: kein seitliches Scrollen, Tippflächen ≥ 44 px. Feste Anruf-Leiste unten. Seite nie seitlich verschiebbar (`overflow-x: clip`), Reiter brechen um statt zu wischen, Galerie zieht die Seite nicht mit. Demo: kleine Kontakt-Pille unten rechts (über der Anruf-Leiste), Hinweis-Fenster ganz unten, Kontakt-Blatt ohne Fokus-Rahmen (`tests/handy.test.js`). |
| 13 | Eigene 404-Seite | `404.html` im Stil der Seite, funktioniert auch unter tiefen Adressen (`<base>` mit `webadresse`); `.htaccess` nutzt sie; Test liefert sie mit Status 404 aus. |
| 14 | Kaputte Links beheben | Das Bau-Skript bricht ab, wenn ein interner Link, Anker, Bild oder eine Schrift fehlt. Test ruft zusätzlich jeden Link im Browser ab. Externe Adressen werden nicht geprüft. |
| 15 | Formular-Prüfung | Nur das Kontakt-Fenster der Demo/Vorschau hat ein Formular (fertige Seiten haben keins, nur Telefon/E-Mail): Pflichtfelder, gültige E-Mail oder Telefonnummer, Längenlimit. `bearbeiten.html` prüft alle Eingaben vor dem Speichern. |
| 16 | Spam-Schutz | Kontakt-Fenster: verstecktes Lockfeld (Bot-Treffer wird still verworfen), Zeitfalle (unter 3 Sekunden abgewiesen), Längenlimit; FormSubmit filtert zusätzlich. Neue Formulare brauchen mindestens dasselbe. |
| 17 | Besucher-Statistik | **Standardmäßig aus**: Ein Zähl-Dienst braucht ein Konto beim Anbieter, eine Anpassung der Datenschutzerklärung und je nach Dienst eine Einwilligung. Auf Wunsch: in der Kundendatei `statistik: {"script": "https://…", "attribute": {"data-domain": "…"}}` eintragen (nur cookiefreie Dienste wie GoatCounter oder Plausible). Das Skript warnt dann wegen der Datenschutzerklärung. Für die Demo fehlt nur noch ein Konto beim Anbieter und die Skript-Adresse. |
| 18 | Ein klarer Handlungsaufruf | Ein Hauptknopf im Startbereich und im Menü, derselbe, aber **nie zweimal auf einen Blick**: Der Menü-Knopf (PC) erscheint erst, wenn der Knopf im Startbereich weggescrollt ist (Anweisung des Inhabers, Test prüft es). Text: „Route“ (Standard) oder mit `hauptknopf: "anrufen"` „Jetzt anrufen“; `hauptknopf_text` ändert den Text. „Speisekarte“ ist nur der leise zweite Knopf. |

## Ruhiges Design (gegen „KI-Look“, Anweisung des Inhabers nach Prüfung mit der Vibe-Coded-Checkliste)
- **Ein Radius** (`--radius`, 6 px) für Knöpfe, Felder, Bilder, Fenster; nur Punkte und das Schließen-Kreuz sind rund. **Ein Schatten** (`--shadow`) für alles Schwebende.
- **Abstände nur im 4er/8er-Raster**, Schriftgrößen nur aus der Leiter (.75 / .875 / 1 / 1.125 / 1.25 / 1.5 / 2 rem plus die fließenden Überschriften). Normale Systemschrift für alles (keine Web-Schriften, Anweisung des Inhabers; Ausnahme: Polywerk-Startseite): schnell, nichts zu laden, kein KI-Look.
- **Keine** Glas-/Weichzeichner-Leisten (`backdrop-filter`), keine halbtransparenten Kopfzeilen, keine Hover-Zoom-/Wipp-/Feder-Effekte, keine Lila-Verläufe, Funkel- oder Emoji-Symbole, keine Floskel-Überschriften („Unsere Lieblinge“). Bewegung nur, wo sie etwas erklärt (Knopf im Menü, Anruf-Leiste, Hinweis).
- **Speisekarte: höchstens 3 Oberthemen** (Reiter, z. B. Essen, Kuchen, Getränke; Anweisung des Inhabers). Das Bau-Skript bricht bei mehr ab, das Bearbeiten-Werkzeug blendet „Kategorie hinzufügen“ bei 3 aus.
- Überschrift = ein konkreter Satz (`hero_titel`), nicht drei Schlagwörter. Keine toten Knöpfe: Alles Klickbare reagiert (in der Demo mit einem erklärenden Hinweis).
- Der Test `qualitaet.test.js` prüft Radius, Weichzeichner und Effekte.

## Tests (alle müssen „alles ok“ melden)
```bash
S=/pfad/zu/einem/ordner/mit/axe   # einmalig: npm install axe-core --prefix $S
NODE_PATH="$(npm root -g):$S/node_modules" node tests/qualitaet.test.js     # die 18 Punkte
node tests/tuerschild.test.js     # Öffnungszeiten, Feiertage, Zeitzonen
node tests/verhalten.test.js      # Start oben, Reiter, Scroll-Sperre, Kontakt-Fenster
node tests/handy.test.js          # Handy: Kontakt-Pille, Hinweis unten, Kontakt-Blatt, kein seitliches Verschieben
node tests/bearbeiten.test.js     # Bearbeiten-Werkzeug wie ein Kunde
```
- Ohne axe-core überspringt `qualitaet.test.js` nur die Barrierefreiheits-Prüfung und sagt es.
- `NODE_PATH` muss den globalen Playwright-Pfad mit enthalten (`npm root -g`), sonst findet Node Playwright nicht.
- Die Tests bauen kurzlebige Kundenseiten in `ausgabe/` und räumen sie wieder auf.
- Das Bau-Skript hat einen eingebauten Selbsttest, der bei jedem Bauen läuft.

## Beim Bauen einer Kundenseite (`--modus fertig`)
1. Warnungen des Skripts alle abarbeiten (Beispielwerte, Alt-Texte, Titelbild-Kontrast, `webadresse`, `hoster`).
2. Abnahme-Checkliste im privaten Repo durchgehen (inkl. Werkzeug-Test).
3. Zip kontrollieren: oben nur `ANLEITUNG.txt` und `bearbeiten.html`, im Ordner `hochladen/` die Website (`index.html`, `404.html`, `.htaccess`, Icons, `robots.txt`, `sitemap.xml`, `bilder/`).
4. Der Kunde muss **vor dem Hochladen HTTPS beim Anbieter aktivieren** (Punkt 2), sonst ist die Seite nach dem Hochladen der `.htaccess` nicht erreichbar.

## Bewusst offen / nicht geprüft
- Safari und echtes iPhone (getestet wurde in Chromium), Scroll-Sperre per Finger-Wischen.
- Startseite und Demo liegen auf https://polywerk-websites.de und /beispiel/ (GitHub Pages, eigene Domain bei Squarespace). Sie kann in dieser Umgebung nicht abgerufen werden.
- E-Mails immer in der Wir-Form („wir gestalten“, „bei uns“), weil wir von Polywerk sind. Nie „ich/mein/mir“.
- Rechtliches über Polywerk/den Inhaber wird nicht erwähnt oder abgefragt (Anweisung des Inhabers). Rechtliches für die Kunden (Impressum/Datenschutz der Café-Seite, Fragebogen Punkt 7) bleibt. E-Mails enden nur mit „Nicolas H.“.
