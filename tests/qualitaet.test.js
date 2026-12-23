// Qualitäts-Check für jede Café-Website (Demo und fertige Kundenseite). Prüft, was sich automatisch prüfen lässt:
// Geheimnisse, Cookies/Fremdanfragen (→ kein Cookie-Banner nötig), Meta-Titel/Beschreibung, Vorschaubild, Favicon, sitemap.xml/robots.txt,
// Alt-Texte, Bilder-Größe, Ladegewicht, Farbkontrast, Handy-Tauglichkeit, 404-Seite, kaputte Links, Formular-Prüfung + Spam-Schutz,
// Statistik (optional), ein klarer Handlungsaufruf, Barrierefreiheit (axe-core, falls installiert).
// Start im Ordner dieses Repos: node tests/qualitaet.test.js   (braucht Playwright und Python 3; optional: npm install axe-core, dann NODE_PATH setzen)
const { chromium, devices } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const ROOT = path.join(__dirname, '..'), DEMO = path.join(ROOT, 'beispiel');
let bad = 0, axe = null;
try { axe = require('axe-core'); } catch (e) { /* optional */ }
const chk = (n, ok, extra = '') => { console.log(ok ? 'OK  ' : 'FAIL', n, ok ? '' : extra); if (!ok) bad++; };
const lies = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const types = { '.html': 'text/html; charset=utf-8', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain', '.xml': 'application/xml' };

// Statischer Server wie ein Webspace: unbekannte Adressen liefern die 404.html des jeweiligen Café-Ordners mit Status 404
function server() {
  return new Promise(res => {
    const s = http.createServer((q, r) => {
      const url = decodeURIComponent(q.url.split('?')[0]);
      let p = path.join(ROOT, url);
      if (p.startsWith(ROOT) && fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');   // wie DirectoryIndex beim Webspace
      if (p.startsWith(ROOT) && fs.existsSync(p) && !fs.statSync(p).isDirectory()) {
        const b = fs.readFileSync(p); r.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream', 'Content-Length': b.length }); return r.end(b);
      }
      const m = /^\/(ausgabe\/[^/]+)\//.exec(url), f = m && path.join(ROOT, m[1], '404.html');
      if (f && fs.existsSync(f)) { r.writeHead(404, { 'Content-Type': types['.html'] }); return r.end(fs.readFileSync(f)); }
      r.writeHead(404); r.end('nicht gefunden');
    }).listen(0, '127.0.0.1', () => res(s));
  });
}
function baue(kunde, slug) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qual-'));
  fs.writeFileSync(path.join(tmp, 'k.json'), JSON.stringify(kunde));
  const aus = execFileSync('python3', [path.join(ROOT, 'neue-kundenseite.py'), path.join(tmp, 'k.json'), '--modus', 'fertig'], { cwd: ROOT, stdio: 'pipe' }).toString();
  fs.rmSync(tmp, { recursive: true, force: true });
  return { dir: path.join(ROOT, 'ausgabe', slug), zip: path.join(ROOT, 'ausgabe', slug + '.zip'), ausgabe: aus };
}
const aufraeumen = b => { fs.rmSync(b.dir, { recursive: true, force: true }); fs.rmSync(b.zip, { force: true }); };
const meta = (html, re) => (re.exec(html) || [])[1] || '';
const alleDateien = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? alleDateien(path.join(d, e.name)) : [path.join(d, e.name)]);

