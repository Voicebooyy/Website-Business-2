// Prüft das Bearbeitungs-Werkzeug bearbeiten.html so, wie ein Kunde es benutzt:
// online laden, ohne Änderung speichern (= Seite unverändert), Öffnungszeiten/Feiertage/Speisekarte/Events/Bewertungen ändern
// und das Ergebnis auf der fertigen Seite prüfen, Fehlerprüfung, lokal per Doppelklick + Vorschau, „Speichern unter“,
// und eine fertige Kundenseite ohne Events/Bewertungen, die der Kunde später selbst füllt.
// Start im Ordner dieses Repos: node tests/bearbeiten.test.js   (braucht Playwright und Python 3)
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const ROOT = path.join(__dirname, '..');
let bad = 0;
const chk = (n, ok, extra = '') => { console.log(ok ? 'OK  ' : 'FAIL', n, ok ? '' : extra); if (!ok) bad++; };

function server() {
  const types = { '.html': 'text/html; charset=utf-8', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json' };
  return new Promise(res => {
    const s = http.createServer((req, rsp) => {
      const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
      if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { rsp.writeHead(404); return rsp.end(); }
      rsp.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' });
      fs.createReadStream(p).pipe(rsp);
    }).listen(0, '127.0.0.1', () => res(s));
  });
}
// Vergleicht zwei HTML-Dateien inhaltlich (gleiches DOM, Leerzeilen/Einrückung egal); gibt '' oder die erste Abweichung zurück
const gleich = (page, a, b) => page.evaluate(([a, b]) => {
  const norm = html => {
    const d = new DOMParser().parseFromString(html, 'text/html'), w = d.createTreeWalker(d.documentElement, NodeFilter.SHOW_TEXT), weg = [];
    while (w.nextNode()) { const n = w.currentNode; if (!/\S/.test(n.data) && !n.parentNode.closest('script, style, pre, textarea')) weg.push(n); }
    weg.forEach(n => n.remove());
    return d.documentElement.outerHTML;
  };
  const x = norm(a), y = norm(b);
  if (x === y) return '';
  let i = 0; while (x[i] === y[i]) i++;
  return '\n  vorher: …' + x.slice(Math.max(0, i - 100), i + 100) + '\n  nachher: …' + y.slice(Math.max(0, i - 100), i + 100);
}, [a, b]);
const ohnePicker = () => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined, configurable: true });
async function speichernUndLesen(p) {
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#save')]);
  chk('Download heißt index.html', dl.suggestedFilename() === 'index.html', dl.suggestedFilename());
  return fs.readFileSync(await dl.path(), 'utf8');
}
// Gespeicherte Seite zu einer bestimmten Zeit (deutsche Zeit) im Browser öffnen
async function seite(b, html, utc) {
  const ctx = await b.newContext({ timezoneId: 'Europe/Berlin' }), p = await ctx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.clock.setFixedTime(new Date(utc));
  await p.route('http://x/**', r => r.request().url() === 'http://x/' ? r.fulfill({ body: html, contentType: 'text/html' }) : r.abort());
  await p.goto('http://x/');
  return { p, ctx, errs };
}
async function editor(b, url, opts = {}) {
  const ctx = await b.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(opts.picker || ohnePicker);
  const p = await ctx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('dialog', d => d.accept());   // Rückfragen beim Löschen bestätigen
  await p.clock.setFixedTime(new Date('2026-11-28T11:00:00Z'));
  await p.goto(url);
  return { p, ctx, errs };
}
const tab = (p, sel) => p.press(sel, 'Tab');
const anzahl = (p, sel) => p.$$eval(sel, a => a.length);
// Speisekarte: Kategorien sind zugeklappt; wie ein Kunde alle antippen
const alleAuf = p => p.$$eval('#menu-list > details:not([open]) > summary', s => s.forEach(x => x.click()));

