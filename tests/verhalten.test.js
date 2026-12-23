// Prüft Verhalten der Demo: Start oben beim Neuladen, Speisekarte, Reiterwechsel ohne Ruckeln,
// Seite hinter dem Kontakt-Fenster ist gesperrt. Start: node tests/verhalten.test.js   (braucht Playwright)
const { chromium, devices } = require('playwright');
const U = 'file://' + require('path').join(__dirname, '../beispiel/index.html');
(async () => {
  const b = await chromium.launch(); let bad = 0;
  const chk = (n, ok, extra = '') => { console.log(ok ? 'OK  ' : 'FAIL', n, extra); if (!ok) bad++; };
  for (const [n, o] of [['desktop', { viewport: { width: 1280, height: 800 } }], ['handy', devices['iPhone 13']]]) {
    const c = await b.newContext(o), p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-03T15:30:00Z')); // nachmittags: trotzdem Frühstück zuerst
    await p.goto(U); await p.waitForTimeout(1200);
    chk(n + ': Reiter startet bei Essen', await p.$eval('[role=tab][aria-selected=true]', e => e.textContent) === 'Essen');
    await p.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' })); await p.waitForTimeout(400);
    await p.reload(); await p.waitForTimeout(1200);
    chk(n + ': Neuladen startet oben', await p.evaluate(() => scrollY) === 0);
    await p.goto('about:blank'); await p.goto(U + '#besuch'); await p.waitForTimeout(1200);
    chk(n + ': Aufruf mit #besuch startet oben', await p.evaluate(() => scrollY) === 0);
    await p.evaluate(() => document.querySelector('.tabs').scrollIntoView({ block: 'center', behavior: 'instant' })); await p.waitForTimeout(300);
    const top = () => p.evaluate(() => Math.round(document.querySelector('.gallery-sec').getBoundingClientRect().top + scrollY));
    await p.click('#t-kuchen');
    const s = []; for (let i = 0; i < 8; i++) { s.push(await top()); await p.waitForTimeout(90); }
    chk(n + ': Reiterwechsel ohne Gleiten: die Bilder springen einmal und bleiben dann ruhig stehen (kein Hin und Her beim Scrollen)', new Set(s.slice(1)).size === 1, s.join(','));
    await p.click('#t-getraenke'); await p.click('#t-essen'); await p.waitForTimeout(400);
    chk(n + ': schnelles Klicken hinterlässt keine feste Höhe', await p.$eval('.panels', x => x.style.height === '' && !x.classList.contains('anim')));
    await p.evaluate(() => scrollTo({ top: 1700, behavior: 'instant' })); await p.waitForTimeout(600); const y0 = await p.evaluate(() => scrollY); await p.click('.demo-cta'); await p.waitForTimeout(400);  // Pille erst nach dem Startbereich
    await p.mouse.move(200, 300); await p.mouse.wheel(0, 800); await p.keyboard.press('PageDown'); await p.waitForTimeout(400);
    chk(n + ': Seite hinter Kontakt-Fenster gesperrt', await p.evaluate(() => scrollY) === y0);
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.mouse.wheel(0, 800); await p.waitForTimeout(400);
    chk(n + ': nach Schließen wieder scrollbar', await p.evaluate(() => scrollY) > 0);
    if (n === 'desktop') {  // Pille weicht schon vor dem Seitenfuß (Impressum, Datenschutz) und ist in der Mitte da
      const sicht = async y => { await p.evaluate(y => scrollTo({ top: y === 'ende' ? document.body.scrollHeight : y, behavior: 'instant' }), y); await p.waitForTimeout(600); return p.$eval('.demo', e => getComputedStyle(e).visibility); };
      const fuss = await p.evaluate(() => Math.round(document.querySelector('footer').getBoundingClientRect().top + scrollY - innerHeight));  // Seitenstand, bei dem der Fuß gerade ins Bild kommt
      const weit = await sicht(fuss - 400), nah = await sicht(fuss - 150), unten = await sicht('ende');
      chk(n + ': Kontakt-Pille weicht schon vor dem Seitenfuß und am Seitenende, weiter oben ist sie da', weit === 'visible' && nah === 'hidden' && unten === 'hidden', `weit ${weit}, nah ${nah}, Ende ${unten}`);
    }
    await p.evaluate(() => document.querySelector('.reviews-more').scrollIntoView({ block: 'center', behavior: 'instant' }));
    const seiten = c.pages().length; await p.click('.reviews-more'); await p.waitForTimeout(400);
    chk(n + ': „Alle Bewertungen“ zeigt in der Demo nur den Hinweis', c.pages().length === seiten && /Google Maps/.test(await p.textContent('.toast')));
    chk(n + ': keine Fehler', !errs.length, errs.join());
    await c.close();
  }
  console.log(bad ? bad + ' FEHLER' : 'alles ok'); await b.close(); process.exitCode = bad ? 1 : 0;
})();