(async () => {
  const srv = await server(), PORT = srv.address().port, ORIGIN = `http://127.0.0.1:${PORT}`, b = await chromium.launch();
  const basis = JSON.parse(lies(ROOT, 'kunden-beispiel.json'));
  const gebaut = [];
  try {
    // ================================================================ A. Demo (Ordner beispiel)
    const demo = lies(DEMO, 'index.html');
    const titel = meta(demo, /<title>([^<]*)<\/title>/), beschr = meta(demo, /<meta name="description" content="([^"]*)"/);
    chk('Demo: Seitentitel 15–65 Zeichen', titel.length >= 15 && titel.length <= 65, titel);
    chk('Demo: Beschreibung 70–165 Zeichen', beschr.length >= 70 && beschr.length <= 165, beschr.length);
    chk('Demo: Teilen-Vorschau (og:title/description/image mit Größe + Alt-Text, twitter:card, site_name, url)',
      ['og:title', 'og:description', 'og:image', 'og:image:width', 'og:image:height', 'og:image:alt', 'og:site_name', 'og:url'].every(k => new RegExp(`<meta property="${k}" content="[^"]+"`).test(demo))
      && /<meta name="twitter:card" content="summary_large_image">/.test(demo) && /content="https:\/\/[^"]+bilder\/vorschau\.jpg"/.test(demo));
    chk('Demo: Vorschaubild ist 1200×630', (() => { const j = fs.readFileSync(path.join(DEMO, 'bilder/vorschau.jpg')); let i = 2; while (i < j.length) { if (j[i] !== 0xFF) return false; const m = j[i + 1]; if (m >= 0xC0 && m <= 0xC2) return j.readUInt16BE(i + 7) === 1200 && j.readUInt16BE(i + 5) === 630; i += 2 + j.readUInt16BE(i + 2); } return false; })());
    chk('Demo: Favicon (ico, svg, Apple-Icon) verlinkt und vorhanden',
      ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png'].every(f => demo.includes(`href="${f}"`) && fs.existsSync(path.join(DEMO, f)))
      && fs.readFileSync(path.join(DEMO, 'favicon.ico')).subarray(0, 4).equals(Buffer.from([0, 0, 1, 0])) && fs.readFileSync(path.join(DEMO, 'apple-touch-icon.png')).subarray(1, 4).toString() === 'PNG');
    chk('Demo: für Google gesperrt (noindex), kein canonical', /name="robots" content="noindex, nofollow"/.test(demo) && !/rel="canonical"/.test(demo));
    chk('Demo: lang, viewport, theme-color', /<html lang="de">/.test(demo) && /name="viewport" content="width=device-width, initial-scale=1"/.test(demo) && /name="theme-color"/.test(demo));
    chk('Demo: 404.html vorhanden (noindex, Startseiten-Link)', /noindex/.test(lies(DEMO, '404.html')) && /href="index\.html"/.test(lies(DEMO, '404.html')));

    // ================================================================ B. Fertige Kundenseite, erreichbar unter einer Unteradresse
    const kunde = { ...basis, name: 'Testcafé Qualität', webadresse: `${ORIGIN}/ausgabe/testcafe-qualitaet/` };
    const fertig = baue(kunde, 'testcafe-qualitaet'); gebaut.push(fertig);
    const idx = lies(fertig.dir, 'index.html');
    chk('Fertig: canonical + og:url + kein noindex', idx.includes(`<link rel="canonical" href="${kunde.webadresse}">`) && idx.includes(`<meta property="og:url" content="${kunde.webadresse}">`) && !/noindex/.test(idx));
    chk('Fertig: Vorschaubild mit absoluter Adresse', idx.includes(`content="${kunde.webadresse}bilder/vorschau.jpg"`));
    chk('Fertig: Google-Daten (JSON-LD) mit Adresse und Bild', (() => { const ld = JSON.parse(meta(idx, /<script type="application\/ld\+json" id="ld">\s*([\s\S]*?)\s*<\/script>/)); return ld.url === kunde.webadresse && ld.image === kunde.webadresse + 'bilder/vorschau.jpg' && ld['@type'] === 'CafeOrCoffeeShop'; })());
    chk('Fertig: robots.txt erlaubt alles und nennt die Sitemap', lies(fertig.dir, 'robots.txt') === `User-agent: *\nAllow: /\nSitemap: ${kunde.webadresse}sitemap.xml\n`);
    chk('Fertig: sitemap.xml mit 3 Adressen, gültiges XML', (() => { const x = lies(fertig.dir, 'sitemap.xml'); return (x.match(/<loc>/g) || []).length === 3 && x.includes(`<loc>${kunde.webadresse}</loc>`) && x.includes('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'); })());
    chk('Fertig: .htaccess (HTTPS, 404, Komprimierung, Zwischenspeicher, Header)', (() => { const h = lies(fertig.dir, '.htaccess'); return h.includes('RewriteCond %{HTTPS} !=on') && h.includes('RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]')
      && h.includes('ErrorDocument 404 /ausgabe/testcafe-qualitaet/404.html') && h.includes('DEFLATE') && h.includes('ExpiresByType font/woff2') && h.includes('X-Content-Type-Options'); })());
    chk('Fertig: alles Wichtige im Zip (auch .htaccess, 404.html, Icons, robots.txt, sitemap.xml)', (() => {
      const l = execFileSync('python3', ['-c', 'import zipfile,sys; print("\\n".join(zipfile.ZipFile(sys.argv[1]).namelist()))', fertig.zip]).toString().split('\n');
      return ['.htaccess', '404.html', 'favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'robots.txt', 'sitemap.xml', 'index.html'].every(f => l.includes('hochladen/' + f)) && l.includes('bearbeiten.html') && l.includes('ANLEITUNG.txt'); })());
    for (const [sl, web, erwartet] of [['testcafe-unterordner', 'https://www.beispiel.example/cafe', 'ErrorDocument 404 /cafe/404.html']]) {
      const x = baue({ ...basis, name: 'Testcafé Unterordner', webadresse: web }, sl); gebaut.push(x);
      chk('Fertig: Website im Unterordner → 404-Pfad und Sitemap passen', lies(x.dir, '.htaccess').includes(erwartet) && lies(x.dir, 'sitemap.xml').includes('<loc>https://www.beispiel.example/cafe/</loc>'));
    }
    const ohneWeb = baue({ ...basis, name: 'Testcafé Ohne Adresse', webadresse: '' }, 'testcafe-ohne-adresse'); gebaut.push(ohneWeb);
    chk('Fertig ohne webadresse: robots.txt ohne Sitemap, keine sitemap.xml, Warnung im Bau', lies(ohneWeb.dir, 'robots.txt') === 'User-agent: *\nAllow: /\n' && !fs.existsSync(path.join(ohneWeb.dir, 'sitemap.xml')) && /webadresse“ fehlt/.test(ohneWeb.ausgabe));

    // ================================================================ C. Geheimnisse
    const muster = [/AIza[0-9A-Za-z_-]{20,}/, /\bsk-[A-Za-z0-9]{20,}/, /gh[pousr]_[A-Za-z0-9]{20,}/, /xox[abprs]-[A-Za-z0-9-]{10,}/, /-----BEGIN [A-Z ]*PRIVATE KEY/, /api[_-]?key\s*[:=]/i, /secret\s*[:=]/i, /password\s*[:=]/i, /bearer\s+[A-Za-z0-9._-]{20,}/i];
    const funde = [];
    for (const dir of [fertig.dir, ROOT]) for (const f of alleDateien(dir)) { if (!/\.(html|js|txt|xml|svg|json|htaccess)$/.test(f) && !f.endsWith('.htaccess')) continue; if (f.includes('node_modules') || f.includes(`${path.sep}tests${path.sep}`) || f.includes(`${path.sep}ausgabe${path.sep}`) && dir === ROOT || f.includes('.git' + path.sep)) continue;
      const t = fs.readFileSync(f, 'utf8'); muster.forEach(m => { if (m.test(t)) funde.push(path.relative(ROOT, f) + ' → ' + m); }); }
    chk('Keine Schlüssel, Passwörter oder Tokens im Seitencode (Demo und fertige Seite)', funde.length === 0, funde.join(' | '));
    chk('Fertige Seite: kein Kontakt-Formular-Dienst, Polywerk-Adresse nur im Fußzeilen-Link', !/formsubmit/i.test(idx) && (idx.match(/nicolas@polywerk-websites\.de/g) || []).length === 1 && !/polywerk\.business/.test(lies(fertig.dir, 'impressum.html') + lies(fertig.dir, 'datenschutz.html')));

    // ================================================================ D. Browser: Fremdanfragen, Cookies, Ladegewicht, Handy, 404, Links
    const url = kunde.webadresse;
    let ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }), p = await ctx.newPage();
    const req = [], gewicht = [];
    p.on('request', r => req.push(r.url()));
    p.on('response', async r => { try { gewicht.push([r.url(), (await r.body()).length]); } catch (e) { /* Weiterleitung */ } });
    await p.addInitScript(() => { window.__cls = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); });
    await p.goto(url); await p.waitForTimeout(1500);
    await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise(r => setTimeout(r, 50)); } scrollTo(0, 0); });
    await p.waitForTimeout(500);
    const fremd = req.filter(u => !u.startsWith(ORIGIN) && !u.startsWith('data:') && !u.startsWith('blob:'));
    const speicher = await p.evaluate(() => { try { return localStorage.length + sessionStorage.length; } catch (e) { return -1; } });
    chk('Keine Cookies, kein Speicher, keine Fremdanfragen → kein Cookie-Banner nötig', (await ctx.cookies()).length === 0 && speicher === 0 && fremd.length === 0, `Cookies ${(await ctx.cookies()).length}, Speicher ${speicher}, Fremd: ${fremd.join(', ')}`);
    const summe = gewicht.reduce((a, x) => a + x[1], 0);
    chk('Ladegewicht: höchstens 12 Anfragen und 500 KB', gewicht.length <= 12 && summe <= 500 * 1024, `${gewicht.length} Anfragen, ${Math.round(summe / 1024)} KB`);
    chk('Einzelne Dateien höchstens 200 KB (Bilder komprimiert)', gewicht.every(x => x[1] <= 200 * 1024 || /index\.html$/.test(x[0])), gewicht.filter(x => x[1] > 200 * 1024).map(x => x[0]).join());
    chk('Keine Layout-Sprünge (CLS unter 0,1)', (await p.evaluate(() => window.__cls)) < 0.1, String(await p.evaluate(() => window.__cls)));
    chk('Ruhiges Design: ein Radius (keine festen px-Werte), kein Weichzeichner/Glas, keine Hover-Zoom- oder Federn-Effekte', !/border-radius:\s*\d+px/.test(idx) && !/backdrop-filter|blur\(/.test(idx) && !/scale\(1\.0[1-9]|--spring|rotate\(/.test(idx), 'siehe CLAUDE.md „Ruhiges Design“');
    const klein = await p.evaluate(() => [...document.querySelectorAll('.brand, .rail-cta, .rail a, .col p a, .foot-links a')].filter(e => e.offsetHeight > 0 && e.offsetHeight < 44).map(e => e.textContent.trim().slice(0, 16) + ' ' + e.offsetHeight));
    chk('PC: Name, Menü-Links, Kontakt-Links und Rechtliches mindestens 44 px hoch', klein.length === 0, klein.join(', '));
    chk('Keine externen Skripte oder Stylesheets', !/<script[^>]+src="https?:/.test(idx) && !/<link[^>]+rel="stylesheet"/.test(idx));
    chk('Alle Bilder haben einen Alt-Text', await p.$$eval('img', a => a.length > 0 && a.every(i => (i.getAttribute('alt') || '').trim().length >= 8)));
    chk('Alle Bilder haben Breite und Höhe (kein Springen beim Laden)', await p.$$eval('img', a => a.every(i => i.getAttribute('width') && i.getAttribute('height'))));
    // EIN klarer Handlungsaufruf
    const cta = await p.evaluate(() => ({ hero: [...document.querySelectorAll('.hero .actions .btn.cream')].map(a => a.textContent.trim() + '|' + a.getAttribute('href')), rail: document.querySelector('.rail-cta').textContent.trim() + '|' + document.querySelector('.rail-cta').getAttribute('href'), zweit: document.querySelector('.hero .actions .btn.ghost').textContent.trim() }));
    chk('Ein klarer Hauptknopf (Weg zur Karte), im Menü derselbe, „Speisekarte“ nur zweitrangig', cta.hero.length === 1 && cta.hero[0] === cta.rail && /^.+\|https:\/\/maps\.google\.com/.test(cta.rail) && cta.zweit === 'Speisekarte', JSON.stringify(cta));
    const sichtbar = () => p.evaluate(() => { const r = document.querySelector('.rail-cta'); return getComputedStyle(r).display !== 'none' && getComputedStyle(r).visibility === 'visible'; });
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(700); const obenSichtbar = await sichtbar();
    await p.evaluate(() => document.getElementById('karte').scrollIntoView({ behavior: 'instant' })); await p.waitForTimeout(700); const untenSichtbar = await sichtbar();
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300);
    chk('Nie zweimal „Route“ auf einen Blick (PC: Menü-Knopf erst nach dem Startbereich)', !obenSichtbar && untenSichtbar, `oben ${obenSichtbar}, unten ${untenSichtbar}`);
    const anrufen = baue({ ...kunde, name: 'Testcafé Anrufen', webadresse: `${ORIGIN}/ausgabe/testcafe-anrufen/`, hauptknopf: 'anrufen', hauptknopf_text: undefined }, 'testcafe-anrufen'); gebaut.push(anrufen);
    chk('Hauptknopf „anrufen“ wählt die Nummer', /class="btn cream" href="tel:\+49123\d+">Jetzt anrufen</.test(lies(anrufen.dir, 'index.html')) && /rail-cta" href="tel:/.test(lies(anrufen.dir, 'index.html')));
    // Links: jede interne Adresse antwortet mit 200, jeder Anker existiert
    const kaputt = [];
    for (const seite of ['index.html', 'impressum.html', 'datenschutz.html', '404.html', 'bearbeiten.html']) {
      await p.goto(url + seite); await p.waitForTimeout(200);
      const liste = await p.$$eval('a[href], link[href], img[src], script[src]', a => a.map(e => e.getAttribute('href') || e.getAttribute('src')).filter(h => h && !/^(mailto:|tel:|https?:|data:|javascript:)/.test(h)));
      for (const h of [...new Set(liste)]) {
        if (h.startsWith('#')) { if (h.length > 1 && !(await p.$('[id="' + h.slice(1) + '"]'))) kaputt.push(seite + ' ' + h); continue; }
        const st = await p.evaluate(async h => (await fetch(new URL(h, location.href))).status, h);
        if (st !== 200) kaputt.push(`${seite} ${h} → ${st}`);
      }
    }
    chk('Kein kaputter Link auf allen Seiten', kaputt.length === 0, kaputt.join(' | '));
    // 404-Seite wie auf dem Webspace
    await p.goto(url + 'gibt/es/nicht', { waitUntil: 'load' });
    const st404 = await p.evaluate(async () => (await fetch(location.href)).status);
    chk('404: eigene Seite mit Status 404, Schriften geladen, Startseiten-Link absolut, nicht in Google', st404 === 404 && /Seite nicht gefunden/.test(await p.title()) && (await p.evaluate(() => [...document.fonts].every(f => f.status === 'loaded')))
      && (await p.$eval('.btn', a => a.href)) === url + 'index.html' && /noindex/.test(await p.$eval('meta[name=robots]', m => m.content)));
    await ctx.close();

    // Handy: keine seitliche Leiste, genug große Tippflächen
    for (const w of [320, 360, 390, 768]) {
      ctx = await b.newContext({ ...devices['iPhone 13'], viewport: { width: w, height: 800 } }); p = await ctx.newPage();
      await p.goto(url); await p.waitForTimeout(1200);
      const r = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, klein: [...document.querySelectorAll('.col p a, .foot-links a, .tabs button')].filter(e => e.offsetParent && (e.getBoundingClientRect().height < 44)).map(e => e.textContent.trim().slice(0, 20) + ':' + Math.round(e.getBoundingClientRect().height)) }));
      chk(`Handy ${w} px: kein seitliches Scrollen, Tippflächen mindestens 44 px`, r.sw <= r.iw && r.klein.length === 0, JSON.stringify(r));
      await ctx.close();
    }

    // ================================================================ E. Farbkontrast der Überschrift auf dem Titelbild (gemessen aus echten Pixeln)
    for (const [n, o] of [['1280 px', { viewport: { width: 1280, height: 800 } }], ['1440 px', { viewport: { width: 1440, height: 900 } }], ['1920 px', { viewport: { width: 1920, height: 1080 } }], ['Handy', devices['iPhone 13']]]) {
      ctx = await b.newContext(o); p = await ctx.newPage();
      await p.goto(url); await p.waitForTimeout(2000);
      await p.addStyleTag({ content: '.hero h1,.hero .btn,.hero .sign,.demo,.top,.rail,.callbar{visibility:hidden!important}' });
      const box = await p.$eval('.hero h1', e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
      const png = (await p.screenshot({ type: 'png' })).toString('base64'), dpr = o.deviceScaleFactor || 1, q = await ctx.newPage();
      const k = await q.evaluate(async ([b64, box, dpr]) => {
        const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
        const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
        const L = (r, g2, b2) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(r) + .7152 * f(g2) + .0722 * f(b2); };
        const x0 = Math.floor(box[0] * dpr), y0 = Math.floor(box[1] * dpr), d = g.getImageData(x0, y0, Math.min(im.width - x0, Math.ceil(box[2] * dpr)), Math.min(im.height - y0, Math.ceil(box[3] * dpr))).data, ls = [];
        for (let i = 0; i < d.length; i += 8) ls.push(L(d[i], d[i + 1], d[i + 2]));
        ls.sort((a, b2) => a - b2); return (L(246, 241, 233) + .05) / (ls[Math.floor(ls.length * .98)] + .05);
      }, [png, box, dpr]);
      chk(`Kontrast Überschrift auf Titelbild (${n}): hellste 2 % der Pixel mindestens 3:1`, k >= 3, k.toFixed(2));
      await ctx.close();
    }

    // ================================================================ F. Kontakt-Formular der Demo: Prüfung und Spam-Schutz
    ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); p = await ctx.newPage();
    const gesendet = [];
    await ctx.route('https://formsubmit.co/**', r => { gesendet.push(r.request().postData()); r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":"true"}' }); });
    await p.goto(ORIGIN + '/beispiel/index.html'); await p.waitForTimeout(1200);
    await p.click('.demo-cta'); await p.waitForSelector('dialog.contact[open]');
    chk('Formular: Feldlängen begrenzt', await p.$$eval('.c-form input[name=name], .c-form input[name=cafe], .c-form input[name=kontakt], .c-form textarea', a => a.every(e => +e.maxLength > 0 && +e.maxLength <= 1500)));
    await p.click('.c-send');
    chk('Formular: leer abgeschickt → Fehlermeldung, nichts gesendet', await p.isVisible('.c-err') && gesendet.length === 0);
    await p.fill('[name=name]', 'Anna'); await p.fill('[name=cafe]', 'Café Test'); await p.fill('[name=kontakt]', 'anna@@test'); await p.waitForTimeout(3200);
    await p.click('.c-send');
    chk('Formular: ungültige E-Mail → Fehlermeldung, nichts gesendet', /gültige/.test(await p.textContent('.c-err')) && gesendet.length === 0);
    await p.fill('[name=kontakt]', '12'); await p.click('.c-send');
    chk('Formular: zu kurze Telefonnummer → Fehlermeldung', /gültige/.test(await p.textContent('.c-err')) && gesendet.length === 0);
    await p.fill('[name=kontakt]', 'anna@test.de'); await p.evaluate(() => { document.querySelector('[name=_honey]').value = 'Spam GmbH'; });
    await p.click('.c-send'); await p.waitForTimeout(300);
    chk('Spam-Schutz: ausgefülltes Lockfeld wird still verworfen (Bot merkt nichts, nichts gesendet)', gesendet.length === 0 && await p.isVisible('.c-done'));
    await p.keyboard.press('Escape'); await p.click('.demo-cta'); await p.waitForSelector('dialog.contact[open]');
    await p.fill('[name=name]', 'Bot'); await p.fill('[name=cafe]', 'Bot'); await p.fill('[name=kontakt]', 'bot@test.de'); await p.click('.c-send');
    chk('Spam-Schutz: sofort abgeschicktes Formular (unter 3 s) wird abgewiesen', gesendet.length === 0 && /schnell/.test(await p.textContent('.c-err')));
    await p.waitForTimeout(3200); await p.fill('[name=nachricht]', '  Bitte melden.  '); await p.click('.c-send'); await p.waitForTimeout(500);
    chk('Formular: gültige Anfrage nach 3 s wird gesendet, Danke-Meldung', gesendet.length === 1 && /Bitte melden\./.test(gesendet[0]) && !/Spam GmbH/.test(gesendet[0]) && await p.isVisible('.c-done'), String(gesendet));
    // Formular-Dienst fällt aus (Serverfehler): Eingaben bleiben stehen, Mail-Ausweg mit allen Angaben wird angeboten
    await ctx.route('https://formsubmit.co/**', r => r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Server Error"}' }));
    await p.keyboard.press('Escape'); await p.click('.demo-cta'); await p.waitForSelector('dialog.contact[open]');
    await p.fill('[name=name]', 'Anna'); await p.fill('[name=cafe]', 'Café Test'); await p.fill('[name=kontakt]', '0176 123456'); await p.fill('[name=nachricht]', 'Hallo');
    await p.waitForTimeout(3200); await p.click('.c-send'); await p.waitForSelector('.c-err a', { timeout: 5000 });
    const href = decodeURIComponent(await p.getAttribute('.c-err a', 'href'));
    chk('Formular-Dienst fällt aus: Hinweis mit fertiger E-Mail, Eingaben bleiben erhalten', /nicht geklappt/.test(await p.textContent('.c-err')) && href.startsWith('mailto:nicolas@polywerk-websites.de')
      && href.includes('Name: Anna') && href.includes('Café: Café Test') && href.includes('0176 123456') && href.includes('Hallo') && (await p.inputValue('[name=cafe]')) === 'Café Test' && !(await p.isVisible('.c-done')), href);
    // Dienst antwortet erst nach 40 s (FormSubmit stellt die Mail sofort zu, antwortet aber oft nach über einer Minute): nach 5 s Danke-Meldung
    // neuere Routen haben Vorrang: nie ohne Attrappe stehen lassen, sonst ginge eine echte Anfrage an FormSubmit
    await ctx.route('https://formsubmit.co/**', async r => { await new Promise(x => setTimeout(x, 40000)); r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":"true"}' }).catch(() => {}); });
    await p.keyboard.press('Escape'); await p.click('.demo-cta'); await p.waitForSelector('dialog.contact[open]');
    await p.fill('[name=name]', 'Anna'); await p.fill('[name=cafe]', 'Café Test'); await p.fill('[name=kontakt]', 'anna@test.de');
    await p.waitForTimeout(3200); await p.click('.c-send'); await p.waitForTimeout(2000);
    chk('Langsamer Formular-Dienst: erst „Wird gesendet …“', /Wird gesendet/.test(await p.textContent('.c-send')) && !(await p.isVisible('.c-done')));
    await p.waitForTimeout(4500);
    chk('Langsamer Formular-Dienst (Antwort erst nach 40 s): nach 5 s schon Danke-Meldung, kein Fehler', await p.isVisible('.c-done') && !(await p.isVisible('.c-err')));
    // Der Dienst meldet später doch einen Fehler: Danke-Meldung wird zurückgenommen, Eingaben + E-Mail-Ausweg erscheinen
    // neuere Routen haben Vorrang: nie ohne Attrappe stehen lassen, sonst ginge eine echte Anfrage an FormSubmit
    await ctx.route('https://formsubmit.co/**', async r => { await new Promise(x => setTimeout(x, 7000)); r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":"false","message":"Something went wrong"}' }).catch(() => {}); });
    await p.keyboard.press('Escape'); await p.click('.demo-cta'); await p.waitForSelector('dialog.contact[open]');
    await p.fill('[name=name]', 'Anna'); await p.fill('[name=cafe]', 'Café Test'); await p.fill('[name=kontakt]', 'anna@test.de');
    await p.waitForTimeout(3200); await p.click('.c-send'); await p.waitForTimeout(5500);
    chk('Späte Fehlerantwort: erst Danke …', await p.isVisible('.c-done'));
    await p.waitForSelector('.c-err a', { timeout: 6000 });
    chk('… dann zurückgenommen: Fehlermeldung mit E-Mail-Ausweg, Eingaben noch da', !(await p.isVisible('.c-done')) && (await p.inputValue('[name=cafe]')) === 'Café Test');
    await ctx.close();

    // ================================================================ G. Statistik (optional, aus)
    chk('Statistik standardmäßig aus (keine Zähl-Skripte)', !/<script[^>]+src=/.test(idx));
    const stat = baue({ ...kunde, name: 'Testcafé Statistik', webadresse: `${ORIGIN}/ausgabe/testcafe-statistik/`, statistik: { script: 'https://stats.example/count.js', attribute: { 'data-domain': 'testcafe.example' } } }, 'testcafe-statistik'); gebaut.push(stat);
    chk('Statistik auf Wunsch: Zähl-Skript auf allen 3 Seiten, Warnung zum Datenschutz im Bau', ['index.html', 'impressum.html', 'datenschutz.html'].every(f => lies(stat.dir, f).includes('<script defer src="https://stats.example/count.js" data-domain="testcafe.example"></script>')) && /Besucher-Statistik ist aktiv/.test(stat.ausgabe));
    let abgelehnt = false; try { baue({ ...kunde, name: 'Testcafé Böse', statistik: { script: 'http://unsicher.example/x.js' } }, 'testcafe-boese'); } catch (e) { abgelehnt = /https/.test(String(e.stderr || e)); }
    chk('Statistik: Skript ohne https:// wird abgelehnt', abgelehnt);

    // ================================================================ H. Barrierefreiheit (axe-core, falls installiert)
    if (!axe) console.log('SKIP axe-core nicht installiert (npm install axe-core, dann NODE_PATH setzen): Barrierefreiheits-Prüfung übersprungen');
    else {
      ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); p = await ctx.newPage();
      for (const seite of ['index.html', '404.html', 'impressum.html', 'datenschutz.html', 'bearbeiten.html']) {
        await p.goto(url + seite); await p.waitForTimeout(1500); await p.addScriptTag({ content: axe.source });
        const v = await p.evaluate(async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } })).violations.map(x => x.id + ' ×' + x.nodes.length));
        chk(`axe-core (Kontrast, Alt-Texte, Beschriftungen, Bedienbarkeit): ${seite}`, v.length === 0, v.join(', '));
      }
      await ctx.close();
    }

    // ================================================================ I. Startseite von Polywerk (Hauptordner)
    for (const w of [320, 390, 768, 1280]) {
      ctx = await b.newContext({ viewport: { width: w, height: 800 } }); p = await ctx.newPage();
      const fremd = [], fehlt = []; p.on('request', r => { if (!r.url().startsWith(ORIGIN)) fremd.push(r.url()); }); p.on('response', r => { if (r.status() >= 400) fehlt.push(r.url()); });
      await p.goto(ORIGIN + '/'); await p.waitForTimeout(300);
      const r = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, klein: [...document.querySelectorAll('a:not(.skip)')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => e.textContent), anker: [...document.querySelectorAll('a[href^="#"]')].filter(e => !document.querySelector(e.getAttribute('href'))).length }));
      chk(`Startseite ${w} px: nichts läuft über, Tippflächen, Anker, keine Fremd- oder Fehlanfragen`, r.sw <= r.iw && !r.klein.length && !r.anker && !fremd.length && !fehlt.length, JSON.stringify({ ...r, fremd, fehlt }));
      if (axe) { await p.addScriptTag({ content: axe.source }); const v = await p.evaluate(async () => (await axe.run()).violations.map(x => x.id)); chk(`Startseite ${w} px: axe-core`, v.length === 0, v.join(', ')); }
      if (w === 1280) {
        const gesendet = []; await ctx.route('https://formsubmit.co/**', r => { gesendet.push(r.request().postData()); r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":"true"}' }); });
        const kb = await p.evaluate(() => performance.getEntriesByType('resource').concat(performance.getEntriesByType('navigation')).reduce((s, e) => s + e.transferSize, 0) / 1024);
        chk('Startseite: höchstens 500 KB', kb > 0 && kb <= 500, kb);
for (const [n, br] of [['laptop', 1280], ['phone', 390]]) {
          const f = await (await p.$(`.${n} iframe`)).contentFrame(); await f.waitForSelector('#karte');
          await p.hover(`.${n} .screen`); await p.mouse.wheel(0, 400); await p.waitForTimeout(600);
          const g = await p.$eval(`.${n} iframe`, i => { const x = i.getBoundingClientRect(), s = i.parentNode; return Math.abs(x.width - s.clientWidth) + Math.abs(x.height - s.clientHeight); });
          chk(`Startseite, ${n}: echte Beispielseite passt genau ins Gerät und lässt sich scrollen`, g < 3 && await f.evaluate(() => scrollY > 100 && innerWidth) === br && !(await f.isVisible('.demo')), g);
        }
        await p.click('.c-send'); chk('Startseite, Formular: leer → Fehlermeldung', await p.isVisible('.c-err') && !gesendet.length);
        await p.fill('[name=name]', 'Anna'); await p.fill('[name=cafe]', 'Café Test'); await p.fill('[name=kontakt]', 'anna@@test'); await p.waitForTimeout(3200);
        await p.click('.c-send'); chk('Startseite, Formular: ungültige E-Mail → Fehlermeldung', /gültige/.test(await p.textContent('.c-err')) && !gesendet.length);
        await p.fill('[name=kontakt]', 'anna@test.de'); await p.click('.c-send'); await p.waitForSelector('.c-done', { state: 'visible' });
        chk('Startseite, Formular: gültige Anfrage wird gesendet', gesendet.length === 1 && /Café Test/.test(gesendet[0]));
        await p.reload(); await p.fill('[name=name]', 'Bot'); await p.fill('[name=cafe]', 'Bot'); await p.fill('[name=kontakt]', 'bot@test.de'); await p.click('.c-send');
        chk('Startseite, Formular: unter 3 s abgewiesen', gesendet.length === 1 && /schnell/.test(await p.textContent('.c-err')));
        await p.evaluate(() => { document.querySelector('[name=_honey]').value = 'x'; }); await p.click('.c-send');
        chk('Startseite, Formular: Lockfeld wird still verworfen', gesendet.length === 1 && await p.isVisible('.c-done'));
        await p.click('.hero .btn'); await p.waitForLoadState(); chk('Startseite: Hauptknopf öffnet die Beispielseite', /Muster-Café/.test(await p.title()) && p.url() === ORIGIN + '/beispiel/', p.url());
      }
      await ctx.close();
    }
  } finally {
    gebaut.forEach(aufraeumen);
  }
  console.log(bad ? bad + ' FEHLER' : 'alles ok'); await b.close(); srv.close(); process.exitCode = bad ? 1 : 0;
})();
