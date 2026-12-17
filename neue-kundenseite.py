#!/usr/bin/env python3
"""Baut aus einer Kundendatei (JSON) eine komplette Café-Website.

Aufruf (im Ordner dieser Datei):

  python3 neue-kundenseite.py kunden-beispiel.json --modus demo
      Baut die Demo neu (schreibt index.html, impressum.html, datenschutz.html in diesen Ordner).

  python3 neue-kundenseite.py pfad/zum-cafe.json --modus vorschau
      Baut eine Vorschau für das Café nach vorschau/<name>-<zufall>/ (mit Hinweis-Pille, nicht bei Google).

  python3 neue-kundenseite.py pfad/zum-cafe.json --modus fertig
      Baut die verkaufsfertige Seite nach ausgabe/<name>/ plus <name>.zip (ohne Demo-Teile, bei Google auffindbar).

Fotos: Liegen die Originale neben der Kundendatei im Ordner „fotos“ (oder wie unter bilder.ordner angegeben),
werden sie automatisch zugeschnitten, verkleinert und als WebP gespeichert.
"""
import argparse
import html
import json
import re
import secrets
import shutil
import sys
import unicodedata
import zipfile
from datetime import date
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import quote_plus, urlparse, unquote

HIER = Path(__file__).resolve().parent
VORLAGE = HIER / "vorlage"
DEMO_URL = "https://polywerk-websites.de/"
STANDARD_FARBEN = {
    "bg": "#f6f1e9", "paper": "#fbf7f1", "soft": "#ede4d6", "text": "#2a1d15",
    "muted": "#6b5c50", "line": "#e2d7c9", "akzent": "#4d6647", "akzent_hell": "#e1e6d8",
}
SEITEN = ["index.html", "impressum.html", "datenschutz.html", "404.html"]


# ---------------------------------------------------------------- kleine Helfer
def slug(text):
    """„Café & Bistro Größe“ → „cafe-bistro-groesse“ (für Ordnernamen und Reiter-IDs)."""
    text = text.lower()
    for alt, neu in (("ä", "ae"), ("ö", "oe"), ("ü", "ue"), ("ß", "ss"), ("é", "e"), ("è", "e"), ("à", "a")):
        text = text.replace(alt, neu)
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()  # restliche Akzente (ê, ô, ñ …) einfach weglassen
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-") or "cafe"


def tel_link(nummer):
    """„03327 / 123 456“ → „+493327123456“ (für den Anruf-Knopf)."""
    ziffern = re.sub(r"\D", "", nummer)
    return "+49" + ziffern[1:] if ziffern.startswith("0") else "+" + ziffern


def t(s):
    """Text für das HTML (zwischen Tags)."""
    return html.escape(str(s), quote=False)


def a(s):
    """Text für Attribute (zwischen Anführungszeichen)."""
    return html.escape(str(s), quote=True)


def luminanz(hexfarbe):
    r, g, b = (int(hexfarbe.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4))
    f = lambda v: v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)


def kontrast(f1, f2):
    hell, dunkel = sorted((luminanz(f1), luminanz(f2)), reverse=True)
    return (hell + 0.05) / (dunkel + 0.05)


def filtere(text, behalte):
    """Entfernt die Blöcke <!--[NAME]-->…<!--[/NAME]--> (bzw. /*[NAME]*/…) für Marker, die NICHT in `behalte` sind;
    bei behaltenen Markern werden nur die Markierungszeilen entfernt."""
    for name in ("PILLE", "DEMO"):
        block = re.compile(
            r"^[ \t]*(?:<!--|/\*)\[%s\](?:-->|\*/)[ \t]*\n(.*?)^[ \t]*(?:<!--|/\*)\[/%s\](?:-->|\*/)[ \t]*\n" % (name, name),
            re.S | re.M)
        text = block.sub((lambda m: m.group(1)) if name in behalte else "", text)
    return text


def fuelle(text, werte):
    """Ersetzt {{schluessel}} durch Werte. Ein unbekannter Schlüssel ist ein Fehler (kein stilles Weglassen)."""
    def ersatz(m):
        if m.group(1) not in werte:
            raise SystemExit(f"Fehler in der Vorlage: Platzhalter {{{{{m.group(1)}}}}} hat keinen Wert.")
        return werte[m.group(1)]
    return re.sub(r"\{\{(\w+)\}\}", ersatz, text)


# ---------------------------------------------------------------- Fotos
def _kante(werte):
    """`werte` = mittlere Helligkeit der Linien von außen nach innen. Sucht in den äußeren 15 % einen harten Sprung von dunkel
    nach hell (Rand eines Screenshots) und gibt zurück, wie viele Linien Rand abzuschneiden sind (0 = kein Rand)."""
    for i in range(1, max(2, int(len(werte) * 0.15))):
        if werte[i] - werte[i - 1] >= 45 and max(werte[:i]) < 80:
            return i + 3  # 3 Pixel Sicherheitsabstand nach innen
    return 0


def rand_entfernen(im):
    """Schneidet dunkle Ränder ab, wie sie bei Screenshots von KI-Bildern entstehen. Gibt (Bild, Hinweis oder None) zurück."""
    from PIL import Image
    grau = im.convert("L")
    w, h = im.size
    zeilen = list(grau.resize((1, h), Image.BOX).tobytes())
    spalten = list(grau.resize((w, 1), Image.BOX).tobytes())
    oben, unten = _kante(zeilen), _kante(zeilen[::-1])
    links, rechts = _kante(spalten), _kante(spalten[::-1])
    if not (oben or unten or links or rechts):
        return im, None
    return (im.crop((links, oben, w - rechts, h - unten)),
            f"Dunkler Rand erkannt und abgeschnitten (oben {oben}, unten {unten}, links {links}, rechts {rechts} px).")


def lade_foto(pfad, rand=True):
    """Öffnet ein Foto (richtig gedreht) und schneidet auf Wunsch dunkle Screenshot-Ränder ab. Gibt (Bild, Hinweis) zurück."""
    from PIL import Image, ImageOps
    im = ImageOps.exif_transpose(Image.open(pfad)).convert("RGB")
    return rand_entfernen(im) if rand else (im, None)


def mittig_zuschneiden(im, verhaeltnis):
    """Schneidet mittig auf Breite:Höhe = verhaeltnis zu."""
    w, h = im.size
    if w / h > verhaeltnis:
        neu = round(h * verhaeltnis); links = (w - neu) // 2
        return im.crop((links, 0, links + neu, h))
    neu = round(w / verhaeltnis); oben = (h - neu) // 2
    return im.crop((0, oben, w, oben + neu))


