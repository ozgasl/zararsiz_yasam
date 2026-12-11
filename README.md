# Zararsız Yaşam — meliszararsiz.com

Melis Zararsız'ın kişisel marka web sitesi: mindfulness temelli koçluk, yin yoga ve
meditasyon; *Kabuk* kitabı, yazılar, podcast ve buluşmalar. **Astro 4** ile statik site.

## Durum

Canlıda: [meliszararsiz.com](https://meliszararsiz.com)

- **İçerik Yönetimi:** Sveltia CMS (`/admin/`) — sayfa metinleri, kitap satış ayarları, blog yazıları, duyurular, buluşmalar ve hizmet sayfaları panelden yönetilir.
- **Yayın:** `main` dalına gelen her değişiklik GitHub Actions üzerinden derlenip FTPS ile Alastyr (`public_html`) sunucusuna otomatik yüklenir.
- **Önizleme:** `claude/**` dalları GitHub Pages önizlemesine çıkar.

## Geliştirme

```bash
npm ci
npm run dev         # http://localhost:4321
npm run build       # statik çıktı -> dist/
npm run test:panel  # CMS uçtan uca testi (tests/panel/README.md)
```

## Yapı

```
src/
  pages/            Anasayfa, Hakkımda, Birlikte Çalışalım (+3 hizmet),
                    Buluşmalar (+alt sayfalar), Blog, Kategori, Kitap,
                    Bonservisler, İletişim, Gizlilik, 404, llms.txt
  layouts/          BaseLayout.astro (başlık, alt bilgi, SEO/OG, erişilebilirlik)
  components/       Duyurular.astro (kayan duyuru bandı)
  content/          blog/ · events/ · meetups/ · hizmetler/ · config.ts
  data/             site-metinleri.json · kitap-ayarlari.json · youtube-latest.json
  styles/           global.css (krem + bordo + zeytin tasarım sistemi)
public/
  .htaccess         HTTPS/www kanonikleştirme, güvenlik başlıkları, önbellek, 301'ler
  admin/            Sveltia CMS (index.html + config.yml)
  assets/img/       Logolar, portre, kitap kapağı, buluşma görselleri
  images/blog/      Blog yazısı görselleri
tests/panel/        Playwright tabanlı CMS uçtan uca testi
```

---
Canlı site: https://meliszararsiz.com · İletişim: ben@meliszararsiz.com
