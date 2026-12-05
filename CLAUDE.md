# CLAUDE.md — Zararsız Yaşam (meliszararsiz.com)

Melis Zararsız'ın kişisel marka sitesi — mindfulness koçluğu, yin yoga,
meditasyon; *Kabuk* kitabının yazarı; podcast ve blog. Büyükada'da yaşıyor.
Geliştiren: Özgür Aslan (`ozgasl`, ozgur@akillifabrikalar.com.tr).

Akış: Melis geri bildirimini Özgür'e yazar → Özgür uygular → önizlemede
birlikte gözden geçirilir → canlıya alınır.

## Dil

- **Site içeriğinin tamamı Türkçe ve Türkçe kalacak.**
- Sayfa metinlerinde ziyaretçiye **resmî "siz"** diliyle hitap edilir.
- `src/content/blog/` altındaki yazılar **Melis'in kendi sesi — dokunulmaz**
  (dil/yazım düzeltmesi dahil).
- Özgür ile iletişim Türkçe. Melis'e yazılan notlarda samimi "sen" kullanılır.

## Tasarım dili

Sakin, kitabî, yavaş, anti-kurumsal. Krem `#F4EEE2`, bordo `#5C1F2A`, zeytin
`#5E5E44` (tam palet `src/styles/global.css` başındaki değişkenlerde).
Cormorant Garamond (başlık) + EB Garamond (metin). **Tailwind yok**, tek bir
düz CSS dosyası. **İnsan içeren yapay zekâ görseli kullanılmaz.**

## Teknik

- **Astro 4** statik site, SSR yok. `npm run dev` → 4321, `npm run build` →
  `dist/`. Temiz build Aralık 2026'da **140 sayfa** (404 dahil). Sayı Melis
  yazı/buluşma ekledikçe artar; sabit değil, ama beklenmedik bir düşüş bir
  sayfanın kaybolduğunu gösterir.
- Astro 4 tuzağı: içerik koleksiyonlarında `entry.render()` kullanılır;
  `astro:content`'ten `render()` **import edilmez**.
- `prebuild` adımı `scripts/fetch-youtube.mjs` çalıştırır. **YouTube RSS akışı
  GitHub Actions IP'lerine HTTP 404 dönüyor** (yerelden 200 — IP tabanlı; kanal
  kimliği ve User-Agent ile ilgisi yok, üçü de test edildi). Bu yüzden
  `src/data/youtube-latest.json` **repoda tutuluyor, gitignore'da değil**:
  çekim başarısız olunca betik dosyayı silmediği için derleme son bilinen
  videoyu basıyor. Tazelemek için yerelde `node scripts/fetch-youtube.mjs`
  çalıştırıp commit'le. Kalıcı çözüm: YouTube Data API v3 anahtarı (GitHub
  secret) ya da isteği Cloudflare Worker üzerinden geçirmek.
- Bağımlılıklar: `astro`, `marked` (site metinlerindeki markdown için).
  `sharp` doğrudan bağımlı değil ama Astro'nun görsel motoruyla birlikte
  `node_modules`'te bulunur — tek seferlik görsel işleri için kullanılabilir.

### İçerik nerede duruyor

| Ne | Nerede | Melis panelden düzenler mi |
|---|---|---|
| Blog yazıları | `src/content/blog/*.md` | ✅ |
| Buluşma kutuları | `src/content/meetups/*.md` | ✅ |
| Birlikte Çalışalım hizmet sayfaları (3 sabit) | `src/content/hizmetler/*.md` | ✅ (yalnızca düzenleme; ekleme/silme kapalı) |
| Duyurular (kayan bant + Kitap sayfası etkinlikleri) | `src/content/events/*.md` | ✅ |
| Sayfa metinleri | `src/data/site-metinleri.json` | ✅ |
| Kitap satış ayarları | `src/data/kitap-ayarlari.json` | ✅ |