def verarbeite_fotos(c, json_ordner, ziel, meldungen):
    """Gibt zurück: {'hero': [(breite, höhe), ...], 'galerie': [(breite, höhe), ...], 'vorschau': bool}"""
    from PIL import Image
    b = c.get("bilder", {})
    info = {"hero": [], "galerie": [], "vorschau": False}
    ziel.mkdir(parents=True, exist_ok=True)

    if b.get("verarbeitet"):  # Bilder liegen schon fertig im Ordner „bilder“ (so ist die Demo aufgebaut)
        quelle = HIER / "bilder"
        for datei in sorted(quelle.glob("titelbild-*.webp"), key=lambda p: int(re.search(r"(\d+)", p.stem).group(1))):
            info["hero"].append(Image.open(datei).size)
            if quelle != ziel:
                shutil.copy2(datei, ziel / datei.name)
        for i in range(1, 4):
            d = quelle / f"galerie-{i}.webp"
            if d.exists():
                info["galerie"].append(Image.open(d).size)
                if quelle != ziel:
                    shutil.copy2(d, ziel / d.name)
        v = quelle / "vorschau.jpg"
        info["vorschau"] = v.exists()
        if v.exists() and quelle != ziel:
            shutil.copy2(v, ziel / v.name)
        return info

    ordner = json_ordner / b.get("ordner", "fotos")
    titel = b.get("titelbild", {})
    if not titel.get("datei"):
        meldungen.append("Kein Titelbild angegeben (bilder.titelbild.datei) – die Seite hat dann kein großes Foto.")
    else:
        quelle = ordner / titel["datei"]
        if not quelle.exists():
            raise SystemExit(f"Titelbild nicht gefunden: {quelle}")
        im, hinweis = lade_foto(quelle, b.get("rand_entfernen", True))
        if hinweis:
            meldungen.append(f"{titel['datei']}: {hinweis}")
        if im.width < 1200:
            meldungen.append(f"Titelbild ist nur {im.width} px breit (besser ab 1600 px) – es kann unscharf wirken.")
        breiten = sorted({w for w in (800, 1200, 1440) if w < im.width} | {min(im.width, 1440)})
        for w in breiten:
            h = round(im.height * w / im.width)
            im.resize((w, h), Image.LANCZOS).save(ziel / f"titelbild-{w}.webp", quality=82, method=6)
            info["hero"].append((w, h))
        if im.width >= 1200:  # Vorschaubild für WhatsApp/E-Mail, 1200×630
            r = mittig_zuschneiden(im, 1200 / 630).resize((1200, 630), Image.LANCZOS)
            r.save(ziel / "vorschau.jpg", quality=85, optimize=True, progressive=True)
            info["vorschau"] = True
    for i, g in enumerate(b.get("galerie", [])[:3], start=1):
        quelle = ordner / g["datei"]
        if not quelle.exists():
            raise SystemExit(f"Galerie-Foto nicht gefunden: {quelle}")
        im, hinweis = lade_foto(quelle, b.get("rand_entfernen", True))
        if hinweis:
            meldungen.append(f"{g['datei']}: {hinweis}")
        im = mittig_zuschneiden(im, 4 / 5)
        if im.width < 600:
            meldungen.append(f"Galerie-Foto {i} ist nur {im.width} px breit (besser ab 800 px) – es kann unscharf wirken.")
        w = min(im.width, 640)
        h = round(im.height * w / im.width)
        im.resize((w, h), Image.LANCZOS).save(ziel / f"galerie-{i}.webp", quality=86, method=6)
        info["galerie"].append((w, h))
    return info


# ---------------------------------------------------------------- Bausteine der Seite
def baue_hero_bild(c, info):
    hero = info["hero"]
    if not hero:
        return ""
    alt = a(c["bilder"].get("titelbild", {}).get("alt", f"Innenraum des {c['name']}"))
    src_w = max([w for w, _ in hero if w <= 1200] or [hero[0][0]])
    srcset = ", ".join(f"bilder/titelbild-{w}.webp {w}w" for w, _ in hero)
    w, h = hero[-1]
    return (f'<img class="hero-img" src="bilder/titelbild-{src_w}.webp"\n'
            f'    srcset="{srcset}"\n'
            f'    sizes="(min-width: 1000px) 100vw, max(100vw, 150vh)" width="{w}" height="{h}"\n'
            f'    alt="{alt}" fetchpriority="high">')


def baue_galerie(c, info):
    bilder = c.get("bilder", {}).get("galerie", [])
    figuren = ""
    for i, ((w, h), g) in enumerate(zip(info["galerie"], bilder), start=1):
        figuren += (f'  <figure><div class="frame"><img src="bilder/galerie-{i}.webp" width="{w}" height="{h}" '
                    f'alt="{a(g.get("alt", ""))}" loading="lazy"></div></figure>\n')
    if not figuren:
        return ""
    return ('<section class="gallery-sec"><div class="wrap gallery" role="region" aria-label="Bilder aus dem Café" tabindex="0">\n'
            + figuren + '</div></section>\n')


def baue_karte(c):
    kats = c["karte"]["kategorien"]
    ids = [slug(k["titel"]) for k in kats]
    if len(set(ids)) != len(ids):
        raise SystemExit("Zwei Teile der Speisekarte haben (fast) denselben Namen – bitte unterschiedlich benennen.")
    tabs = '  <div class="tabs" role="tablist" aria-label="Teile der Speisekarte">\n'
    panels = ""
    for k, i in zip(kats, ids):
        tabs += f'    <button type="button" role="tab" id="t-{i}" aria-controls="p-{i}">{t(k["titel"])}</button>\n'
        zus = f' <small>{t(k["zusatz"])}</small>' if k.get("zusatz") else ""
        panels += (f'  <div class="panel" id="p-{i}" role="tabpanel" aria-labelledby="t-{i}">\n'
                   f'    <h3 class="panel-title">{t(k["titel"])}{zus}</h3>\n    <ul class="dishes">\n')
        for g in k["gerichte"]:
            schild = f'<i class="tag">{t(g["schild"])}</i>' if g.get("schild") else ""
            beschr = f'<small>{t(g["beschreibung"])}</small>' if g.get("beschreibung") else ""
            panels += f'      <li><span>{t(g["name"])}{schild}</span><b>{t(g["preis"])}</b>{beschr}</li>\n'
        panels += "    </ul>\n  </div>\n"
    tabs += "  </div>\n"
    start = c["karte"].get("start")
    if start:
        for wer in ("vorher", "danach"):
            if slug(start[wer]) not in ids:
                raise SystemExit(f"karte.start.{wer}: „{start[wer]}“ ist kein Teil der Speisekarte.")
        js = f"now.getHours() < {int(start['bis_uhr'])} ? 't-{slug(start['vorher'])}' : 't-{slug(start['danach'])}'"
    else:
        js = f"'t-{ids[0]}'"
    return tabs + '  <div class="panels">\n' + panels + "  </div>\n", js


def baue_oeffnungszeiten(c):
    zeilen = ""
    for z in c["oeffnungszeiten"]:
        zeilen += f'        <tr data-days="{" ".join(str(n) for n in z["tage_nr"])}"><td>{t(z["tage"])}</td><td>{t(z["zeiten"])}</td></tr>\n'
    return zeilen


WOCHENTAGE = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"]  # 0 = So … 6 = Sa
MONATE = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"]


