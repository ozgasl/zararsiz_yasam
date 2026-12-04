// Panel (Sveltia CMS) uçtan uca testi — `npm run test:panel`
//
// Melis'in panelde yaptığı işleri tarayıcıda gerçekten yapar, panelin yazdığı dosyaları
// alır, siteyi reponun GEÇİCİ bir kopyasında o dosyalarla derler ve sayfaları kontrol eder.
// Çalışma ağacına hiçbir şey yazılmaz. Ayrıntı: tests/panel/README.md
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const L = require('./lib.cjs');

const PORT_PANEL = Number(process.env.PANEL_PORT || 4329);
const PORT_SITE = Number(process.env.SITE_PORT || 4330);
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'zararsiz-panel-test-'));
const SHOTS = path.join(OUT, 'ekran');
fs.mkdirSync(SHOTS);

// ---------------------------------------------------------------- yardımcılar
const results = [];
let current = '';
const step = (name) => { current = name; console.log(`\n▶ ${name}`); };
const check = (ok, msg, detail) => {
  results.push({ step: current, ok: !!ok, msg });
  console.log(`  ${ok ? '✓' : '✗'} ${msg}${!ok && detail !== undefined ? `\n      → ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
  return !!ok;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function startPreview(cwd, port) {
  const child = spawn('npx', ['astro', 'preview', '--port', String(port)], { cwd, detached: true, stdio: 'ignore' });
  return child;
}
function stop(child) { try { process.kill(-child.pid); } catch {} }
async function waitFor(url, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { if ((await fetch(url)).ok) return; } catch {} await sleep(500); }
  throw new Error(`${url} açılmadı`);
}
async function portFree(port) {
  try { await fetch(`http://localhost:${port}/`); return false; } catch { return true; }
}

/** Kitap sayfasındaki açılır grubu (ör. "Kitap sayfası") aç ve alanları oluşsun diye bölmeyi kaydır */
async function openGroup(page, label, untilTextbox) {
  const handle = await page.evaluateHandle((label) => {
    for (const b of document.querySelectorAll('button[aria-label="Genişlet"]')) {
      let el = b;
      for (let i = 0; i < 6 && el; i++, el = el.parentElement) {
        if ((el.innerText || '').trim().startsWith(label)) return b;
      }
    }
    return null;
  }, label);
  const btn = handle.asElement();
  if (!btn) throw new Error(`"${label}" grubu bulunamadı`);
  await btn.scrollIntoViewIfNeeded(); await btn.click(); await page.waitForTimeout(600);
  for (let i = 0; i < 60; i++) {
    if (await page.getByRole('textbox', { name: untilTextbox }).count()) break;
    await page.mouse.move(300, 600); await page.mouse.wheel(0, 400); await page.waitForTimeout(120);
  }
}

// ---------------------------------------------------------------- senaryolar
async function panelScenarios(page, ctx) {
  const written = {}; // panelin yazdığı her dosya: yol → Buffer

  // A) Yeni duyuru: Kabuk etkinliği
  step('A. Duyurular → Yeni (Kabuk etkinliği)');
  await page.goto(page.baseUrl + '/admin/#/collections/events/new');
  await page.getByRole('textbox', { name: 'Başlık' }).waitFor();
  const sw = page.getByRole('switch', { name: 'Kabuk etkinliği mi?' });
  check(await sw.count(), '"Kabuk etkinliği mi?" düğmesi formda var');
  check((await sw.getAttribute('aria-checked')) === 'false', 'varsayılanı "Hayır"');
  check(/Kitap sayfasındaki/.test(await page.locator('body').innerText()), 'açıklaması görünüyor');
  await page.getByRole('textbox', { name: 'Başlık' }).fill(ctx.eventTitle);
  await page.locator('input[type="datetime-local"]').fill(`${ctx.eventDate}T14:00`);
  await page.getByRole('textbox', { name: 'Yer' }).fill('Test Kitabevi, Kadıköy');
  await sw.click();
  await page.getByRole('switch', { name: 'Taslak (yayınlanmasın)' }).click();
  await page.getByRole('button', { name: 'Kaydet' }).click();
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(SHOTS, 'A-duyuru.png') });
  let w = await L.takeWrites(page); Object.assign(written, w);
  const evPath = Object.keys(w).find((p) => p.startsWith('src/content/events/') && p.endsWith('.md'));
  if (check(evPath, 'duyuru dosyası yazıldı', Object.keys(w))) {
    const t = w[evPath].toString();
    check(/^kitap_etkinligi: true$/m.test(t), 'kitap_etkinligi: true', t);
    check(/^draft: false$/m.test(t), 'draft: false', t);
    check(new RegExp(`^date: ${ctx.eventDate}T14:00(:00)?$`, 'm').test(t), `date: ${ctx.eventDate}T14:00`, t);
  }

  // B) Mevcut duyuru: dokunmadan kaydedilmiyor; kutu açılıp kaydedilince yalnızca o satır ekleniyor
  step('B. Mevcut duyuru');
  const evDir = path.join(L.REPO, 'src/content/events');
  const existing = fs.readdirSync(evDir).filter((f) => f.endsWith('.md'))
    .map((f) => ({ f, t: fs.readFileSync(path.join(evDir, f), 'utf8') }))
    .find(({ t }) => !/^kitap_etkinligi:/m.test(t));
  if (check(existing, 'kutusu olmayan eski bir duyuru var')) {
    const slug = existing.f.replace(/\.md$/, '');
    await page.goto(page.baseUrl + '/admin/#/collections/events/entries/' + encodeURIComponent(slug));
    await page.getByRole('textbox', { name: 'Başlık' }).waitFor(); await page.waitForTimeout(800);
    check((await page.getByRole('switch', { name: 'Kabuk etkinliği mi?' }).getAttribute('aria-checked')) === 'false', `${existing.f}: kutu "Hayır" görünüyor`);
    check(!(await page.getByRole('button', { name: 'Kaydet' }).isEnabled()), 'değişiklik yokken "Kaydet" pasif (eski dosya kendiliğinden yeniden yazılmaz)');
    await page.getByRole('switch', { name: 'Kabuk etkinliği mi?' }).click();
    await page.getByRole('button', { name: 'Kaydet' }).click(); await page.waitForTimeout(2500);
    w = await L.takeWrites(page); Object.assign(written, w);
    const t = w[`src/content/events/${existing.f}`]?.toString();
    if (check(t, 'dosya yeniden yazıldı', Object.keys(w))) {
      const before = existing.t.trim().split('\n'), after = t.trim().split('\n');
      const added = after.filter((l) => !before.includes(l)), removed = before.filter((l) => !after.includes(l));
      check(added.length === 1 && added[0] === 'kitap_etkinligi: true' && removed.length === 0, 'yalnızca "kitap_etkinligi: true" satırı eklendi', { added, removed });
    }
  }

  // C) Site Metinleri → Kitap sayfası: yeni alanlar ve kayıt
  step('C. Site Metinleri → Kitap sayfası');
  const jsonPath = 'src/data/site-metinleri.json';
  const orig = JSON.parse(fs.readFileSync(path.join(L.REPO, jsonPath), 'utf8'));
  await page.goto(page.baseUrl + '/admin/#/collections/site_metinleri/entries/metinler');
  await page.waitForTimeout(2500);
  await openGroup(page, 'Kitap sayfası', '"Geçmiş Etkinlikler" başlığı');
  const fields = {
    etkinlik_ustbaslik: '"Etkinlikler" üst başlığı',
    etkinlik_baslik: '"Etkinlikler" başlığı',
    etkinlik_giris: '"Etkinlikler" giriş metni (opsiyonel)',
    etkinlik_bos: 'Yaklaşan etkinlik yokken görünen cümle',
    etkinlik_gecmis_baslik: '"Geçmiş Etkinlikler" başlığı',
  };
  for (const [key, label] of Object.entries(fields)) {
    const tb = page.getByRole('textbox', { name: label });
    const val = (await tb.count()) ? await tb.first().inputValue() : null;
    check(val === (orig.kitap[key] ?? ''), `alan "${label}" mevcut değeriyle görünüyor`, { beklenen: orig.kitap[key], gelen: val });
  }
  await page.screenshot({ path: path.join(SHOTS, 'C-metinler.png') });
  await page.getByRole('textbox', { name: fields.etkinlik_giris }).fill(ctx.giris);
  await page.getByRole('textbox', { name: fields.etkinlik_bos }).fill(ctx.bos);
  await page.getByRole('button', { name: 'Kaydet' }).click(); await page.waitForTimeout(2500);
  w = await L.takeWrites(page); Object.assign(written, w);
  if (check(w[jsonPath], 'site-metinleri.json yazıldı', Object.keys(w))) {
    const next = JSON.parse(w[jsonPath].toString());
    const exp = JSON.parse(JSON.stringify(orig)); exp.kitap.etkinlik_giris = ctx.giris; exp.kitap.etkinlik_bos = ctx.bos;
    check(JSON.stringify(next) === JSON.stringify(exp), 'yalnızca değiştirilen iki alan farklı, sıra ve diğer metinler korunmuş');
  }

  // D) Blog yazısı: "Kabuk Etkinlikleri" + Türkçe adlı büyük telefon fotoğrafı (Melis'in yolu)
  step('D. Blog Yazıları → Yeni (Kabuk Etkinlikleri + fotoğraf)');
  await page.goto(page.baseUrl + '/admin/#/collections/blog/new');
  await page.getByRole('textbox', { name: 'Başlık' }).waitFor(); await page.waitForTimeout(1000);
  await page.getByRole('textbox', { name: 'Başlık' }).fill(ctx.postTitle);
  await page.getByRole('textbox', { name: "Slug (URL'de görünecek kısım)" }).fill(ctx.postSlug);
  await page.getByRole('textbox', { name: 'Öğe Değeri' }).first().fill('Kabuk Etkinlikleri');
  await page.getByRole('switch', { name: 'Taslak (yayınlanmasın)' }).click();
  await page.locator('textarea').first().fill('Test kitabevindeki imza gününden notlar.\n\n');
  await page.getByRole('button', { name: 'Markdown ile Düzenle' }).click(); await page.waitForTimeout(800);
  await page.locator('[contenteditable=true]').first().click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Görsel' }).click(); await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Göz at' }).first().click(); await page.waitForTimeout(1200);
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('dialog[open]').getByRole('button', { name: /Yükle/ }).first().click()]);
  const t0 = Date.now();
  await L.giveFile(fc, ctx.photo, ctx.photoName, 'image/jpeg');
  let added = false;
  for (let i = 0; i < 40 && !added; i++) {
    await page.waitForTimeout(1000);
    const ekle = page.locator('dialog[open]').getByRole('button', { name: 'Ekle' });
    if (await ekle.count() && await ekle.first().isEnabled()) { await ekle.first().click(); added = true; }
  }
  check(added, `fotoğraf yüklenip eklendi (${((Date.now() - t0) / 1000).toFixed(1)} sn)`);
  await page.waitForTimeout(1000);
  if (await page.getByRole('textbox', { name: 'Alt Metin' }).count()) await page.getByRole('textbox', { name: 'Alt Metin' }).first().fill('Test imza günü');
  if (await page.getByRole('textbox', { name: 'Açıklama' }).count()) await page.getByRole('textbox', { name: 'Açıklama' }).first().fill('İmza gününden bir kare');
  await page.getByRole('button', { name: 'Kaydet' }).click(); await page.waitForTimeout(6000);
  await page.screenshot({ path: path.join(SHOTS, 'D-blog.png') });
  w = await L.takeWrites(page); Object.assign(written, w);
  const mdPath = Object.keys(w).find((p) => p.startsWith('src/content/blog/'));
  const imgPath = Object.keys(w).find((p) => p.startsWith('public/images/blog/'));
  if (check(mdPath, 'yazı dosyası yazıldı', Object.keys(w))) {
    const t = w[mdPath].toString();
    check(/categories:\n {2}- Kabuk Etkinlikleri/.test(t), 'kategori: Kabuk Etkinlikleri', t);
    check(/^draft: false$/m.test(t), 'draft: false');
    check(/<figure><img src="\/images\/blog\/[^"]+\.webp"[^>]*><figcaption>/.test(t), '<figure> + WebP görsel + açıklama gövdede', t.slice(-300));
  }
  if (check(imgPath && imgPath.endsWith('.webp'), 'fotoğraf WebP olarak yazıldı', Object.keys(w))) {
    const orig = fs.statSync(ctx.photo).size, size = w[imgPath].length;
    const dims = await ctx.sharp(w[imgPath]).metadata();
    check(size < orig, `küçültüldü: ${(orig / 1e6).toFixed(1)} MB → ${(size / 1e6).toFixed(2)} MB`);
    check(dims && Math.max(dims.width, dims.height) <= 1800, `en uzun kenar ≤ 1800 px (${dims && dims.width}×${dims && dims.height})`);
  }
  return written;
}