**İmza günleri ve Kabuk etkinlikleri** (Aralık 2026): Kitap sayfasındaki
`#etkinlikler` bölümü, anasayfa banner'ındaki "İmza Günleri →" bağlantısının
hedefi. Melis için ayrı sayfa ya da buluşma türü yok, bilerek: yaklaşanlar
Duyurular'da `kitap_etkinligi` ("Kabuk etkinliği mi?") işaretli duyurulardan,
geçmişler kategorisi "Kabuk Etkinlikleri" olan blog yazılarından gelir
(`kitap.astro`). Kitap sayfasında artık kayan bant yok. Buluşma kutularına
(meetups) kitap etkinliği eklenmez — Melis'in kararı, onlar kitaptan bağımsız.

Koleksiyon şemaları `src/content/config.ts`. JSON'lar `src/site.js` üzerinden
okunur; orada `md()` / `mdSatir()` (markdown → HTML) ve `gorsel()` yardımcıları
var. `gorsel()` `public/` içinde `<ad>@2x.<uzantı>` ve `.webp` varyantlarını
kendiliğinden bulup srcset üretir, piksel boyutunu dosya başlığından okur —
Melis panelden başka bir fotoğraf yüklerse varyant olmadan da çalışır.

**JSON alan adları `public/admin/config.yml` ile birebir aynı olmak zorunda.**
Birini değiştirirsen diğerini de değiştir.

### CMS

Sveltia CMS, `public/admin/config.yml`. OAuth relay bir Cloudflare Worker'da:
`zararsizyasam.ozgasl.workers.dev`. Melis'in GitHub hesabı: `blossomel`.

Panel bölümleri: Site Metinleri · Kitap Ayarları · Blog Yazıları · Duyurular ·
Buluşmalar · Birlikte Çalışalım.

- **Yayın modu `simple` (öntanımlı): Melis'in kaydettiği her şey doğrudan
  `main`'e commit oluyor ve otomatik canlıya çıkıyor** — araya inceleme adımı
  girmiyor.
- Eski not "Sveltia `editorial_workflow` desteklemiyor" **artık doğru değil.**
  Sveltia 5.x'in şeması `publish_mode` seçeneğini tanıyor (doğrulandı, 5.1.0):
  `simple` | `preview` (her kayıt bir PR'a gider, önizlemede bakılır, inceleme
  aşaması yok) | `editorial_workflow` (PR + inceleme aşamaları). Koleksiyon
  bazında da verilebilir. **Kısıt:** bu akışlar `file` tipi koleksiyonlarda
  desteklenmiyor — Site Metinleri ve Kitap Ayarları açılsa bile doğrudan
  yayına gitmeye devam eder. **Açılmadı, denenmedi.** Açmak Özgür ile
  Melis'in kararı (Melis'in "kaydettim, hemen sitede" alışkanlığı değişir;
  `deploy.yml`'ın PR dallarını önizlemeye alması gerekir); açılırsa
  `npm run test:panel` bu modu kapsamıyor, ayrıca test edilmeli.
- Metin alanlarında `modes: ["raw", "rich_text"]` kullanılıyor. Sebep:
  Sveltia'nın zengin editörü Word'den yapıştırırken panodaki **görüntüyü**
  alıyordu; sade editör öntanımlı olunca metin olarak geliyor. Bunu geri alma.

### Yayın

- **Canlı:** Alastyr cPanel statik hosting, `deploy-production.yml` ile FTPS.
  Astro `base` = `/`. Domain meliszararsiz.com, SSL aktif.
- **Kanonik adres www'suz:** `meliszararsiz.com` (karar Ağustos 2026).
  `astro.config.mjs` içindeki `site` ve `BaseLayout`'taki `<link rel="canonical">`
  buna göre. http ve www tarafı `public/.htaccess` başındaki 301'lerle yönlenir.
- **`.htaccess` artık repodan yönetiliyor: `public/.htaccess`.** Derlemeyle
  `dist/.htaccess` olarak çıkıyor, FTP deploy `public_html/.htaccess`'e
  yazıyor. cPanel'den elle düzenlemeyin, sonraki deploy üzerine yazar.
  İçinde: https + www'suz kanonikleştirme, `ErrorDocument 404 /404.html`,
  105 adet eski WordPress URL yönlendirmesi.
  `migration/redirects.htaccess` yalnızca bir işaretçi notudur, kural içermez.
