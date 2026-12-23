// Handy-Verhalten der Demo: Kontakt-Pille erscheint nach dem Startbereich und bleibt beim Scrollen sichtbar, Hinweis sitzt unten statt mitten im Bild,
// Kontakt-Blatt sauber (kein Rahmen ums Kreuz), die Seite lässt sich nicht seitlich verschieben, Reiter brechen um.
// Start im Ordner dieses Repos: node tests/handy.test.js   (braucht Playwright)
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const types = { '.html': 'text/html; charset=utf-8', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
let bad = 0;
const chk = (n, ok, extra = '') => { console.log(ok ? 'OK  ' : 'FAIL', n, ok ? '' : extra); if (!ok) bad++; };
const schneiden = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const box = (p, sel) => p.$eval(sel, e => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height }; });

(async () => {
  const srv = await new Promise(res => { const s = http.createServer((q, r) => {
    let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
    if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
    const b = fs.readFileSync(p); r.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream', 'Content-Length': b.length }); r.end(b);
  }).listen(0, '127.0.0.1', () => res(s)); });
  const URL = `http://127.0.0.1:${srv.address().port}/beispiel/index.html`, b = await chromium.launch();

  for (const [name, o] of [['iPhone 390×760', { ...devices['iPhone 13'], viewport: { width: 390, height: 760 } }], ['kleines Handy 360×700', { ...devices['Pixel 5'], viewport: { width: 360, height: 700 } }]]) {
    const ctx = await b.newContext(o), p = await ctx.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-03T10:00:00Z'));
    await p.goto(URL); await p.waitForTimeout(1800);

    // 3) Kontakt-Pille: im ersten Bildschirm versteckt (nur die Hero-Knöpfe), erst nach dem Startbereich da
    chk(`${name}: im ersten Bildschirm ist die Kontakt-Pille noch versteckt`, (await p.$eval('.demo', e => getComputedStyle(e).visibility)) === 'hidden');

    // 1) Hinweis: ganz unten, nicht auf der Überschrift, Pille macht kurz Platz
    await p.click('.hero .btn.cream'); await p.waitForTimeout(500);
    const toast = await box(p, '.toast');
    chk(`${name}: Hinweis sitzt ganz unten (nicht mitten im Bild) und verdeckt die Überschrift nicht`, o.viewport.height - toast.bottom <= 24 && !schneiden(toast, await box(p, '.hero h1')), JSON.stringify(toast));
    chk(`${name}: Pille blendet sich während des Hinweises aus und kommt danach zurück`, (await p.$eval('.demo', e => getComputedStyle(e).opacity)) === '0');
    await p.waitForTimeout(4000);
    chk(`${name}: …nach dem Hinweis wieder sichtbar`, (await p.$eval('.demo', e => getComputedStyle(e).opacity)) === '1' && (await p.$eval('.toast', e => getComputedStyle(e).opacity)) === '0');

    // 3) nach dem Startbereich: Pille klein, einzeilig, unten rechts, über der Anruf-Leiste, bleibt beim Scrollen sichtbar
    await p.evaluate(() => scrollTo(0, 1700)); await p.waitForTimeout(800);
    const p2 = await box(p, '.demo-cta'), cb = await box(p, '.callbar');
    chk(`${name}: „Kontakt“ erscheint nach dem Startbereich, ist klein (unter 260 px breit) und liegt unten rechts in der Leiste`, (await p.$eval('.demo', e => getComputedStyle(e).visibility)) === 'visible' && p2.w < 260 && p2.h < 70 && p2.right > o.viewport.width - 20, JSON.stringify(p2));
    const teile = await p.$$eval('.callbar a', a => a.map(x => { const r = x.getBoundingClientRect(); return { left: r.left, right: r.right }; }));
    chk(`${name}: „Kontakt“ ist der dritte Teil der Anruf-Leiste (gleiche Höhe, überdeckt Anrufen und Route nicht) und bleibt beim Scrollen sichtbar`, p2.bottom > 0 && p2.top < o.viewport.height && Math.abs(p2.top - cb.top) <= 1 && Math.abs(p2.bottom - cb.bottom) <= 1 && p2.right <= cb.right + 1 && teile.every(t => t.right <= p2.left + 1), JSON.stringify({ p2, cb, teile }));

    // 2) nie seitlich verschiebbar, Reiter brechen um, Galerie zieht die Seite nicht mit
    await p.evaluate(() => scrollTo(80, 0)); const sx = await p.evaluate(() => scrollX);
    chk(`${name}: Seite lässt sich nicht seitlich verschieben`, sx === 0 && (await p.evaluate(() => getComputedStyle(document.documentElement).overflowX)) === 'clip', String(sx));
    await p.evaluate(() => document.getElementById('karte').scrollIntoView({ behavior: 'instant' })); await p.waitForTimeout(300);
    const tabs = await p.$$eval('.tabs [role=tab]', a => a.map(t => { const r = t.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }));
    chk(`${name}: alle ${tabs.length} Reiter sichtbar, ohne seitliches Wischen`, tabs.length >= 3 && tabs.every(([l, r]) => l >= 0 && r <= o.viewport.width) && await p.$eval('.tabs', e => e.scrollWidth <= e.clientWidth), JSON.stringify(tabs));
    chk(`${name}: Galerie zieht die Seite nicht mit (overscroll-behavior)`, (await p.$eval('.gallery', e => getComputedStyle(e).overscrollBehaviorX)) === 'contain');

    // 4) Kontakt-Blatt
    await p.evaluate(() => scrollTo(0, 1700)); await p.waitForTimeout(600);  // Pille ist erst nach dem Startbereich da
    await p.click('.demo-cta'); await p.waitForSelector('dialog.contact[open]'); await p.waitForTimeout(500);
    const blatt = await box(p, 'dialog.contact');
    chk(`${name}: Kontakt-Blatt liegt komplett im Bild, mit Abstand oben`, blatt.top >= 8 && blatt.top <= 40 && blatt.bottom <= o.viewport.height + 0.5, JSON.stringify(blatt));
    chk(`${name}: beim Öffnen sitzt der Fokus nicht auf dem Kreuz (kein Rahmen)`, await p.evaluate(() => document.activeElement.classList.contains('c-inner')) && (await p.$eval('.c-inner', e => getComputedStyle(e).outlineStyle)) === 'none');
    const kreuz = await box(p, 'dialog.contact .demo-x');
    chk(`${name}: Kreuz ist groß genug zum Tippen und liegt im Blatt`, kreuz.w >= 44 && kreuz.h >= 44 && kreuz.right <= blatt.right && kreuz.top >= blatt.top);
    await p.keyboard.press('Tab');
    chk(`${name}: Tastatur-Fokus aufs Kreuz bleibt rund (kein Quadrat)`, (await p.evaluate(() => document.activeElement.classList.contains('demo-x'))) && parseFloat(await p.evaluate(() => getComputedStyle(document.activeElement).borderTopLeftRadius)) >= 20);
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    chk(`${name}: keine Fehler`, !errs.length, errs.join());
    await ctx.close();
  }
  console.log(bad ? bad + ' FEHLER' : 'alles ok'); await b.close(); srv.close(); process.exitCode = bad ? 1 : 0;
})();