// ---------------------------------------------------------------- site kontrolleri
async function siteChecks(baseUrl, ctx) {
  const browser = await L.playwright.chromium.launch();
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 900 }, timezoneId: 'Europe/Istanbul' });
    step('E. Panelin yazdığı dosyalarla derlenen site');
    await p.goto(baseUrl + '/');
    const band = await p.$$eval('.duyuru-band .d-title', (a) => a.map((x) => x.textContent.trim()));
    check(band.includes(ctx.eventTitle), 'anasayfa bandında yeni duyuru var', band);
    await p.click('a[href="/kitap/#etkinlikler"]');
    await p.waitForURL('**/kitap/#etkinlikler'); await p.waitForTimeout(1500);
    const top = await p.evaluate(() => Math.round(document.querySelector('#etkinlikler h2').getBoundingClientRect().top));
    const headerBottom = await p.evaluate(() => Math.round(document.querySelector('header')?.getBoundingClientRect().bottom ?? 0));
    check(top >= headerBottom && top < 400, '"İmza Günleri →" bölüm başlığına iniyor (menünün altında)', { top, headerBottom });
    for (let y = 0; y < 2500; y += 300) { await p.mouse.wheel(0, 300); await p.waitForTimeout(60); }
    const upcoming = await p.$$eval('#etkinlikler .etk-baslik', (a) => a.map((x) => x.textContent.trim()));
    check(upcoming.includes(ctx.eventTitle), 'yaklaşan etkinliklerde yeni duyuru var', upcoming);
    const giris = await p.$eval('#etkinlikler', (s) => s.querySelector('.etk-giris')?.textContent.trim() ?? null);
    check(giris === ctx.giris, 'panelden girilen giriş metni görünüyor', giris);
    check(await p.$eval('.etk-bos', (e) => e.hidden), 'yaklaşan etkinlik varken boş durum cümlesi gizli');
    const cards = await p.$$eval('#etkinlikler article.post', (a) => a.map((x) => ({ t: x.querySelector('h3').textContent.trim(), img: x.querySelector('img') ? { ok: x.querySelector('img').complete && x.querySelector('img').naturalWidth > 0 } : null })));
    const card = cards.find((c) => c.t === ctx.postTitle);
    check(card, 'geçmiş etkinliklerde yeni yazı var', cards.map((c) => c.t));
    check(card && card.img && card.img.ok, 'kartın fotoğrafı yükleniyor', card);
    await (await p.$('#etkinlikler')).screenshot({ path: path.join(SHOTS, 'E-kitap-etkinlikler.png') });
    const idx = cards.findIndex((c) => c.t === ctx.postTitle);
    const ph = (await p.$$('#etkinlikler article.post .ph'))[idx];
    if (ph) {
      await ph.scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
      const bb = await ph.boundingBox();
      await Promise.all([p.waitForURL((u) => !u.href.includes('/kitap/'), { timeout: 5000 }).catch(() => {}), p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2)]);
      check(p.url().endsWith(`/blog/${ctx.postSlug}/`), 'kartın fotoğrafına tıklayınca yazı açılıyor', p.url());
      const ok = await p.$$eval('img', (a) => a.filter((i) => /\.webp/.test(i.src) && /images\/blog/.test(i.src)).some((i) => i.complete && i.naturalWidth > 0));
      check(ok, 'yazı sayfasında fotoğraf yükleniyor');
    }
    const m = await (await browser.newContext({ ...L.playwright.devices['iPhone 13'], timezoneId: 'Europe/Istanbul' })).newPage();
    await m.goto(baseUrl + '/kitap/#etkinlikler'); await m.waitForTimeout(1200);
    check(!(await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)), 'telefonda yatay taşma yok');
    await m.screenshot({ path: path.join(SHOTS, 'E-telefon.png'), fullPage: false });
  } finally { await browser.close(); }
}