- Tarihçe: bu kurallar 13 Ağustos 2026'ya kadar sunucuya **hiç uygulanmamıştı**
  (elle kopyalanması gerekiyordu, yapılmamıştı) — eski adresler aylarca 404
  döndü. Sunucudaki eski `.htaccess`'te WordPress'ten kalma
  `RewriteRule . /index.php [L]` bloğu vardı: dosya/dizin olmayan her isteği
  olmayan bir `index.php`'ye yönlendirdiği için 404'lerin doğrudan sebebiydi.
  `/hakkimda/` gibi sayfaların çalışmasının sebebi de onların gerçek dizin
  olması, yani `!-d` koşulunun eşleşmemesiydi. O blok ve artık korunacak
  dosyası kalmayan "Secure Update" bloğu (Apache 2.2 `order allow,deny`
  sözdizimi) kaldırıldı.
- Önizleme derlemesi `<meta name="robots" content="noindex, nofollow">` alır
  (`Astro.site` kanonik host değilse). Canlı derlemede bu etiket basılmaz.
- **Önizleme:** GitHub Pages, `deploy.yml`,
  `https://ozgasl.github.io/zararsiz_yasam/` (base `/zararsiz_yasam`).
  `claude/**` dallarından da deploy edebiliyor. Pages tek hedefe sahip, yani
  önizleme dalı main'in derlemesinin üstüne yazar — canlı Alastyr'da olduğu
  için sorun değil.
- **GA4:** `G-VX69C5SQB8`, sadece `meliszararsiz.com` / `www.meliszararsiz.com`
  hostname'inde yükleniyor; önizleme ve localhost ölçüme girmiyor.
- Repo: `ozgasl/zararsiz_yasam` (public).

## Dizin yapısı

```
src/pages/          index, blog/[...slug], blog/index, kategori/[category],
                    hakkimda, birlikte-calisalim (+3 alt sayfa), bulusmalar,
                    kitap, bonservisler, iletisim, 404, llms.txt
src/layouts/        BaseLayout.astro (başlık+logo, alt bilgi, fontlar, GA4)
src/components/     Duyurular.astro (kayan bant)
src/content/        blog/ · meetups/ · events/ · hizmetler/ · config.ts
src/data/           site-metinleri.json · kitap-ayarlari.json
                    youtube-latest.json (repoda tutulur — yukarı bak)
src/site.js         JSON okuma + markdown + görsel yardımcıları
src/utils.js        slugify (Türkçe karakter eşlemeli)
src/styles/         global.css
public/admin/       Sveltia config.yml + index.html
public/assets/img/  logo.png, ana sayfa portresi, buluşma ikonları, kapak
public/images/blog/ yazı görselleri (çoğu eksik — aşağı bak)
assets-kaynak/      yüksek çözünürlüklü kaynaklar + görsel notları (README.txt),
                    YAYINA GİRMEZ
migration/          redirects.htaccess, image-manifest.csv, posts-index.csv
scripts/            fetch-youtube.mjs, recover-images.mjs
tests/panel/        panel (CMS) uçtan uca testi — npm run test:panel (README içinde)
docs/prototype.html ilk tek dosyalık tasarım prototipi (referans)
HANDOVER.md         Melis'e yönelik devir teslim dokümanı
```

## Çalışma şekli

1. **`main`'e Özgür'ün açık onayı olmadan push YAPMA.** Her iş
   `claude/site-updates-YYYY-MM` dalında yürür, onay gelince fast-forward.
2. Koda dokunmadan önce yapılandırılmış plan sun: *hemen yapılabilir /
   karar gerekiyor / Melis'ten bilgi bekleniyor*. Belirsiz maddede varsayım
   yapma, sor.