def ohne_uhr(zeit):
    """„18:30 – 21:00 Uhr“ → „18:30 – 21:00“ (das „Uhr“ setzt die Seite selbst dahinter)."""
    return re.sub(r"\s*Uhr\s*$", "", str(zeit or "").strip())


def sortiere_events(eintraege):
    """Termine mit Datum zuerst (nach Datum), danach die wöchentlichen (Mo … So). bearbeiten.html sortiert genauso."""
    return sorted(eintraege, key=lambda e: (0, e["datum"], 0) if e.get("datum") else (1, "", (e["wochentag"] + 6) % 7))


def baue_events(c):
    """Events-Bereich. Ohne Termine ist er unsichtbar (hidden), bleibt aber in der Datei,
    damit der Kunde später mit bearbeiten.html Termine eintragen kann."""
    ev = c.get("events") or {}
    eintraege = sortiere_events(ev.get("eintraege") or [])
    liste = ""
    for e in eintraege:
        zeit_roh = ohne_uhr(e.get("zeit"))
        zeit = f", {t(zeit_roh)} Uhr" if zeit_roh else ""
        dz = f' data-time="{a(zeit_roh)}"' if zeit_roh else ""
        schild = f'\n      <i class="tag">{t(e["schild"])}</i>' if e.get("schild") else ""
        text = f'<p class="ev-text">{t(e["text"])}</p>' if e.get("text") else ""
        if e.get("datum"):
            d = date.fromisoformat(e["datum"])
            wochentag = WOCHENTAGE[(d.weekday() + 1) % 7]
            kopf = f'    <li data-date="{e["datum"]}"{dz}>\n      <time class="ev-date" datetime="{e["datum"]}"><b>{d.day:02d}</b><span>{MONATE[d.month - 1]}</span></time>'
            wann = f"{wochentag}{zeit}"
        else:
            wochentag = WOCHENTAGE[e["wochentag"]]
            kopf = f'    <li data-weekday="{e["wochentag"]}"{dz}>\n      <span class="ev-date"><b>{wochentag[:2]}</b><span>jeden</span></span>'
            wann = f"Jeden {wochentag}{zeit}"
        liste += f'{kopf}\n      <div><h3>{t(e["titel"])}</h3><p class="ev-when">{wann}</p>{text}</div>{schild}\n    </li>\n'
    versteckt = "" if eintraege else " hidden"
    return (f'<section id="events"{versteckt}><div class="wrap">\n  <h2 class="head">{t(ev.get("titel", "Veranstaltungen"))}</h2>\n'
            f'  <ul class="events">\n{liste}  </ul>\n</div></section>\n')


def sterne_html(wert, beschriftung):
    """Sternreihe; halbe Werte runden auf (4,5 → 5), genau wie bearbeiten.html."""
    n = max(0, min(5, int(float(wert) + 0.5)))
    return (f'<div class="stars" role="img" aria-label="{beschriftung} von 5 Sternen">' + "★" * n
            + '<span class="off">' + "★" * (5 - n) + "</span></div>")


def baue_bewertungen(c):
    """Bewertungs-Bereich (Durchschnitt + bis zu 3 Karten). Ohne Bewertungen ist er unsichtbar (hidden), bleibt aber
    in der Datei, damit der Kunde ihn später mit bearbeiten.html füllen kann.
    Bei echten Cafés nur Bewertungen eintragen, die wörtlich im Google-Profil stehen."""
    b = c.get("bewertungen") or {}
    eintraege = b.get("eintraege") or []
    titel = t(b.get("titel", "Bewertungen"))
    if not eintraege:
        return f'<section id="bewertungen" hidden><div class="wrap">\n  <h2 class="head">{titel}</h2>\n</div></section>\n'
    note = f'{float(b["durchschnitt"]):.1f}'.replace(".", ",")
    anzahl = int(b["anzahl"])
    anzahl_text = f"{anzahl:,}".replace(",", ".") + (" Bewertung" if anzahl == 1 else " Bewertungen") + " auf Google"
    karten = ""
    for e in eintraege:
        n = int(float(e["sterne"]) + 0.5)
        wann = f" <span>{t(e['wann'])}</span>" if e.get("wann") else ""
        karten += (f'    <figure>\n      {sterne_html(n, n)}\n      <blockquote>„{t(e["text"])}“</blockquote>\n'
                   f'      <figcaption>{t(e["name"])}{wann}</figcaption>\n    </figure>\n')
    link = (f'  <a class="reviews-more" href="{a(c["bewertungslink_profil"])}" target="_blank" rel="noopener">Alle Bewertungen auf Google →</a>\n'
            if c.get("bewertungslink_profil") else "")
    return (f'<section id="bewertungen"><div class="wrap">\n  <h2 class="head">{titel}</h2>\n'
            f'  <div class="rating"><span class="rating-num">{note}</span><div>{sterne_html(b["durchschnitt"], note)}'
            f'<p>{anzahl_text}</p></div></div>\n'
            f'  <div class="reviews">\n{karten}  </div>\n{link}</div></section>\n')


def baue_jsonld(c, telefon_link, web="", bild=False):
    d = {"@context": "https://schema.org", "@type": "CafeOrCoffeeShop", "name": c["name"], "telephone": telefon_link, "email": c["email"],
         "address": {"@type": "PostalAddress", "streetAddress": c["strasse"], "postalCode": c["plz"], "addressLocality": c["ort"], "addressCountry": "DE"},
         "servesCuisine": ", ".join(c.get("schlagworte", c.get("hero_woerter", []))), "openingHoursSpecification": []}
    if web:
        d["url"] = web
        if bild:
            d["image"] = web + "bilder/vorschau.jpg"
    return json.dumps(d, ensure_ascii=False).replace("</", "<\\/")


# ---------------------------------------------------------------- Prüfungen
def hero_titel(c):
    """Große Überschrift: eigener Satz (`hero_titel`) oder die Wörter als ruhige Aufzählung („Frühstück, Kuchen & Kaffee“)."""
    if c.get("hero_titel"):
        return t(c["hero_titel"])
    w = [t(x) for x in c["hero_woerter"]]
    return w[0] if len(w) == 1 else ", ".join(w[:-1]) + " &amp; " + w[-1]


PFLICHT = ["name", "strasse", "plz", "ort", "telefon", "email", "oeffnungszeiten", "karte", "ueber_uns", "hero_woerter"]


