import { existsSync } from "node:fs";
import { join } from "node:path";

const PUBLIC_DIR = join(process.cwd(), "public");

/** Yerel (/...) görsel yolunun public/ içinde gerçekten var olup olmadığını kontrol eder. */
export function publicFileExists(src) {
  if (!src || !String(src).startsWith("/")) return false;
  try {
    const decoded = decodeURIComponent(String(src).replace(/^\/+/, ""));
    if (decoded.includes("..")) return false;
    return existsSync(join(PUBLIC_DIR, decoded));
  } catch {
    return false;
  }
}

/**
 * Yazı gövdesindeki (Markdown ya da zengin metinden gelen HTML) ilk GEÇERLİ
 * görselin yolunu bulur. "Kapak Görseli" alanı panelde yok; Melis fotoğrafı
 * doğrudan yazının içine ekliyor, bu yüzden anasayfa kartlarında kapak boşsa
 * buna düşüyoruz. Diskte bulunmayan eski görsel referanslarını atlar.
 */
export function firstImage(body) {
  if (!body) return null;
  const candidates = [];
  for (const m of body.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
    const raw = m[1].trim();
    const cleaned = raw.startsWith("<") && raw.includes(">")
      ? raw.slice(1, raw.indexOf(">"))
      : raw.split(/\s+/)[0];
    if (cleaned) candidates.push(cleaned);
  }
  for (const m of body.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)) {
    if (m[1]) candidates.push(m[1].trim());
  }
  for (const src of candidates) {
    if (/^https?:\/\//i.test(src)) return src;
    if (src.startsWith("/") && publicFileExists(src)) return src;
  }
  return null;
}

export function slugify(str) {
  const map = { "ı": "i", "İ": "i", "ş": "s", "Ş": "s", "ğ": "g", "Ğ": "g", "ü": "u", "Ü": "u", "ö": "o", "Ö": "o", "ç": "c", "Ç": "c" };
  return String(str)
    .replace(/[ıİşŞğĞüÜöÖçÇ]/g, (c) => map[c] || c)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Duyurudaki "Detay Linki" alanı yalnızca gerçek bir adresse bağlantı olur:
 * "/..." (tek eğik çizgi) ya da "http(s)://...". "//..." gibi protokol-göreli
 * adresler ve düz metinler ("adalar müzesi") bağlantı olmaz.
 */
export function safeLink(value) {
  if (!value) return undefined;
  const v = String(value).trim();
  if (!v) return undefined;
  return /^(https?:\/\/|\/(?!\/))/.test(v) ? v : undefined;
}

/** Site içi göreli linklere base önekini ekler (GitHub Pages önizlemesi için). */
export function resolveLink(link, base = "/") {
  if (!link) return undefined;
  if (/^https?:\/\//i.test(link)) return link;
  if (link.startsWith("/")) return `${base}${link.replace(/^\/+/, "")}`;
  return link;
}

/**
 * Blog kategorilerini slug bazında tekilleştirir ("Etkinlik" ile "etkinlik"
 * çakışıp birbirini ezmesin). Görünen ad olarak en sık kullanılan yazımı
 * seçer ve Türkçe alfabeye göre sıralar.
 */
export function groupCategories(posts) {
  const map = new Map();
  for (const post of posts) {
    const seenInPost = new Set();
    for (const raw of post.data.categories ?? []) {
      const clean = String(raw).trim();
      if (!clean) continue;
      const slug = slugify(clean);
      if (!slug) continue;
      let entry = map.get(slug);
      if (!entry) {
        entry = { slug, counts: new Map(), posts: [] };
        map.set(slug, entry);
      }
      entry.counts.set(clean, (entry.counts.get(clean) ?? 0) + 1);
      if (!seenInPost.has(slug)) {
        seenInPost.add(slug);
        entry.posts.push(post);
      }
    }
  }
  return [...map.values()]
    .map((entry) => {
      // En çok geçen yazımı (eşitlikte büyük harfle başlayanı) tercih et
      const name = [...entry.counts.entries()].sort((a, b) => {
        if (b[1] !== a[1]) return b[1] - a[1];
        const aCap = a[0][0] === a[0][0].toUpperCase() ? 1 : 0;
        const bCap = b[0][0] === b[0][0].toUpperCase() ? 1 : 0;
        return bCap - aCap;
      })[0][0];
      return {
        slug: entry.slug,
        name,
        posts: entry.posts.sort(
          (a, b) => new Date(b.data.date).valueOf() - new Date(a.data.date).valueOf()
        ),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "tr"));
}

/** Markdown / HTML gövdesinden meta description için düz metin özeti çıkarır. */
export function excerpt(body, maxLen = 155) {
  if (!body) return "";
  const plain = String(body)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[(?:\/?)(?:caption|video|audio|gallery|embed)[^\]]*\]/gi, " ")
    .replace(/<figure[\s\S]*?<\/figure>/gi, " ")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[#*_`>~]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= maxLen) return plain;
  const cut = plain.slice(0, maxLen);
  const sp = cut.lastIndexOf(" ");
  return (sp > maxLen * 0.6 ? cut.slice(0, sp) : cut).replace(/[.,;:!?-]+$/, "") + "…";
}