3. Her turda `npm run build` ile doğrula.
4. **Merge'e basmadan hemen önce `git fetch` yap.** Melis'in CMS kayıtları
   doğrudan `main`'e gidiyor; oturum başındaki senkron kontrolü merge anında
   eskimiş olabilir.
5. İşin sonunda Melis'e gönderilmek üzere Türkçe bir özet notu hazırla.

## Tuzaklar (önceki oturumlarda öğrenildi)

- Melis'in oluşturduğu duyuru dosya adlarında Türkçe karakter var
  (`melis-imza-günü.md`, `yürüyüş.md`). Duyuruların sayfası olmadığı için
  zararsız. Blog URL'leri front-matter'daki `slug` alanından geliyor, orada da
  risk yok. **`config.yml`'a `clean_accents`/`ascii` ekleme** — "ı" harfini
  düşürebilir.
- Kaydırmalı animasyonlar (IntersectionObserver) çapa hedeflerinin kaçmasına
  yol açıyordu; `window load` üzerinde `scrollIntoView` yeniden tetikleme +
  `setTimeout` yedeği ile çözüldü (`BaseLayout.astro`). Bozma.
- Playwright/tarayıcı ile ekran görüntüsü alacaksan animasyonların tetiklenmesi
  için sayfayı ~300px'lik adımlarla ~4500px'e kadar kaydırmak gerekiyor.
- **Logo iki dosya, ikisi de gerekli:** `logo.png` başlıkta (krem zemin),
  `logo-altbilgi.png` alt bilgide (bordo zemin). Sebebi: kaynak logonun beyaz
  zemini dışarıdan taşma-doldurma ile silinmiş, kapalı harf içleri opak beyaz
  kalmıştı — krem zeminde görünmüyor, bordoda beyaz leke oluyordu. Sadece
  şeffaflaştırmak yetmiyor, çünkü `ZARARSIZ`'ın koyu çizgileri bordoda 2,74:1'e
  düşüyor. Alt bilgi sürümünde o çizgilerin HSL açıklığı ters çevrildi →
  5,31:1. Ayrıntı ve ölçümler `assets-kaynak/README.txt` içinde.
  Tek dosyaya indirmeye çalışma; daha önce denenen `logo-light.png` her şeyi
  açtığı için daire ve ağaç soluyordu.
- **Panelde "Failed to fetch" = büyük fotoğraf + yavaş bağlantı** (Aralık 2026).
  Melis'in fotoğraflı blog yazısı kaydı bu hatayla düşüyordu; aynı gün Kitap
  Ayarları sorunsuz kaydoluyordu, fotoğrafsız metin de hemen kaydoldu. Sebep:
  GitHub, gövdesi ~10 saniyede gelmeyen commit isteğini kesiyor, tarayıcı bunu
  yalnızca ağ hatası olarak görüyor (Sveltia issue #1084, #1012). Sveltia çok
  dosyayı parçalara bölebiliyor ama tek bir 5-8 MB'lık telefon fotoğrafını
  bölemiyor; Büyükada bağlantısında her denemede düşüyor. Çözüm:
  `config.yml` başındaki `media_libraries.default.config.transformations` —
  fotoğraflar yüklenmeden önce tarayıcıda en fazla 1800 px WebP'ye iniyor.
  **Bu bloğu kaldırma.** Hata tekrar ederse önce yazıda fotoğraf olup
  olmadığını sor; Melis'ten fotoğrafsız kayıt denemesi iste. Ayrıca Sveltia
  `public/admin/index.html`'de **5.1.0'a sabit** (neredeyse her gün sürüm
  çıkıyor); yükseltmeden önce panelde fotoğraflı bir deneme kaydı yap ve
  `config.yml`'ı yeni sürümün JSON şemasına (`schema/sveltia-cms.json`, npm
  paketinin içinde) karşı doğrula.
