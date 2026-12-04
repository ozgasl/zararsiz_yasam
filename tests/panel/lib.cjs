// Panel (Sveltia CMS) testleri için ortak düzenek.
//
// Sveltia'yı "Yerel Repo ile Çalış" modunda, headless Chromium'da açar:
// - showDirectoryPicker, bellekte çalışan sahte bir FileSystemDirectoryHandle döndürür.
//   (Chromium'un OPFS'i "ı", "ğ" gibi karakterli dosya adlarını reddediyor, o yüzden OPFS değil.)
// - Reponun içerik dosyaları bu sahte klasöre kopyalanır; Sveltia'nın yazdıkları oradan okunur.
// - Sveltia, unpkg yerine npm paketinden (yerel önbellek) sunulur; sürüm public/admin/index.html'den.
// - localhost ve unpkg dışındaki tüm istekler kesilir: test ağdan bağımsız.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const REPO = path.resolve(__dirname, '../..');
const SEED_DIRS = ['src/content', 'src/data', 'public/images/blog', 'public/assets/img'];

let playwright;
try {
  playwright = require('playwright');
} catch {
  console.error('Playwright bulunamadı. Kurmak için: npm i -D playwright && npx playwright install chromium');
  process.exit(2);
}

/** public/admin/index.html'deki sabit Sveltia sürümü */
function sveltiaVersion() {
  const html = fs.readFileSync(path.join(REPO, 'public/admin/index.html'), 'utf8');
  const m = html.match(/@sveltia\/cms@(\d+\.\d+\.\d+)/);
  if (!m) throw new Error('public/admin/index.html içinde sabit bir Sveltia sürümü bulunamadı');
  return m[1];
}

/** Sveltia npm paketini önbelleğe indirir, paket klasörünün yolunu döndürür */
function ensureSveltiaPackage(version) {
  const cache = path.join(os.tmpdir(), 'zararsiz-panel-test', `sveltia-${version}`);
  const pkg = path.join(cache, 'package');
  if (fs.existsSync(path.join(pkg, 'dist', 'sveltia-cms.js'))) return pkg;
  fs.mkdirSync(cache, { recursive: true });
  execFileSync('npm', ['pack', `@sveltia/cms@${version}`, '--pack-destination', cache, '--silent'], { stdio: 'inherit' });
  const tgz = fs.readdirSync(cache).find((f) => f.endsWith('.tgz'));
  execFileSync('tar', ['xzf', path.join(cache, tgz), '-C', cache]);
  return pkg;
}

function listSeedFiles() {
  const out = [];
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(REPO, rel), { withFileTypes: true })) {
      const r = path.posix.join(rel, e.name);
      if (e.isDirectory()) walk(r); else out.push(r);
    }
  };
  SEED_DIRS.forEach(walk);
  return out;
}

// Tarayıcıda çalışır (addInitScript). Sahte dosya sistemi + yardımcılar.
const FAKE_FS = () => {
  const mismatch = () => new DOMException('The path supplied exists, but was not an entry of requested type.', 'TypeMismatchError');
  const notFound = () => new DOMException('A requested file or directory could not be found.', 'NotFoundError');
  const join = (dir, n) => (dir._path ? dir._path + '/' : '') + n;
  const toBytes = async (d) => {
    if (d && typeof d === 'object' && d.type === 'write') d = d.data;
    if (typeof d === 'string') return new TextEncoder().encode(d);
    if (d instanceof Blob) return new Uint8Array(await d.arrayBuffer());
    if (d instanceof ArrayBuffer) return new Uint8Array(d);
    if (ArrayBuffer.isView(d)) return new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice();
    throw new TypeError('desteklenmeyen yazma verisi');
  };
  class FFile {
    constructor(name, parent) { this.kind = 'file'; this.name = name; this._parent = parent; this._path = join(parent, name); this._data = new Uint8Array(); this._mtime = Date.now(); }
    async getFile() { return new File([this._data], this.name, { lastModified: this._mtime }); }
    async createWritable(opts = {}) {
      const self = this;
      let buf = opts.keepExistingData ? self._data.slice() : new Uint8Array();
      return {
        async write(d) { const b = await toBytes(d); const n = new Uint8Array(buf.length + b.length); n.set(buf); n.set(b, buf.length); buf = n; },
        async truncate(size) { buf = buf.slice(0, size); },
        async seek() {},
        async close() { self._data = buf; self._mtime = Date.now(); window.__writes.push(self._path); },
        async abort() {},
      };
    }
    // Sveltia geçici dosyaya yazıp move() ile asıl adına taşıyor
    async move(a, b) {
      let dest = this._parent, name = this.name;
      if (typeof a === 'string') name = a; else if (a) { dest = a; if (typeof b === 'string') name = b; }
      const old = dest._c.get(name);
      if (old && old.kind !== 'file') throw mismatch();
      this._parent._c.delete(this.name);
      dest._c.set(name, this);
      this._parent = dest; this.name = name; this._path = join(dest, name);
      window.__writes.push(this._path);
    }
    async queryPermission() { return 'granted'; }
    async requestPermission() { return 'granted'; }
    async isSameEntry(o) { return o === this; }
  }
  class FDir {
    constructor(name, parent) { this.kind = 'directory'; this.name = name; this._parent = parent; this._path = parent ? join(parent, name) : ''; this._c = new Map(); }
    async getDirectoryHandle(n, { create = false } = {}) {
      const e = this._c.get(n);
      if (e) { if (e.kind !== 'directory') throw mismatch(); return e; }
      if (!create) throw notFound();
      const d = new FDir(n, this); this._c.set(n, d); return d;
    }
    async getFileHandle(n, { create = false } = {}) {
      const e = this._c.get(n);
      if (e) { if (e.kind !== 'file') throw mismatch(); return e; }
      if (!create) throw notFound();
      const f = new FFile(n, this); this._c.set(n, f); return f;
    }
    async removeEntry(n) { if (!this._c.has(n)) throw notFound(); this._c.delete(n); window.__removes.push(join(this, n)); }
    async *entries() { for (const [k, v] of [...this._c]) yield [k, v]; }
    async *values() { for (const v of [...this._c.values()]) yield v; }
    async *keys() { for (const k of [...this._c.keys()]) yield k; }
    [Symbol.asyncIterator]() { return this.entries(); }
    async resolve() { return null; }
    async queryPermission() { return 'granted'; }
    async requestPermission() { return 'granted'; }
    async isSameEntry(o) { return o === this; }
  }
  window.__writes = []; window.__removes = [];
  window.__repo = new FDir('repo', null);
  window.showDirectoryPicker = async () => window.__repo;
  // Sveltia seçilen klasörü IndexedDB'ye kaydetmeye çalışıyor; sahte nesne kopyalanamaz.
  for (const m of ['put', 'add']) {
    const orig = IDBObjectStore.prototype[m];
    IDBObjectStore.prototype[m] = function (value, ...rest) {
      try { return orig.call(this, value, ...rest); } catch (e) { if (e.name === 'DataCloneError') return orig.call(this, null, ...rest); throw e; }
    };
  }
  const walkTo = async (rel, create) => {
    let dir = window.__repo;
    const parts = rel.split('/');
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p, { create });
    return dir.getFileHandle(parts.at(-1), { create });
  };
  window.__seed = async (rel, b64) => { (await walkTo(rel, true))._data = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); };
  window.__read = async (rel) => {
    const d = (await walkTo(rel, false))._data;
    let s = ''; for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000));
    return btoa(s);
  };
};