def pruefe_daten(c, modus):
    fehlt = [k for k in PFLICHT if not c.get(k)]
    if fehlt:
        raise SystemExit("In der Kundendatei fehlt: " + ", ".join(fehlt))
    for z in c["oeffnungszeiten"]:
        if not re.search(r"\d{1,2}:\d{2}\D+\d{1,2}:\d{2}", z["zeiten"]) and not z["zeiten"].strip():
            raise SystemExit(f"Öffnungszeit „{z['tage']}“ ist leer.")
        if not all(isinstance(n, int) and 0 <= n <= 6 for n in z["tage_nr"]):
            raise SystemExit(f"tage_nr bei „{z['tage']}“ muss aus Zahlen 0 (So) bis 6 (Sa) bestehen.")
    for e in (c.get("events") or {}).get("eintraege", []):
        if not e.get("titel"):
            raise SystemExit("Ein Event hat keinen Titel.")
        if bool(e.get("datum")) == (e.get("wochentag") is not None):
            raise SystemExit(f"Event „{e['titel']}“: entweder `datum` (JJJJ-MM-TT) ODER `wochentag` (0 = So … 6 = Sa) angeben.")
        try:
            if e.get("datum"):
                date.fromisoformat(e["datum"])
            elif not 0 <= e["wochentag"] <= 6:
                raise ValueError
        except ValueError:
            raise SystemExit(f"Event „{e['titel']}“: ungültiges Datum oder ungültiger Wochentag.")
    b = c.get("bewertungen")
    if b:
        if not b.get("eintraege") or len(b["eintraege"]) > 3:
            raise SystemExit("bewertungen.eintraege: 1 bis 3 Bewertungen angeben.")
        for e in b["eintraege"]:
            if not all(e.get(k) for k in ("name", "text", "sterne")) or not 1 <= float(e["sterne"]) <= 5:
                raise SystemExit("Jede Bewertung braucht name, text und sterne (1 bis 5).")
        try:
            ok = 1 <= float(b["durchschnitt"]) <= 5 and int(b["anzahl"]) >= 1
        except (KeyError, TypeError, ValueError):
            ok = False
        if not ok:
            raise SystemExit("bewertungen: durchschnitt (1 bis 5, z. B. 4.8) und anzahl (ganze Zahl, z. B. 214) angeben.")
        if c.get("bewertungslink_profil") and not str(c["bewertungslink_profil"]).startswith("https://"):
            raise SystemExit("bewertungslink_profil muss mit https:// beginnen.")
    if c.get("hauptknopf", "route") not in ("route", "anrufen"):
        raise SystemExit("hauptknopf muss „route“ (Standard) oder „anrufen“ sein.")
    st = c.get("statistik")
    if st:
        if not str(st.get("script", "")).startswith("https://"):
            raise SystemExit("statistik.script muss die https://-Adresse des Zähl-Skripts sein.")
        if not all(re.fullmatch(r"data-[a-z0-9-]+", k) for k in (st.get("attribute") or {})):
            raise SystemExit("statistik.attribute: nur Namen wie data-domain erlaubt.")
    if len(c["karte"].get("kategorien", [])) > 3:
        raise SystemExit("karte.kategorien: höchstens 3 Oberthemen (z. B. Essen, Kuchen, Getränke), sonst wird die Speisekarte unübersichtlich.")
    if len(c["hero_woerter"]) > 4:
        raise SystemExit("hero_woerter: höchstens 4 Wörter – der erste Eindruck soll kurz bleiben.")


def sammle_warnungen(c, modus):
    w = []
    if modus != "demo":
        verdacht = re.compile(r"Muster|DEIN-CODE|\.example|\[.*\]|\b12345\b|0123 ?/ ?45678|Lorem", re.I)
        for pfad, wert in durchlaufe(c):
            if verdacht.search(str(wert)) and pfad not in ("_hinweis",):
                w.append(f"Sieht nach Beispielwert aus: {pfad} = „{wert}“")
    if c.get("statistik"):
        w.append("Besucher-Statistik ist aktiv: Datenschutzerklärung um den Dienst ergänzen. Setzt der Dienst Cookies oder erfasst er "
                 "personenbezogene Daten, braucht es vorher eine Einwilligung (Cookie-Hinweis). Cookiefreie Dienste wie GoatCounter oder Plausible brauchen meist keinen.")
    if modus != "demo" and c.get("bewertungen"):
        w.append("Bewertungen: nur echte Texte aus dem Google-Profil des Cafés, wörtlich übernommen. Nichts erfinden oder umschreiben.")
    if modus == "fertig":
        if not c.get("inhaber"):
            w.append("Für das Impressum fehlt „inhaber“ (z. B. „Inhaber: Max Mustermann“).")
        if not c.get("hoster"):
            w.append("„hoster“ fehlt – in der Datenschutzerklärung steht dann ein Platzhalter.")
        if not c.get("webadresse"):
            w.append("„webadresse“ fehlt – ohne sie gibt es keine Bildvorschau beim Teilen (WhatsApp, E-Mail), keine sitemap.xml, "
                     "keinen Link zum Bearbeiten-Werkzeug in der Anleitung und die 404-Seite sieht auf Unterseiten ohne Layout aus.")
        w.append("Impressum und Datenschutz sind Vorlagen aus den Kundendaten: bitte prüfen lassen (z. B. mit einem Generator).")
    f = {**STANDARD_FARBEN, **c.get("farben", {})}
    for name, vordergrund, grund, minimum in [
        ("Text auf Hintergrund", f["text"], f["bg"], 7), ("Grauer Text auf Hintergrund", f["muted"], f["bg"], 4.5),
        ("Grauer Text auf Abschnitt", f["muted"], f["soft"], 4.5), ("Akzent auf Hintergrund", f["akzent"], f["bg"], 4.5),
        ("Akzent auf Abschnitt", f["akzent"], f["soft"], 4.5), ("Akzent auf Schild", f["akzent"], f["akzent_hell"], 4.5),
        ("Knopf (Hintergrund auf Text)", f["bg"], f["text"], 4.5)]:
        if kontrast(vordergrund, grund) < minimum:
            w.append(f"Farbkontrast zu schwach: {name} {kontrast(vordergrund, grund):.1f}:1 (nötig {minimum}:1)")
    return w


def durchlaufe(obj, pfad=""):
    if isinstance(obj, dict):
        for k, v in obj.items():
            yield from durchlaufe(v, f"{pfad}.{k}" if pfad else k)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            yield from durchlaufe(v, f"{pfad}[{i}]")
    elif isinstance(obj, str):
        yield pfad, obj


# ---------------------------------------------------------------- Qualität: Icons, Auffindbarkeit, Server-Datei, Prüfungen
ICON_SCHRIFTEN = [  # erste vorhandene Serifenschrift wird für das Icon-Bild (PNG/ICO) genutzt
    "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
    "/usr/share/fonts/truetype/freefont/FreeSerif.ttf", "/System/Library/Fonts/Supplemental/Georgia.ttf", "C:/Windows/Fonts/georgia.ttf"]
FAVICON_LINKS = ('<link rel="icon" href="favicon.ico" sizes="48x48">\n<link rel="icon" href="favicon.svg" type="image/svg+xml" sizes="any">\n'
                 '<link rel="apple-touch-icon" href="apple-touch-icon.png">\n')


def icon_buchstabe(name):
    """Erster Buchstabe oder erste Ziffer des Namens (für das Icon)."""
    m = re.search(r"[A-Za-zÄÖÜäöüÉéÈèÀà0-9]", name)
    return (m.group(0) if m else "C").upper()