- **Duyuru bandında kenar geçişleri yalnızca akan bantta** (Kasım 2026).
  `Duyurular.astro`'daki bant, yazı içeri girip çıkıyormuş gibi görünsün diye
  iki kenarda 40px'lik zemin→şeffaf geçiş katmanı taşıyor. Tek duyuru olunca
  bant akmıyor, yazı tam sol kenardan başlıyor ve bu katman tarihin ilk
  karakterini örtüyordu: "5 Aralık 2026" bantta "ARALIK 2026" görünüyordu (kayıt
  ve HTML doğruydu). Çözüm: geçişler `.duyuru-marquee.is-flowing` sınıfına
  bağlı; sınıfı sunucu birden çok duyuru varken koyuyor, ölçüm betiği içerik
  banda sığınca kaldırıyor, `prefers-reduced-motion`'da da gizleniyor. Kenar
  geçişini sınıfsız `.duyuru-marquee::before/::after`'a geri taşıma. Bandı
  test ederken hem tek duyuruyla hem iki duyuruyla bak (ikincisi için örnek
  bir duyuruyu geçici olarak `draft: false` yap, commit'leme).
- **Panel (CMS) değişikliklerini panelin kendisinden test et** (Özgür'ün
  talebi, Aralık 2026): `config.yml`'a alan eklemek/değiştirmek, Markdown
  dosyasını elle yazıp derlemekle doğrulanmış sayılmaz. Melis'in ilk denemede
  hata görmemesi için **`npm run build && npm run test:panel`** çalıştır
  (`tests/panel/`, ~1 dk): Sveltia'yı **"Yerel Repo ile Çalış"** modunda
  headless Chromium'la açar, formları Melis gibi doldurup kaydeder, panelin
  yazdığı dosyalarla siteyi reponun geçici bir kopyasında derleyip sayfaları
  kontrol eder; çalışma ağacına dokunmaz. Yeni bir panel alanı eklediysen
  `tests/panel/run.cjs`'e senaryosunu da ekle. Düzeneğin tuzakları:
  - Sveltia'yı unpkg yerine npm paketinden (`npm pack @sveltia/cms@<sürüm>`)
    sun; Türkçe arayüz için paketin `locales/` klasörü de sunulmalı.
  - `showDirectoryPicker`'ı OPFS'e yönlendirme: Chromium OPFS'i "ı", "ğ"
    içeren dosya adlarını reddediyor (TypeMismatchError). Bellekte sahte bir
    `FileSystemDirectoryHandle` yaz; Sveltia geçici dosyaya yazıp `move()`
    ile yeniden adlandırıyor, `move` da olmalı.
  - Playwright `setFiles`, adında boşluk/Türkçe karakter olan dosyayı
    aktaramıyor (sessizce hiçbir şey olmuyor). Dosyayı sayfada `File` olarak
    oluşturup `filechooser.element()`'e `DataTransfer` ile ver.
  - Sveltia alanları görünür olunca oluşturuyor; kapalı grupları "Genişlet"
    ile açıp düzenleyici bölmesini kaydır. Alan ipuçları Markdown işleniyor
    (`![]()` gibi ifadeler kaybolur).
  - Sveltia yeni dosya adında "İ"yi "i̇" (i + birleşik nokta) yapıyor; derleme
    ve URL'ler etkilenmiyor (blog URL'si `slug` alanından gelir).

## Durum (Aralık 2026)

- **Blog:** 103 yazı. 100'ü eski WordPress veritabanından taşındı (slug'lar
  eski `/%postname%/` URL'lerinden korundu, `legacyUrl` alanı dolu); 3'ünü
  Melis panelden yazdı (Ekim–Aralık 2026). Bölüm sayfalarının hepsi dolu.
- **Melis'in panelden düzenledikleri:** sayfa metinleri, kitap satış ayarları,
  Birlikte Çalışalım'ın 3 hizmet sayfası (`src/content/hizmetler/`, Ağustos
  2026; yeni sayfa eklenip silinemez), buluşmalar ("Aktif" olan şu an
  Mindfulness Sohbetleri), duyurular, blog. Kayıtları doğrudan canlıya çıkıyor.