(async () => {
  const srv = await server(), URL = `http://127.0.0.1:${srv.address().port}`, b = await chromium.launch();
  const orig = fs.readFileSync(path.join(ROOT, 'beispiel/index.html'), 'utf8');

  // ---------------------------------------------------------------- 1. online laden + Speichern ohne Änderung
  let { p, ctx, errs } = await editor(b, `${URL}/beispiel/bearbeiten.html`);
  await p.waitForSelector('#editor:not([hidden])');
  chk('online: aktuelle Website automatisch geladen', /aktuelle Website/.test(await p.textContent('#source-text')));
  chk('Café-Name erkannt', (await p.textContent('#cafe')) === 'Muster-Café');
  chk('alles erkannt (3 Zeiten, 3 Kategorien, 4 Events, 3 Bewertungen)',
    [await anzahl(p, '#hours-list > .item'), await anzahl(p, '#menu-list > .item'), await anzahl(p, '#events-list > .item'), await anzahl(p, '#reviews-list > .item')].join() === '3,3,4,3');
  chk('Speisekarte: Kategorien zugeklappt mit Name und Anzahl', await p.$$eval('#menu-list > details', d => d.every(x => !x.open))
    && (await p.textContent('#menu-list > .item:first-child summary')) === 'Essen10 Gerichte', await p.textContent('#menu-list > .item:first-child summary'));
  chk('Bereichs-Leiste läuft beim Scrollen oben mit', await p.evaluate(() => { scrollTo(0, 3000); return Math.round(document.querySelector('.toc').getBoundingClientRect().top) === 0; }));
  await p.evaluate(() => scrollTo(0, 0));
  chk('Feiertage erkannt', /24\.12\.2026 bis Sa, 26\.12\.2026/.test(await p.textContent('#closed-list')), await p.textContent('#closed-list'));
  let out = await speichernUndLesen(p);
  const diff = await gleich(p, orig, out);
  chk('Speichern ohne Änderung ergibt dieselbe Website', diff === '', diff);
  chk('nach dem Speichern: Anleitung zum Hochladen', await p.isVisible('#done') && /Download-Ordner/.test(await p.textContent('#done-where')));
  await p.click('#done [data-close]');

  // ---------------------------------------------------------------- 2. Änderungen wie ein Kunde
  await p.fill('[data-k="hours.1.times"]', '8-12 und 14 bis 18 Uhr'); await tab(p, '[data-k="hours.1.times"]');
  chk('Zeiten werden schön geschrieben', (await p.inputValue('[data-k="hours.1.times"]')) === '8:00 – 12:00, 14:00 – 18:00');
  await p.fill('#cl-from', '2027-01-02'); await p.fill('#cl-to', '2027-01-04'); await p.click('#cl-add');
  chk('Urlaub erzeugt Hinweis', (await p.inputValue('#notice-text')) === 'Vom 2. bis 4. Januar haben wir geschlossen.' && (await p.inputValue('#notice-until')) === '2027-01-04',
    await p.inputValue('#notice-text'));
  await alleAuf(p);
  await p.fill('[data-k="menu.0.0.price"]', '13'); await tab(p, '[data-k="menu.0.0.price"]');
  chk('Preis „13“ → „13,00 €“', (await p.inputValue('[data-k="menu.0.0.price"]')) === '13,00 €');
  await p.click('[data-k="menu.1.add"]');
  const neuG = (await anzahl(p, '#menu-list > .item:nth-child(2) .dish')) - 1;
  await p.fill(`[data-k="menu.1.${neuG}.name"]`, 'Mohnkuchen');
  await p.fill(`[data-k="menu.1.${neuG}.price"]`, '4,2'); await tab(p, `[data-k="menu.1.${neuG}.price"]`);
  await p.fill('#menu-list > .item:nth-child(2) .dish:last-of-type input[list="schilder"]', 'Neu');
  await p.click('[data-k="menu.2.loeschen"]');                          // „Getränke“ löschen (Rückfrage wird bestätigt)
  await p.click('#menu-add');
  await p.fill('[data-k="menu.2.title"]', 'Brunch');
  await p.fill('[data-k="menu.2.0.name"]', 'Brunch-Teller'); await p.fill('[data-k="menu.2.0.price"]', '18,5'); await tab(p, '[data-k="menu.2.0.price"]');
  chk('Höchstens 3 Kategorien: bei 3 verschwindet „Kategorie hinzufügen“, ein Hinweis erscheint', await p.isHidden('#menu-add') && await p.isVisible('#menu-max'));
  await p.click('[data-k="menu.2.hoch"]');                              // Brunch vor Kuchen
  chk('Kategorie-Name oben passt sich beim Tippen an, bleibt beim Verschieben offen', (await p.textContent('#menu-list > .item:nth-child(2) .kat-name')) === 'Brunch'
    && await p.$eval('#menu-list > .item:nth-child(2)', d => d.open));
  chk('Kategorie verschoben, Fokus bleibt am Knopf', (await p.inputValue('[data-k="menu.1.title"]')) === 'Brunch'
    && await p.evaluate(() => document.activeElement.dataset.k) === 'menu.1.hoch');
  await p.click('[data-k="events.2.loeschen"]');                        // Silvester-Frühstück löschen
  await p.click('#ev-add');
  await p.fill('[data-k="events.3.date"]', '2026-12-20');
  await p.fill('#events-list > .item:nth-child(4) input[placeholder^="z. B. 18:30"]', '15-19 Uhr');
  await tab(p, '#events-list > .item:nth-child(4) input[placeholder^="z. B. 18:30"]');
  await p.fill('[data-k="events.3.title"]', 'Weihnachtsmarkt');
  await p.click('#ev-add');
  await p.check('#events-list > .item:nth-child(5) input[value="weekly"]');
  await p.selectOption('[data-k="events.4.weekday"]', '1');
  await p.fill('#events-list > .item:nth-child(5) input[placeholder^="z. B. 18:30"]', 'ab 19 Uhr');
  await p.fill('[data-k="events.4.title"]', 'Stricktreff');
  await p.fill('#rv-count', '230');
  await p.fill('[data-k="reviews.0.text"]', 'Neuer Text mit „Zitat“ & <b>nicht fett</b>');
  await p.fill('#events-list > .item:nth-child(1) textarea', 'Zeile 1\nZeile 2\nZeile 3\nZeile 4\nZeile 5');
  chk('Textfeld wächst mit, nichts abgeschnitten', await p.$eval('#events-list > .item:nth-child(1) textarea', t => t.scrollHeight <= t.clientHeight + 1 && t.clientHeight > 100));
  await p.fill('#events-list > .item:nth-child(1) textarea', 'Buffet mit selbst gebackenem Stollen, Rührei und Kaffee ohne Ende. Bitte bis zum 4. Dezember anmelden.');
  await p.click('[data-k="reviews.2.loeschen"]');
  chk('Status zeigt ungespeicherte Änderungen', /Ungespeicherte/.test(await p.textContent('#state')));
  out = await speichernUndLesen(p);
  chk('Editor ohne Fehler', !errs.length, errs.join(' | '));
  await ctx.close();

  // Ergebnis auf der Website prüfen: Dienstag, 1.12.2026, 13:00 Uhr
  let w = await seite(b, out, '2026-12-01T12:00:00Z');
  const sign = async () => (await w.p.textContent('#status .s1')).trim() + ' | ' + (await w.p.textContent('#status .s2')).trim();
  chk('Website: Mittagspause beim Türschild', (await sign()) === 'Geschlossen | öffnet wieder um 14:00', await sign());
  chk('Website: Reiter in neuer Reihenfolge', (await w.p.$$eval('.tabs [role=tab]', a => a.map(x => x.textContent))).join() === 'Essen,Brunch,Kuchen',
    (await w.p.$$eval('.tabs [role=tab]', a => a.map(x => x.textContent))).join());
  await w.p.click('.tabs [role=tab]:text("Brunch")');
  chk('Website: neue Kategorie mit Gericht und Preis', /Brunch-Teller\s*18,50 €/.test(await w.p.textContent('.panel:not([hidden])')));
  await w.p.click('.tabs [role=tab]:text("Kuchen")');
  chk('Website: neues Gericht mit Schild', /MohnkuchenNeu\s*4,20 €/.test((await w.p.textContent('.panel:not([hidden])')).replace(/\n\s*/g, '')));
  await w.p.click('.tabs [role=tab]:text("Essen")');
  chk('Website: geänderter Preis', /13,00 €/.test(await w.p.textContent('.panel:not([hidden])')));
  chk('Website: Events nach Datum, dann wöchentlich', (await w.p.$$eval('.events li:not([hidden]) h3', a => a.map(x => x.textContent))).join(' / ')
    === 'Adventsbrunch / Backkurs: Zimtschnecken und Mürbeteig / Weihnachtsmarkt / Stricktreff / Live-Musik am Donnerstag',
    (await w.p.$$eval('.events li:not([hidden]) h3', a => a.map(x => x.textContent))).join(' / '));
  chk('Website: Event-Zeiten', (await w.p.$$eval('.events .ev-when', a => a.map(x => x.textContent))).join(' / ').includes('Sonntag, 15:00 – 19:00 Uhr / Jeden Montag, ab 19 Uhr'));
  chk('Website: Urlaubshinweis', (await w.p.textContent('.notice')).trim() === 'Vom 2. bis 4. Januar haben wir geschlossen.' && await w.p.isVisible('.notice'));
  chk('Website: Bewertungen (2 Stück, neue Anzahl)', (await anzahl(w.p, '.reviews figure')) === 2 && /230 Bewertungen auf Google/.test(await w.p.textContent('.rating')));
  chk('Website: Sonderzeichen bleiben Text (keine Formatierung, nichts kaputt)',
    (await w.p.textContent('.reviews blockquote')) === '„Neuer Text mit „Zitat“ & <b>nicht fett</b>“' && !(await w.p.$('.reviews blockquote b')));
  chk('Website: ohne Fehler', !w.errs.length, w.errs.join(' | '));
  await w.ctx.close();
  w = await seite(b, out, '2027-01-03T11:00:00Z');   // Sonntag im Urlaub, Montag Ruhetag
  chk('Website: im Urlaub geschlossen, nächster Öffnungstag', (await sign()) === 'Geschlossen | Dienstag ab 8:00', await sign());
  chk('Website: Hinweis noch sichtbar', await w.p.isVisible('.notice'));
  await w.ctx.close();
  w = await seite(b, out, '2027-01-05T09:00:00Z');
  chk('Website: Hinweis nach dem Urlaub weg', !(await w.p.isVisible('.notice')));
  await w.ctx.close();

  // ---------------------------------------------------------------- 3. Fehlerprüfung
  ({ p, ctx, errs } = await editor(b, `${URL}/beispiel/bearbeiten.html`));
  await p.waitForSelector('#editor:not([hidden])');
  await p.fill('[data-k="hours.0.times"]', '9 Uhr');
  await alleAuf(p);
  await p.fill('[data-k="menu.0.1.name"]', '');
  let geladen = false; p.on('download', () => { geladen = true; });
  await p.click('#save'); await p.waitForTimeout(600);
  chk('Fehler werden gezeigt, nichts gespeichert', await p.isVisible('#problems') && (await anzahl(p, '#problems li')) === 2 && !geladen,
    await p.textContent('#problems'));
  await p.click('#problems li:first-child button');
  chk('Klick auf Fehler springt ins Feld', await p.evaluate(() => document.activeElement.dataset.k) === 'hours.0.times');
  await p.click('#menu-list > .item:first-child summary');   // Kategorie zuklappen, der Fehler steckt jetzt darin
  await p.click('#problems li:nth-child(2) button');
  chk('Klick auf Fehler klappt die Kategorie auf und springt ins Feld', await p.evaluate(() => document.activeElement.dataset.k) === 'menu.0.1.name'
    && await p.$eval('#menu-list > .item:first-child', d => d.open));
  await p.fill('[data-k="hours.0.times"]', 'Ruhetag'); await p.fill('[data-k="menu.0.1.name"]', 'Avocado-Brot');
  out = await speichernUndLesen(p);
  chk('nach dem Korrigieren wird gespeichert', !(await p.isVisible('#problems')) && (await gleich(p, orig, out)) === '');
  await ctx.close();

  // ---------------------------------------------------------------- 4. lokal per Doppelklick (ohne Webspace) + Vorschau
  ({ p, ctx, errs } = await editor(b, 'file://' + path.join(ROOT, 'beispiel/bearbeiten.html')));
  chk('lokal: fragt nach der Datei', await p.isVisible('#open'));
  await p.setInputFiles('#file', path.join(ROOT, 'beispiel/index.html'));
  await p.waitForSelector('#editor:not([hidden])');
  chk('lokal: Datei geladen', /„index\.html“ von Ihrem Computer/.test(await p.textContent('#source-text')));
  await p.click('#preview');
  const fr = p.frames().find(f => f !== p.mainFrame());
  await fr.waitForSelector('#karte');
  chk('Vorschau zeigt die Website', (await fr.textContent('.brand')) === 'Muster-Café');
  chk('Vorschau lädt die Fotos', await fr.waitForFunction(() => { const i = document.querySelector('.hero-img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 5000 }).then(() => true, () => false));
  await fr.click('.rail a[href="#besuch"]'); await p.waitForTimeout(900);
  chk('Vorschau: Menü-Links springen, ohne die Vorschau zu verlassen', fr.url() === 'about:srcdoc' && await fr.evaluate(() => scrollY > 500));
  await p.click('#pv [data-close]');
  chk('Vorschau schließt', !(await p.isVisible('#pv')));
  await p.click('#other');
  chk('„Andere Datei öffnen“ zeigt die Auswahl', await p.isVisible('#open'));
  await p.setInputFiles('#file', path.join(ROOT, 'beispiel/impressum.html'));
  await p.waitForSelector('#open-err:not([hidden])');   // die Datei wird asynchron gelesen
  chk('falsche Datei wird erkannt', /keine Website-Datei/.test(await p.textContent('#open-err')));
  chk('lokal ohne Fehler', !errs.length, errs.join(' | '));
  await ctx.close();

  // ---------------------------------------------------------------- 5. „Speichern unter“ (Chrome/Edge) statt Download
  ({ p, ctx, errs } = await editor(b, `${URL}/beispiel/bearbeiten.html`, { picker: () => {
    window.showSaveFilePicker = async o => { window.__name = o.suggestedName; return { createWritable: async () => ({ write: async blob => { window.__inhalt = await blob.text(); }, close: async () => {} }) }; };
  } }));
  await p.waitForSelector('#editor:not([hidden])');
  await alleAuf(p);
  await p.fill('[data-k="menu.0.1.price"]', '11'); await tab(p, '[data-k="menu.0.1.price"]');
  await p.click('#save'); await p.waitForSelector('#done[open]');
  chk('„Speichern unter“: Datei index.html mit Änderung geschrieben', await p.evaluate(() => window.__name === 'index.html' && window.__inhalt.includes('<b>11,00 €</b>'))
    && /ist gespeichert/.test(await p.textContent('#done-where')));
  await ctx.close();

  // ---------------------------------------------------------------- 6. fertige Kundenseite ohne Events/Bewertungen
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kunde-')), kunde = JSON.parse(fs.readFileSync(path.join(ROOT, 'kunden-beispiel.json'), 'utf8'));
  delete kunde.events; delete kunde.bewertungen; delete kunde.bewertungslink_profil;
  Object.assign(kunde, { name: 'Testcafé Lindenhof', webadresse: 'https://www.testcafe-lindenhof.example/' });
  fs.writeFileSync(path.join(tmp, 'kunde.json'), JSON.stringify(kunde));
  const aus = path.join(ROOT, 'ausgabe', 'testcafe-lindenhof'), zip = aus + '.zip';
  try {
    execFileSync('python3', [path.join(ROOT, 'neue-kundenseite.py'), path.join(tmp, 'kunde.json'), '--modus', 'fertig'], { cwd: ROOT, stdio: 'pipe' });
    const liste = execFileSync('python3', ['-c', 'import zipfile,sys; print("\\n".join(zipfile.ZipFile(sys.argv[1]).namelist()))', zip]).toString().split('\n');
    chk('Zip: oben nur Anleitung + Werkzeug, die Website im Ordner „hochladen“', ['ANLEITUNG.txt', 'bearbeiten.html', 'hochladen/index.html', 'hochladen/impressum.html', 'hochladen/datenschutz.html', 'hochladen/bilder/titelbild-1200.webp'].every(x => liste.includes(x))
      && liste.filter(x => x && !x.includes('/')).sort().join() === 'ANLEITUNG.txt,bearbeiten.html' && !liste.includes('hochladen/bearbeiten.html'), liste.join(' '));
    const liesmich = fs.readFileSync(path.join(aus, 'ANLEITUNG.txt'), 'utf8');
    chk('Anleitung: Name eingesetzt, keine Platzhalter, Werkzeug wird nicht hochgeladen', liesmich.includes('Testcafé Lindenhof') && !liesmich.includes('{{') && /NICHT hochgeladen/.test(liesmich));
    const fertig = fs.readFileSync(path.join(aus, 'index.html'), 'utf8');
    chk('fertige Seite: Events/Bewertungen leer und unsichtbar, keine Demo-Teile, für Google sichtbar',
      fertig.includes('<section id="events" hidden>') && fertig.includes('<li hidden><a href="#events">') && fertig.includes('<section id="bewertungen" hidden>')
      && fertig.includes('<li hidden><a href="#bewertungen">') && !fertig.includes('Hier könnte') && !fertig.includes('demo-cta') && !fertig.includes('noindex'));
    w = await seite(b, fertig, '2026-12-01T10:00:00Z');
    chk('fertige Seite läuft ohne Fehler, Events/Bewertungen nicht sichtbar', !w.errs.length && !(await w.p.isVisible('#events')) && !(await w.p.isVisible('#bewertungen'))
      && !(await w.p.isVisible('.rail a[href="#events"]')), w.errs.join(' | '));
    await w.ctx.close();

    ({ p, ctx, errs } = await editor(b, `${URL}/ausgabe/testcafe-lindenhof/bearbeiten.html`));
    await p.waitForSelector('#editor:not([hidden])');
    chk('Kundenseite im Werkzeug: noch keine Events/Bewertungen', /keine Events/.test(await p.textContent('#events-list')) && /Keine Bewertungen/.test(await p.textContent('#reviews-list')));
    await p.click('#ev-add'); await p.fill('[data-k="events.0.date"]', '2026-12-12'); await p.fill('[data-k="events.0.title"]', 'Lesung');
    await p.click('#rv-add'); await p.fill('#rv-avg', '4.9'); await tab(p, '#rv-avg'); await p.fill('#rv-count', '57');
    await p.fill('[data-k="reviews.0.name"]', 'Max K.'); await p.fill('[data-k="reviews.0.text"]', 'Sehr gemütlich.');
    chk('Durchschnitt „4.9“ → „4,9“', (await p.inputValue('#rv-avg')) === '4,9');
    out = await speichernUndLesen(p);
    await ctx.close();
    w = await seite(b, out, '2026-12-01T10:00:00Z');
    chk('Kunde hat Events + Bewertungen selbst ergänzt: sichtbar samt Menüpunkt', await w.p.isVisible('#events') && await w.p.isVisible('.rail a[href="#events"]')
      && await w.p.isVisible('#bewertungen') && await w.p.isVisible('.rail a[href="#bewertungen"]') && (await w.p.textContent('.rating-num')) === '4,9'
      && /57 Bewertungen auf Google/.test(await w.p.textContent('.rating')) && (await w.p.textContent('.events h3')) === 'Lesung');
    chk('Kundenseite ohne Fehler', !w.errs.length, w.errs.join(' | '));
    await w.ctx.close();
  } finally {
    fs.rmSync(aus, { recursive: true, force: true }); fs.rmSync(zip, { force: true }); fs.rmSync(tmp, { recursive: true, force: true });
  }

  console.log(bad ? bad + ' FEHLER' : 'alles ok');
  await b.close(); srv.close(); process.exitCode = bad ? 1 : 0;
})();