def zeichne_icon(buchstabe, dunkel, hell, groesse, rund):
    """Quadratisches Icon mit Buchstabe, mittig nach der echten Glyphen-Größe (nicht nach der Schrift-Metrik)."""
    from PIL import Image, ImageChops, ImageDraw, ImageFont
    s = groesse * 4
    schrift = None
    for pfad in ICON_SCHRIFTEN:
        if Path(pfad).exists():
            schrift = ImageFont.truetype(pfad, int(s * 0.66))
            break
    if schrift is None:
        schrift = ImageFont.load_default(int(s * 0.66))
    maske = Image.new("L", (s, s), 0)
    ImageDraw.Draw(maske).text((s // 2, s // 2), buchstabe, font=schrift, fill=255, anchor="mm")
    box = maske.getbbox()
    if box:
        maske = ImageChops.offset(maske, s // 2 - (box[0] + box[2]) // 2, s // 2 - (box[1] + box[3]) // 2)
    grund = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    if rund:
        ImageDraw.Draw(grund).rounded_rectangle((0, 0, s - 1, s - 1), radius=int(s * 0.25), fill=dunkel)
    else:
        ImageDraw.Draw(grund).rectangle((0, 0, s, s), fill=dunkel)
    grund.paste(Image.new("RGBA", (s, s), hell), (0, 0), maske)
    return grund.resize((groesse, groesse), Image.LANCZOS)


def schreibe_icons(c, farben, ziel):
    """Schreibt favicon.ico (16/32/48), favicon.svg und apple-touch-icon.png (iPhone-Startbildschirm) in den Zielordner."""
    b = icon_buchstabe(c["name"])
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="{farben["text"]}"/>'
           f'<text x="16" y="23" font-family="Georgia,\'Times New Roman\',serif" font-size="20" fill="{farben["bg"]}" text-anchor="middle">{t(b)}</text></svg>\n')
    (ziel / "favicon.svg").write_text(svg, encoding="utf-8")
    zeichne_icon(b, farben["text"], farben["bg"], 48, True).save(ziel / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    zeichne_icon(b, farben["text"], farben["bg"], 180, False).convert("RGB").save(ziel / "apple-touch-icon.png", optimize=True)


def web_mit_slash(web):
    return web if not web or web.endswith("/") else web + "/"


def schreibe_suchmaschinen_dateien(c, modus, web, ziel):
    """robots.txt + sitemap.xml – nur für die fertige Kundenseite. Demo und Vorschau liegen in einem Unterordner (robots.txt gilt dort
    nicht) und sind über das noindex-Meta-Tag gesperrt."""
    if modus != "fertig":
        return
    zeilen = ["User-agent: *", "Allow: /"]
    if web:
        zeilen.append(f"Sitemap: {web}sitemap.xml")
        urls = "".join(f"  <url><loc>{html.escape(web + seite)}</loc></url>\n" for seite in ("", "impressum.html", "datenschutz.html"))
        (ziel / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls + "</urlset>\n", encoding="utf-8")
    (ziel / "robots.txt").write_text("\n".join(zeilen) + "\n", encoding="utf-8")


def htaccess_text(web):
    """Datei für Apache-Webspace (fast alle Anbieter): HTTPS erzwingen, eigene 404-Seite, Komprimierung, Zwischenspeicher, Sicherheits-Header.
    Alles in <IfModule>-Blöcken: fehlt dem Server ein Modul, wird der Block ignoriert statt die Seite lahmzulegen."""
    pfad = urlparse(web).path if web else "/"
    pfad = pfad if pfad.endswith("/") else pfad + "/"
    return f"""# Von Polywerk erzeugt. Diese Datei gehört in denselben Ordner wie index.html.
# VORAUSSETZUNG für die erste Regel: im Kundenbereich des Webspace-Anbieters ist ein SSL-Zertifikat (HTTPS) aktiv.
# Testen Sie vor dem Hochladen, dass Ihre Adresse mit https:// im Browser funktioniert.

# 1) Immer HTTPS: Wer http:// eingibt, wird automatisch auf https:// umgeleitet.
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteCond %{{HTTPS}} !=on
  RewriteCond %{{HTTP:X-Forwarded-Proto}} !https
  RewriteRule ^ https://%{{HTTP_HOST}}%{{REQUEST_URI}} [L,R=301]
</IfModule>

# 2) Eigene Fehlerseite statt der grauen Standardseite
ErrorDocument 404 {pfad}404.html

# Startseite ist index.html, auch wenn noch Dateien einer alten Website (z. B. WordPress, index.php) daliegen
DirectoryIndex index.html

# 3) Schneller laden: Text-Dateien komprimieren
<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/plain text/css text/xml application/xml application/json image/svg+xml
</IfModule>

# 4) Schneller laden: Bilder und Schriften beim Besucher zwischenspeichern. Die Seite selbst nicht,
#    damit Änderungen (z. B. neue Öffnungszeiten) sofort sichtbar sind.
<IfModule mod_expires.c>
  ExpiresActive On
  ExpiresByType text/html "access plus 0 seconds"
  ExpiresByType image/webp "access plus 1 month"
  ExpiresByType image/jpeg "access plus 1 month"
  ExpiresByType image/png "access plus 1 month"
  ExpiresByType image/svg+xml "access plus 1 month"
  ExpiresByType image/x-icon "access plus 1 month"
  ExpiresByType image/vnd.microsoft.icon "access plus 1 month"
  ExpiresByType font/woff2 "access plus 1 year"
</IfModule>

# 5) Grundlegende Sicherheits-Header
<IfModule mod_headers.c>
  Header always set X-Content-Type-Options "nosniff"
  Header always set X-Frame-Options "SAMEORIGIN"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
  Header always set Permissions-Policy "camera=(), microphone=(), geolocation=()"
</IfModule>
"""


class _LinkSammler(HTMLParser):
    """Sammelt Links, Bilder, Skripte, Schriften (auch aus CSS) und alle Anker-IDs einer Seite."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ziele, self.ids, self._style = [], set(), False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "style":
            self._style = True
        if a.get("id"):
            self.ids.add(a["id"])
        if tag == "a" and a.get("name"):
            self.ids.add(a["name"])
        if tag != "base":
            for k in ("href", "src", "poster", "action"):
                if a.get(k):
                    self.ziele.append(a[k])
        for k in ("srcset", "imagesrcset"):
            for kandidat in (a.get(k) or "").split(","):
                if kandidat.strip():
                    self.ziele.append(kandidat.strip().split()[0])

    def handle_endtag(self, tag):
        if tag == "style":
            self._style = False

    def handle_data(self, data):
        if self._style:
            self.ziele += [m for m in re.findall(r"url\(\s*[\"']?([^\"')]+)", data)]


def pruefe_links(ordner, seiten):
    """Prüft, dass jeder interne Link, jedes Bild, jede Schrift und jeder Anker (#…) wirklich existiert. Gibt Fehlermeldungen zurück.
    Externe Adressen (https://…), mailto:, tel: und data: werden nicht geprüft."""
    ordner = ordner.resolve()
    sammlung = {}
    for seite in seiten:
        parser = _LinkSammler()
        parser.feed((ordner / seite).read_text(encoding="utf-8"))
        sammlung[seite] = parser
    fehler = []
    for seite, parser in sammlung.items():
        for ziel in parser.ziele:
            if not ziel or ziel == "#" or ziel.startswith("//") or re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", ziel):
                continue
            pfad, _, anker = ziel.partition("#")
            pfad = unquote(pfad.partition("?")[0])
            datei = ((ordner / seite).parent / pfad).resolve() if pfad else ordner / seite
            if pfad and not datei.exists():
                fehler.append(f"{seite}: „{ziel}“ führt ins Leere (Datei fehlt).")
            elif anker:
                name = (datei.relative_to(ordner).as_posix() if datei.is_relative_to(ordner) else None) if pfad else seite
                ids = sammlung[name].ids if name in sammlung else None
                if ids is not None and anker not in ids:
                    fehler.append(f"{seite}: „{ziel}“ – den Anker „{anker}“ gibt es auf der Zielseite nicht.")
    return fehler


def pruefe_titelbild_kontrast(pfad):
    """Näherung: Wie gut ist die helle Überschrift auf dem Titelbild lesbar? Legt dieselben Abdunklungs-Verläufe über das Foto,
    die die Seite per CSS zeichnet, und misst den Kontrast der hellen Schrift zu den hellsten 2 % der Pixel im Textbereich.
    Gibt das Kontrastverhältnis zurück (nötig für große Schrift: 3)."""
    from PIL import Image
    im = Image.open(pfad).convert("RGB")
    im.thumbnail((160, 160))
    w, h = im.size
    px = im.load()
    werte = []
    for y in range(int(h * 0.25), int(h * 0.92)):
        von_unten = 1 - y / h
        a_unten = (0.84 + (0.58 - 0.84) * von_unten / 0.34 if von_unten < 0.34 else 0.58 + (0.18 - 0.58) * (von_unten - 0.34) / 0.30 if von_unten < 0.64
                   else 0.18 * (1 - (von_unten - 0.64) / 0.22) if von_unten < 0.86 else 0.0)
        for x in range(int(w * 0.05), int(w * 0.70)):
            a_links = 0.38 * (1 - (x / w) / 0.62) if x / w < 0.62 else 0.0
            alpha = 1 - (1 - a_unten) * (1 - a_links)
            r, g, b = px[x, y]
            werte.append(luminanz("#%02x%02x%02x" % tuple(round(k * (1 - alpha) + d * alpha) for k, d in zip((r, g, b), (30, 20, 13)))))
    werte.sort()
    hell = werte[min(len(werte) - 1, int(len(werte) * 0.98))]
    return (luminanz("#f6f1e9") + 0.05) / (hell + 0.05)


def pruefe_bilder(c, ziel, meldungen):
    """Alt-Texte, Dateigrößen und Lesbarkeit der Überschrift auf dem Titelbild."""
    b = c.get("bilder", {})
    beschreibungen = [("Titelbild", b.get("titelbild", {}).get("alt"))] + [(f"Galerie-Foto {i}", g.get("alt")) for i, g in enumerate(b.get("galerie", [])[:3], 1)]
    for name, alt in beschreibungen:
        alt = (alt or "").strip()
        if not alt:
            meldungen.append(f"{name}: Alt-Text fehlt (beschreibt das Foto für Sehbehinderte und Google, z. B. „Heller Gastraum mit Holztischen“).")
        elif re.search(r"\.(jpe?g|png|webp)$", alt, re.I) or len(alt) < 8:
            meldungen.append(f"{name}: Alt-Text „{alt}“ ist zu knapp oder ein Dateiname. Besser ein Satz, der das Foto beschreibt.")
    for datei in sorted(list(ziel.glob("*.webp")) + list(ziel.glob("*.jpg"))):
        if datei.stat().st_size > 200 * 1024:
            meldungen.append(f"{datei.name} ist {datei.stat().st_size // 1024} KB groß (über 200 KB) – die Seite lädt dadurch langsamer. Kleineres oder weniger detailreiches Foto wählen.")
    titel = sorted(ziel.glob("titelbild-*.webp"), key=lambda p: int(re.search(r"(\d+)", p.stem).group(1)))
    if titel:
        k = pruefe_titelbild_kontrast(titel[0])
        if k < 3.5:  # Näherung rechnet mit Sicherheitsabstand: die echte Seite braucht mindestens 3:1
            meldungen.append(f"Titelbild: hinter der Überschrift stellenweise zu hell (Kontrast ca. {k:.1f}:1, nötig 3:1, geprüft ab 3,5). Ein dunkleres Foto oder einen anderen Ausschnitt wählen.")


def pruefe_seo_texte(seitentitel, beschreibung, meldungen):
    if not 15 <= len(seitentitel) <= 65:
        meldungen.append(f"Seitentitel hat {len(seitentitel)} Zeichen (ideal 15 bis 65, sonst schneidet Google ihn ab): „{seitentitel}“")
    if not 70 <= len(beschreibung) <= 165:
        meldungen.append(f"Beschreibung für Google hat {len(beschreibung)} Zeichen (ideal 70 bis 165). Feld „beschreibung“ in der Kundendatei anpassen.")


def statistik_tag(c):
    """Optionales, cookiefreies Besucher-Zählen (z. B. GoatCounter, Plausible): nur wenn `statistik` in der Kundendatei steht."""
    st = c.get("statistik")
    if not st:
        return ""
    attribute = "".join(f' {k}="{a(v)}"' for k, v in (st.get("attribute") or {}).items())
    return f'<script defer src="{a(st["script"])}"{attribute}></script>\n'


def hauptknopf(c, maps, tel):
    """Der EINE klare Handlungsaufruf: Route planen (Standard) oder Anrufen."""
    art = c.get("hauptknopf", "route")
    if art == "anrufen":
        return "tel:" + tel, "", t(c.get("hauptknopf_text", "Jetzt anrufen"))
    return maps, ' target="_blank" rel="noopener"', t(c.get("hauptknopf_text", "Route planen"))



# ---------------------------------------------------------------- Bauen
def baue(c, modus, json_ordner, ausgabe):
    behalte = {"demo": {"PILLE", "DEMO"}, "vorschau": {"PILLE"}, "fertig": set()}[modus]
    meldungen = []
    info = verarbeite_fotos(c, json_ordner, ausgabe / "bilder" if modus != "demo" else HIER / "bilder", meldungen)

    farben = {**STANDARD_FARBEN, **c.get("farben", {})}
    karte_html, karte_js = baue_karte(c)
    name = c["name"]
    tl = tel_link(c["telefon"])
    maps = "https://maps.google.com/?q=" + quote_plus(f'{c["strasse"]} {c["ort"]}')
    web = c.get("webadresse", "")
    if modus == "vorschau":
        web = DEMO_URL + f"vorschau/{ausgabe.name}/"
    if web and not web.endswith("/"):
        web += "/"
    zusatz = c.get("titel_zusatz") or " & ".join(c["hero_woerter"][:2])
    beschr = c.get("beschreibung") or f"{name} in {c['ort']}: {', '.join(c['hero_woerter'])}."
    hinweis = c.get("hinweis")
    hinweis_html = ""
    if hinweis:
        bis = f' data-until="{a(hinweis["bis"])}"' if hinweis.get("bis") else ""
        hinweis_html = (f'      <!-- Kurzer Hinweis (Urlaub, Aktion): verschwindet nach dem Datum in data-until von selbst -->\n'
                        f'      <p class="notice"{bis}>{t(hinweis["text"])}</p>\n')
    bewertung = c.get("bewertungslink", "")
    bewertung_html = (f'      <p><a href="{a(bewertung)}" target="_blank" rel="noopener">Bei Google bewerten</a></p>\n'
                      if bewertung else "")
    bild_alt = a(c.get("bilder", {}).get("titelbild", {}).get("alt", f"Innenraum des {name}"))
    og_bild = (f'<meta property="og:image" content="{a(web)}bilder/vorschau.jpg">\n<meta property="og:image:width" content="1200">\n'
               f'<meta property="og:image:height" content="630">\n<meta property="og:image:alt" content="{bild_alt}">\n'
               if web and info["vorschau"] else "")
    noindex = modus in ("demo", "vorschau")
    hoster = c.get("hoster")
    if modus == "fertig":
        hoster_satz = f"Diese Website wird bei {t(hoster)} gehostet." if hoster else "Hosting-Anbieter: [bitte eintragen]"
    else:
        hoster_satz = "Diese Musterseite liegt bei GitHub Pages (GitHub Inc., USA)."
    rechtsform = f" {c['rechtsform']}" if c.get("rechtsform") else ""
    ust = (f'\n  <h2>Umsatzsteuer-ID</h2>\n  <p>Umsatzsteuer-Identifikationsnummer gemäß § 27a UStG: {t(c["ust_id"])}</p>\n'
           if c.get("ust_id") else "")
    cta_href, cta_attr, cta_text = hauptknopf(c, maps, tl)
    seitentitel = f"{name} – {zusatz} in {c['ort']}"
    pruefe_seo_texte(seitentitel, c.get("beschreibung") or beschr, meldungen)

    werte = {
        "seitentitel": t(f"{name} – {zusatz} in {c['ort']}"), "beschreibung": a(beschr), "og_beschreibung": a(c.get("og_beschreibung", beschr)),
        "farbe_bg": farben["bg"], "farbe_paper": farben["paper"], "farbe_soft": farben["soft"], "farbe_text": farben["text"],
        "farbe_muted": farben["muted"], "farbe_line": farben["line"], "farbe_akzent": farben["akzent"], "farbe_akzent_hell": farben["akzent_hell"],
        "robots_meta": ('<!-- Demo/Vorschau nicht bei Google zeigen -->\n<meta name="robots" content="noindex, nofollow">\n' if noindex else ""),
        "robots_meta_einfach": ('<meta name="robots" content="noindex">' if noindex else ""),
        "og_bild_meta": og_bild, "favicon_links": FAVICON_LINKS, "statistik_tag": statistik_tag(c),
        "base_tag": f'<base href="{a(web)}">\n' if web else "",
        "cta_href": a(cta_href), "cta_attr": cta_attr, "cta_text": cta_text,
        "fonts": "../../fonts/" if modus == "vorschau" else "fonts/", "jsonld": baue_jsonld(c, tl, web, info["vorschau"]),
        "name": t(name), "name_rechtsform": t(name + rechtsform), "inhaber": t(c.get("inhaber", "[Inhaber eintragen]")),
        "strasse": t(c["strasse"]), "plz": t(c["plz"]), "ort": t(c["ort"]), "telefon": t(c["telefon"]), "telefon_link": tl, "email": t(c["email"]),
        "maps_url": maps, "hero_bild": baue_hero_bild(c, info), "hero_h1": hero_titel(c), "hero_text": (f'    <p class="hero-sub">{t(c["hero_text"])}</p>\n' if c.get("hero_text") else ""),
        "karte_titel": t(c["karte"].get("titel", "Speisekarte")), "menu_html": karte_html, "karte_start_js": karte_js,
        "galerie_sektion": baue_galerie(c, info), "events_sektion": baue_events(c), "bewertungen_sektion": baue_bewertungen(c), "ueber_aussage": t(c["ueber_uns"]["aussage"]), "ueber_text": t(c["ueber_uns"]["text"]),
        "oeffnungszeilen": baue_oeffnungszeiten(c), "schliesstage": " ".join(c.get("schliesstage", [])),
        "hinweis_block": hinweis_html, "bewertung_block": bewertung_html,
        "events_nav": "" if (c.get("events") or {}).get("eintraege") else " hidden",
        "bewertungen_nav": "" if (c.get("bewertungen") or {}).get("eintraege") else " hidden",
        "kontakt_text": t(c.get("kontakt_text", "Fragen, Feiern oder Kuchen vorbestellen? Ruf kurz an oder schreib uns.")),
        "polywerk_link": ('<a href="mailto:nicolas@polywerk-websites.de">Website von Polywerk</a>' if c.get("polywerk_hinweis", True) else ""),
        "ust_block": ust, "hoster_satz": hoster_satz,
    }
    ausgabe.mkdir(parents=True, exist_ok=True)
    for seite in SEITEN:
        quelle = (VORLAGE / seite).read_text(encoding="utf-8")
        adresse = web + ("" if seite == "index.html" else seite)
        canonical = (f'<link rel="canonical" href="{a(adresse)}">\n' if web and not noindex else "") \
            + (f'<meta property="og:url" content="{a(adresse)}">\n' if web and seite == "index.html" else "")
        (ausgabe / seite).write_text(fuelle(filtere(quelle, behalte), {**werte, "canonical_meta": canonical}), encoding="utf-8")
    shutil.copy2(VORLAGE / "bearbeiten.html", ausgabe / "bearbeiten.html")  # Werkzeug, mit dem der Kunde selbst ändert
    if modus == "fertig" and (HIER / "fonts").is_dir() and not (ausgabe / "fonts").exists():
        shutil.copytree(HIER / "fonts", ausgabe / "fonts")
    schreibe_icons(c, farben, ausgabe)
    schreibe_suchmaschinen_dateien(c, modus, web, ausgabe)
    if modus == "fertig":
        (ausgabe / ".htaccess").write_text(htaccess_text(web), encoding="utf-8")
    pruefe_bilder(c, ausgabe / "bilder", meldungen)
    kaputt = pruefe_links(ausgabe, SEITEN + ["bearbeiten.html"])
    if kaputt:
        raise SystemExit("Kaputte Links gefunden, bitte beheben:\n  " + "\n  ".join(kaputt))
    return meldungen


def schreibe_uebergabe(c, ausgabe):
    text = (VORLAGE / "uebergabe.txt").read_text(encoding="utf-8")
    web = c.get("webadresse", "")
    link = (web if web.endswith("/") else web + "/") + "bearbeiten.html" if web else "Ihre Adresse mit /bearbeiten.html dahinter, z. B. www.ihr-cafe.de/bearbeiten.html"
    text = text.replace("{{name}}", c["name"]).replace("{{bearbeiten_link}}", link)
    (ausgabe / "LIESMICH-UEBERGABE.txt").write_text(text, encoding="utf-8")
    zip_pfad = ausgabe.parent / f"{ausgabe.name}.zip"
    with zipfile.ZipFile(zip_pfad, "w", zipfile.ZIP_DEFLATED) as z:  # Dateien liegen direkt im Zip-Stamm (kein Extra-Ordner)
        for datei in sorted(ausgabe.rglob("*")):
            if datei.is_file():
                z.write(datei, datei.relative_to(ausgabe))
    return zip_pfad


def selbsttest():
    assert slug("Café & Bistro Größe!") == "cafe-bistro-groesse" and slug("Crêperie zum dicken Engel") == "creperie-zum-dicken-engel"
    assert tel_link("03327 / 123 456") == "+493327123456"
    assert kontrast("#000000", "#ffffff") > 20 and kontrast("#777777", "#777777") == 1
    gefiltert = filtere("a\n<!--[DEMO]-->\nb\n<!--[/DEMO]-->\n/*[PILLE]*/\nc\n/*[/PILLE]*/\nd\n", {"PILLE"})
    assert gefiltert == "a\nc\nd\n", repr(gefiltert)
    assert fuelle("x {{a}} y", {"a": "1"}) == "x 1 y"
    ev = baue_events({"events": {"eintraege": [{"datum": "2026-12-06", "zeit": "10:00 – 14:00", "titel": "X"}, {"wochentag": 4, "titel": "Y"}]}})
    rv = baue_bewertungen({"bewertungen": {"durchschnitt": 4.8, "anzahl": 214, "eintraege": [{"name": "A. B.", "sterne": 4, "text": "Gut"}]}})
    assert "4,8" in rv and "214 Bewertungen" in rv and "„Gut“" in rv and 'aria-label="4 von 5 Sternen"' in rv and 'aria-label="4,8 von 5 Sternen"' in rv
    assert 'id="bewertungen" hidden' in baue_bewertungen({}) and 'id="events" hidden' in baue_events({})
    assert "1 Bewertung auf Google" in baue_bewertungen({"bewertungen": {"durchschnitt": 5, "anzahl": 1, "eintraege": [{"name": "A", "sterne": 5, "text": "B"}]}})
    assert '★★★★★<span class="off"></span>' in sterne_html(4.5, "x") and '★★★★<span class="off">★</span>' in sterne_html(4.4, "x")
    assert ohne_uhr("18:30 – 21:00 Uhr") == "18:30 – 21:00" and ohne_uhr(None) == ""
    s_ev = sortiere_events([{"wochentag": 0}, {"datum": "2026-12-31"}, {"wochentag": 1}, {"datum": "2026-12-06"}])
    assert [e.get("datum") or e["wochentag"] for e in s_ev] == ["2026-12-06", "2026-12-31", 1, 0]
    assert "Sonntag, 10:00 – 14:00 Uhr" in ev and "Jeden Donnerstag" in ev and "<b>06</b><span>Dez</span>" in ev and "<b>Do</b>" in ev
    assert 'data-date="2026-12-06" data-time="10:00 – 14:00"' in ev and 'data-weekday="4"' in ev and 'id="events">' in ev
    # Linkprüfung: findet fehlende Dateien, fehlende Anker und fehlende Schriften in CSS
    import tempfile
    with tempfile.TemporaryDirectory() as td:
        d = Path(td)
        (d / "a.html").write_text('<h1 id="top"></h1><a href="b.html#x">ok</a><a href="#nix">kaputt</a><a href="https://x.de">extern</a><a href="tel:+49">tel</a>'
                                  '<img src="fehlt.png" srcset="fehlt2.webp 800w"><style>@font-face{src:url("f.woff2")}</style>', encoding="utf-8")
        (d / "b.html").write_text('<p id="x"></p><a href="a.html#top">zurück</a><a href="a.html#weg">kaputt</a>', encoding="utf-8")
        f = pruefe_links(d, ["a.html", "b.html"])
        assert len(f) == 5 and all(any(k in m for m in f) for k in ("nix", "fehlt.png", "fehlt2.webp", "f.woff2", "weg")), f
    # Hauptknopf, Icon-Buchstabe, .htaccess-Pfad, Sitemap/Robots
    assert hauptknopf({"hauptknopf": "anrufen"}, "m", "+491")[0] == "tel:+491" and hauptknopf({}, "m", "+491")[2] == "Route planen"
    assert icon_buchstabe("[Café Zum Löwen]") == "C" and icon_buchstabe("ärger") == "Ä"
    assert "DirectoryIndex index.html" in htaccess_text("") and "ErrorDocument 404 /cafe/404.html" in htaccess_text("https://x.de/cafe") and "ErrorDocument 404 /404.html" in htaccess_text("")
    assert statistik_tag({}) == "" and 'data-domain="x.de"' in statistik_tag({"statistik": {"script": "https://s.de/c.js", "attribute": {"data-domain": "x.de"}}})
    assert pruefe_titelbild_kontrast(HIER / "bilder" / "titelbild-800.webp") >= 3.5, "Demo-Titelbild zu hell hinter der Überschrift"


def main():
    selbsttest()
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("datei", help="Kundendatei (JSON)")
    p.add_argument("--modus", choices=["demo", "vorschau", "fertig"], required=True)
    args = p.parse_args()
    pfad = Path(args.datei).resolve()
    c = json.loads(pfad.read_text(encoding="utf-8"))
    pruefe_daten(c, args.modus)
    if args.modus == "demo":
        ausgabe = HIER
    elif args.modus == "vorschau":
        vorhanden = [x.name for x in (HIER / "vorschau").iterdir()] if (HIER / "vorschau").is_dir() else []
        passend = [x for x in vorhanden if re.fullmatch(re.escape(slug(c["name"])) + "-[0-9a-f]{6}", x)]
        ausgabe = HIER / "vorschau" / (passend[0] if passend else f"{slug(c['name'])}-{secrets.token_hex(3)}")
    else:
        ausgabe = HIER / "ausgabe" / slug(c["name"])
        if ausgabe.exists():
            shutil.rmtree(ausgabe)
    meldungen = baue(c, args.modus, pfad.parent, ausgabe) + sammle_warnungen(c, args.modus)
    print(f"Fertig ({args.modus}): {ausgabe.relative_to(HIER) if ausgabe != HIER else '.'}")
    if args.modus == "vorschau":
        print("Link, sobald hochgeladen: " + DEMO_URL + f"vorschau/{ausgabe.name}/")
    if args.modus == "fertig":
        print("ZIP: " + str(schreibe_uebergabe(c, ausgabe).relative_to(HIER)))
    for m in meldungen:
        print("  ACHTUNG: " + m)


if __name__ == "__main__":
    main()