// ---------------------------------------------------------------- ana akış
(async () => {
  const children = [];
  const cleanup = () => children.forEach(stop);
  process.on('SIGINT', () => { cleanup(); process.exit(130); });
  let tmpRepo;
  try {
    const sharp = require(require.resolve('sharp', { paths: [L.REPO] }));
    const version = L.sveltiaVersion();
    console.log(`Sveltia ${version} · çıktılar: ${OUT}`);
    const sveltiaPkg = L.ensureSveltiaPackage(version);

    if (!fs.existsSync(path.join(L.REPO, 'dist/admin/config.yml'))) throw new Error('Önce derleyin: npm run build');
    const distCfg = fs.readFileSync(path.join(L.REPO, 'dist/admin/config.yml'), 'utf8');
    if (distCfg !== fs.readFileSync(path.join(L.REPO, 'public/admin/config.yml'), 'utf8')) throw new Error('dist/admin/config.yml eski: önce npm run build');
    for (const p of [PORT_PANEL, PORT_SITE]) if (!(await portFree(p))) throw new Error(`Port ${p} dolu (PANEL_PORT / SITE_PORT ile değiştirin)`);

    // Test verisi: her çalıştırmada ileri bir tarih ve Melis'in telefonundan gelecek gibi bir fotoğraf
    const future = new Date(Date.now() + 10 * 864e5);
    const ctx = {
      eventTitle: 'Panel Testi — Kabuk İmza Günü',
      eventDate: ymd(future),
      giris: 'Panel testi: imza günleri, söyleşiler ve atölyeler.',
      bos: 'Panel testi: şu anda planlanmış bir etkinlik yok.',
      postTitle: 'Panel Testi — İmza Günü Notları',
      postSlug: 'panel-testi-imza-gunu-notlari',
      photoName: 'IMG_test_imza günü.jpg',
      photo: path.join(OUT, 'foto.jpg'),
      sharp,
    };
    const W = 4032, H = 3024, raw = Buffer.alloc(W * H * 3);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 3, n = (Math.random() * 90) | 0; raw[i] = (x * 255 / W + n) & 255; raw[i + 1] = (y * 255 / H + n) & 255; raw[i + 2] = (128 + n) & 255; }
    await sharp(raw, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 92 }).toFile(ctx.photo);

    // 1) Panel
    const panel = startPreview(L.REPO, PORT_PANEL); children.push(panel);
    await waitFor(`http://localhost:${PORT_PANEL}/admin/config.yml`);
    const { browser, page, errors } = await L.openBrowser({ baseUrl: `http://localhost:${PORT_PANEL}`, sveltiaPkg, version });
    let written;
    try {
      await L.seedAndSignIn(page);
      written = await panelScenarios(page, ctx);
      step('Panel konsolu');
      check(errors.length === 0, 'panelde JavaScript hatası yok', errors.slice(0, 5));
    } finally { await browser.close(); stop(panel); }

    // 2) Panelin yazdığı dosyalarla, reponun geçici kopyasında derleme
    step('Geçici kopyada derleme');
    tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'zararsiz-panel-site-'));
    for (const e of fs.readdirSync(L.REPO)) {
      if (['node_modules', 'dist', '.git', '.astro'].includes(e)) continue;
      fs.cpSync(path.join(L.REPO, e), path.join(tmpRepo, e), { recursive: true });
    }
    fs.symlinkSync(path.join(L.REPO, 'node_modules'), path.join(tmpRepo, 'node_modules'), 'dir');
    for (const [p, buf] of Object.entries(written)) { fs.mkdirSync(path.dirname(path.join(tmpRepo, p)), { recursive: true }); fs.writeFileSync(path.join(tmpRepo, p), buf); }
    fs.mkdirSync(path.join(OUT, 'panelin-yazdiklari'), { recursive: true });
    for (const [p, buf] of Object.entries(written)) { const d = path.join(OUT, 'panelin-yazdiklari', p); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.writeFileSync(d, buf); }
    let built = true;
    try { execFileSync('npx', ['astro', 'build'], { cwd: tmpRepo, stdio: 'pipe' }); } catch (e) { built = false; console.log(String(e.stdout || '') + String(e.stderr || '')); }
    if (check(built, 'derleme başarılı')) {
      const site = startPreview(tmpRepo, PORT_SITE); children.push(site);
      await waitFor(`http://localhost:${PORT_SITE}/`);
      try { await siteChecks(`http://localhost:${PORT_SITE}`, ctx); } finally { stop(site); }
    }
  } catch (e) {
    results.push({ step: current || 'kurulum', ok: false, msg: 'beklenmeyen hata: ' + e.message });
    console.error('\n✗ beklenmeyen hata:', e.stack || e.message);
  } finally {
    cleanup();
    if (tmpRepo) fs.rmSync(tmpRepo, { recursive: true, force: true });
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${'─'.repeat(60)}\n${results.length - failed.length}/${results.length} kontrol geçti · ekran görüntüleri ve panel çıktısı: ${OUT}`);
  if (failed.length) { console.log('BAŞARISIZ:'); failed.forEach((r) => console.log(`  ✗ [${r.step}] ${r.msg}`)); process.exit(1); }
})();