- **Kabuk satışta** (4 Aralık 2026, Melis panelden açtı). `kitap-ayarlari.json`
  içinde `satista_mi: true` ve 4 mağaza (Amazon, Kitap Yurdu, BKM Kitap,
  Kitap Seç); sitedeki "Yakında"lar "Satın Al"a ve mağaza bağlantılarına
  döndü. Yayınevi Herdem Kitap.
- **İmza günleri ve Kabuk etkinlikleri** bölümü (Kitap sayfası `#etkinlikler`)
  canlıda. Henüz işaretli etkinlik yok; ilk imza gününü Melis Duyurular'dan
  girecek (yukarıdaki "İçerik nerede duruyor" notuna bak).
- **Panel:** Sveltia 5.1.0'a sabit. Fotoğraflar yüklenmeden önce tarayıcıda
  ≤1800 px WebP'ye küçülüyor ("Failed to fetch" çözümü, Tuzaklar'a bak).
  Panel değişiklikleri `npm run test:panel` ile uçtan uca test ediliyor.
- **Ana sayfa:** blog kartlarının tamamı tıklanabilir; duyuru bandı tek
  duyuruda akmadan, kenar geçişi olmadan duruyor.
- **Önbellek:** `.htaccess` Ekim 2026'dan beri HTML ve 404 yanıtlarına
  `Cache-Control: no-cache` ekliyor. Sunucu öntanımlısı (`max-age=3600`) yüzünden
  deploy bitmeden istenen yeni bir görselin 404'ü tarayıcıda bir saat kalıyordu.

## Açık işler

1. **Blog görselleri** — yazılarda geçen ~222 görsel eski sunucudan silindi
   (`uploads` klasörü gitti). Markdown `/images/blog/<dosya>` gösteriyor.
   `node scripts/recover-images.mjs --check` Wayback'te arıyor; Wayback hız
   sınırı (HTTP 429) veriyor, `--delay=2600` ile çalıştır. Sonra `--download`,
   gerekirse `--top=10` / `--slug=x`. 90 yazıda 222 görsel var ama ilk 5 yazı
   bunların 63'ünü tutuyor — hepsini kurtarma, küratörlük yap. Alastyr
   cPanel'de JetBackup varsa oradan da bakılacak (Restore'a basılmayacak;
   indirip içinden sadece `wp-content/uploads` çıkarılacak).
2. **Bülten** — Melis'in kararı bekleniyor. Yazacaksa Kit/MailerLite hosted
   kayıt sayfası açacak, URL verilecek, sitedeki butonlar oraya bağlanacak
   (çift onay + KVKK rıza metni). Yazmayacaksa bülten dili siteden
   kaldırılacak. Geçtiği yerler: `kitap.astro`, `bulusmalar.astro`,
   `iletisim.astro` (SSS).
3. **Eski kişisel diyet/kilo yazıları** — Melis'in kendi tarihsel yazıları,
   olduğu gibi taşındı. Öne çıkarma vs. arşivleme **editoryal kararı onun**.

## Yapay zekâya repo yazma yetkisi

Melis "bana ve ChatGPT'ye tam yetki ver" diyor. Ayrıştırma:

- **Metin yazdırma:** ChatGPT bunu zaten yapıyor; Melis metni panele yapıştırır.
  Kurulum gerekmez.
- **Düzenlenebilir alanlar:** Gerçek engel buydu — Site Metinleri ve Kitap
  Ayarları ile çözüldü.
- **Repoya doğrudan yazma yetkisi:** şimdilik önerilmiyor. Melis'in kayıtları
  araya inceleme girmeden canlıya çıkıyor. Bozuk bir `.astro` düzenlemesi
  build'i düşürür — o durumda FTP deploy hiç çalışmadığı için canlı site son
  iyi hâlinde kalır (kazara oluşmuş bir güvenlik ağı), ama "geçerli ama yanlış"
  düzenlemeye karşı korumaz. Sveltia'nın `preview`/`editorial_workflow`
  yayın modu (bkz. CMS) bu tabloyu değiştirebilir: kayıtlar önce PR olur.