async function openBrowser({ baseUrl, sveltiaPkg, version, viewport = { width: 1400, height: 950 } }) {
  const browser = await playwright.chromium.launch();
  const context = await browser.newContext({ locale: 'tr-TR', timezoneId: 'Europe/Istanbul', viewport });
  const prefix = new RegExp(`^/@sveltia/cms(?:@${version.replace(/\./g, '\\.')})?/(.+)$`);
  await context.route('https://unpkg.com/**', async (route) => {
    const m = new URL(route.request().url()).pathname.match(prefix);
    if (!m) return route.abort();
    const f = path.join(sveltiaPkg, m[1]);
    if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: '' });
    const type = /\.m?js$/.test(f) ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : f.endsWith('.json') ? 'application/json' : 'application/octet-stream';
    return route.fulfill({ status: 200, body: fs.readFileSync(f), contentType: type });
  });
  await context.route(/^https?:\/\/(?!localhost|127\.0\.0\.1|unpkg\.com)/, (route) => route.abort());
  await context.addInitScript(FAKE_FS);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.baseUrl = baseUrl;
  return { browser, context, page, errors };
}

/** Repo içeriğini sahte klasöre kopyalar ve "Yerel Repo ile Çalış" ile giriş yapar */
async function seedAndSignIn(page) {
  await page.goto(page.baseUrl + '/admin/');
  const btn = page.getByRole('button', { name: 'Yerel Repo ile Çalış' });
  await btn.waitFor({ timeout: 30000 });
  await page.evaluate(() => window.__repo.getDirectoryHandle('.git', { create: true }));
  for (const rel of listSeedFiles()) {
    const b64 = fs.readFileSync(path.join(REPO, rel)).toString('base64');
    await page.evaluate(({ rel, b64 }) => window.__seed(rel, b64), { rel, b64 });
  }
  await page.evaluate(() => { window.__writes = []; window.__removes = []; });
  await btn.click();
  await page.waitForURL(/#\/collections/, { timeout: 30000 });
  await page.waitForTimeout(1500);
}

/** Son sıfırlamadan beri panelin yazdığı dosyalar (geçici dosyalar hariç), içerikleriyle */
async function takeWrites(page) {
  const paths = await page.evaluate(() => [...new Set(window.__writes)].filter((p) => !p.includes('.sveltia-tmp')));
  const out = {};
  for (const p of paths) out[p] = Buffer.from(await page.evaluate((p) => window.__read(p), p), 'base64');
  await page.evaluate(() => { window.__writes = []; window.__removes = []; });
  return out;
}

/** Playwright'ın dosya aktarımı Türkçe/boşluklu adlarda takılıyor: dosyayı sayfada oluşturup ver */
async function giveFile(fileChooser, filePath, name, type) {
  const b64 = fs.readFileSync(filePath).toString('base64');
  await fileChooser.element().evaluate((input, { b64, name, type }) => {
    const dt = new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name, { type, lastModified: Date.now() }));
    input.files = dt.files;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, { b64, name, type });
}

module.exports = { REPO, playwright, sveltiaVersion, ensureSveltiaPackage, openBrowser, seedAndSignIn, takeWrites, giveFile };
