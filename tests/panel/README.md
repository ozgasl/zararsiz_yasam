# Panel (CMS) uçtan uca testi

```bash
npm run build          # testi, panelin derlenmiş hâli (dist/admin/config.yml) üzerinde çalıştırır
npm run test:panel
```

Melis'in panelde yaptığı işleri tarayıcıda gerçekten yapar, panelin yazdığı dosyaları alır,
siteyi reponun **geçici bir kopyasında** o dosyalarla derler ve sayfaları kontrol eder.
Çalışma ağacına hiçbir şey yazılmaz. Süre ~1 dakika. Bir kontrol başarısız olursa çıkış kodu 1.

`public/admin/config.yml`'a, bir koleksiyon şemasına ya da panelden beslenen bir sayfaya
dokunan her değişiklikten sonra, canlıya almadan önce çalıştırın.

## Ne test ediliyor

| | Senaryo | Kontroller |
|---|---|---|
| A | Duyurular → Yeni, "Kabuk etkinliği mi?" açık | alan formda ve açıklamasıyla var; yazılan dosyada `kitap_etkinligi: true`, `draft: false`, doğru tarih |
| B | Mevcut bir duyuruyu açmak | yeni kutu "Hayır"; dokunmadan "Kaydet" pasif; kutu açılıp kaydedilince yalnızca o satır eklenir |
| C | Site Metinleri → Kitap sayfası | etkinlik alanları mevcut değerleriyle görünür; kayıtta yalnızca değiştirilen alanlar farklılaşır |
| D | Blog → Yeni, kategori "Kabuk Etkinlikleri", 8,6 MB Türkçe adlı telefon fotoğrafı (zengin metin → Görsel → Göz at → Yükle → Ekle) | fotoğraf ≤1800 px WebP'ye küçülür; `<figure>` ve kategori doğru yazılır |
| E | Panelin yazdığı dosyalarla derlenen site | anasayfa bandı; "İmza Günleri →" çapası; Kitap sayfasında yaklaşan/geçmiş etkinlikler, giriş metni, boş durum; kart fotoğrafı yüklenir ve tıklanınca yazı açılır; telefonda taşma yok |

Panelde JavaScript hatası çıkarsa o da başarısızlık sayılır.

Ekran görüntüleri ve panelin yazdığı dosyalar, test sonunda yazdırılan geçici klasörde
(`/tmp/zararsiz-panel-test-…`) kalır.

## Gereksinimler

- **Playwright + Chromium.** Claude Code bulut ortamında hazır. Yerelde:
  `npm i -D playwright && npx playwright install chromium` (bilerek `package.json`'da değil:
  canlı yayın iş akışındaki `npm ci` her seferinde indirmesin).
- `sharp` (Astro ile `node_modules`'te zaten var) — test fotoğrafını üretmek ve WebP boyutunu okumak için.
- İnternet yalnızca ilk çalıştırmada: Sveltia npm paketi (`public/admin/index.html`'deki
  sabit sürüm) bir kez indirilip `/tmp/zararsiz-panel-test/` altında önbelleğe alınır.
  Test sırasında tarayıcı localhost dışına çıkmaz.
- 4329 ve 4330 portları boş olmalı (`PANEL_PORT`, `SITE_PORT` ile değiştirilebilir).

## Nasıl çalışıyor (ve neden böyle)

- Sveltia, **"Yerel Repo ile Çalış"** modunda açılır (bu düğme yalnızca localhost'ta çıkar).
  Sveltia'nın istediği klasör (`showDirectoryPicker`) bellekte çalışan sahte bir
  `FileSystemDirectoryHandle`; reponun `src/content`, `src/data`, `public/images/blog`,
  `public/assets/img` içerikleri oraya kopyalanır, panelin yazdıkları oradan okunur.
  - Chromium'un OPFS'i kullanılmıyor: "ı", "ğ" içeren dosya adlarını reddediyor.
  - Sveltia önce geçici dosyaya yazıp `move()` ile yeniden adlandırıyor; sahte klasörde `move` var.
- Fotoğraf, Playwright'ın `setFiles`'ı yerine sayfada `File` olarak oluşturulup dosya
  seçiciye `DataTransfer` ile verilir: `setFiles` adında boşluk/Türkçe karakter olan dosyayı
  sessizce aktaramıyor.
- Sveltia alanları görünür olunca oluşturuyor; kapalı gruplar "Genişlet" ile açılıp
  düzenleyici bölmesi kaydırılıyor.

## Kapsam dışı

- **GitHub'a commit.** Yerel modda commit atılmıyor. Canlıda Sveltia aynı dosya içeriğini
  GitHub API'siyle gönderir; içerik iki modda aynı kodla üretilir.
- Gerçek ağ koşulları (Büyükada bağlantısı). Büyük fotoğraf sorunu `config.yml`'daki
  küçültme ayarıyla çözüldü; test, küçültmenin çalıştığını doğrular.

## Yeni senaryo eklerken

`run.cjs` içindeki `panelScenarios` ve `siteChecks` fonksiyonlarına adım ekleyin.
`check(koşul, 'açıklama', ayrıntı)` her kontrolü listeler; `L.takeWrites(page)` son
kayıttan beri panelin yazdığı dosyaları döndürür. Alanlar Türkçe etiketleriyle bulunur
(`getByRole('textbox', { name: 'Başlık' })`), etiket `config.yml`'da değişirse testi de güncelleyin.
