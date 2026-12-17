// Prüft Verhalten der Demo: Start oben beim Neuladen, Speisekarte zeigt alles auf einmal,
// Seite hinter dem Kontakt-Fenster ist gesperrt. Start: node tests/verhalten.test.js   (braucht Playwright)
const { chromium, devices } = require('playwright');
const U = 'file://' + require('path').join(__dirname, '../index.html');
(async () => {
  const b = await chromium.launch(); let bad = 0;
  const chk = (n, ok, extra = '') => { console.log(ok ? 'OK  ' : 'FAIL', n, extra); if (!ok) bad++; };
  for (const [n, o] of [['desktop', { viewport: { width: 1280, height: 800 } }], ['handy', devices['iPhone 13']]]) {
    const c = await b.newContext(o), p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.clock.setFixedTime(new Date('2026-12-03T15:30:00Z')); // nachmittags: trotzdem Frühstück zuerst
    await p.goto(U); await p.waitForTimeout(1200);
    chk(n + ': Speisekarte zeigt alle Kategorien auf einmal', await p.$$eval('.panel', a => a.length >= 4 && a.every(x => x.offsetHeight > 0)));
    await p.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' })); await p.waitForTimeout(400);
    await p.reload(); await p.waitForTimeout(1200);
    chk(n + ': Neuladen startet oben', await p.evaluate(() => scrollY) === 0);
    await p.goto('about:blank'); await p.goto(U + '#besuch'); await p.waitForTimeout(1200);
    chk(n + ': Aufruf mit #besuch startet oben', await p.evaluate(() => scrollY) === 0);
    await p.evaluate(() => scrollTo({ top: 1700, behavior: 'instant' })); await p.waitForTimeout(600); const y0 = await p.evaluate(() => scrollY); await p.click('.demo-cta'); await p.waitForTimeout(400);  // Pille erst nach dem Startbereich
    await p.mouse.move(200, 300); await p.mouse.wheel(0, 800); await p.keyboard.press('PageDown'); await p.waitForTimeout(400);
    chk(n + ': Seite hinter Kontakt-Fenster gesperrt', await p.evaluate(() => scrollY) === y0);
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.mouse.wheel(0, 800); await p.waitForTimeout(400);
    chk(n + ': nach Schließen wieder scrollbar', await p.evaluate(() => scrollY) > 0);
    await p.evaluate(() => document.querySelector('.reviews-more').scrollIntoView({ block: 'center', behavior: 'instant' }));
    const seiten = c.pages().length; await p.click('.reviews-more'); await p.waitForTimeout(400);
    chk(n + ': „Alle Bewertungen“ zeigt in der Demo nur den Hinweis', c.pages().length === seiten && /Google Maps/.test(await p.textContent('.toast')));
    chk(n + ': keine Fehler', !errs.length, errs.join());
    await c.close();
  }
  console.log(bad ? bad + ' FEHLER' : 'alles ok'); await b.close(); process.exitCode = bad ? 1 : 0;
})();
