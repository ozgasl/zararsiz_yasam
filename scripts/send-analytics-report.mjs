#!/usr/bin/env node
/**
 * Günlük GA4 istatistik özetini çekip Melis'e Türkçe e-posta olarak gönderir.
 *
 * Gerekli ortam değişkenleri (GitHub Secrets):
 *   GA4_PROPERTY_ID           -> GA4 sayısal mülk kimliği (örn: 123456789)
 *   GA4_SERVICE_ACCOUNT_JSON  -> Google Cloud Service Account JSON içeriği
 *   SMTP_HOST                 -> E-posta sunucusu (örn: mail.meliszararsiz.com)
 *   SMTP_PORT                 -> 465 (SSL) veya 587 (STARTTLS), varsayılan: 465
 *   SMTP_USER                 -> Gönderici e-posta hesabı
 *   SMTP_PASS                 -> Gönderici e-posta şifresi
 *   REPORT_TO_EMAIL           -> Alıcı e-posta (varsayılan: ben@meliszararsiz.com)
 *   REPORT_FROM_EMAIL         -> Görünür gönderici (varsayılan: SMTP_USER)
 *
 * Yerelde şablonu test etmek için (API/SMTP bağlanmadan):
 *   node scripts/send-analytics-report.mjs --dry-run
 */

import { createSign } from "node:crypto";
import { writeFile } from "node:fs/promises";
import nodemailer from "nodemailer";

const DRY_RUN = process.argv.includes("--dry-run");
const SITE_URL = "https://meliszararsiz.com";

function base64url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtNum(n) {
  return Number(n || 0).toLocaleString("tr-TR");
}

function istanbulDateStr(daysAgo = 0) {
  const d = new Date(Date.now() - daysAgo * 86400_000);
  return new Intl.DateTimeFormat("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "numeric",
    month: "long",
    year: "numeric",
    weekday: "long",
  }).format(d);
}

function deltaLabel(current, previous) {
  if (!previous) return current > 0 ? "yeni" : "—";
  const diff = ((current - previous) / previous) * 100;
  if (Math.abs(diff) < 1) return "aynı";
  const sign = diff > 0 ? "+" : "";
  return `${sign}${Math.round(diff)}%`;
}

async function getGoogleAccessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/analytics.readonly",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })
  );
  const sign = createSign("RSA-SHA256");
  sign.update(`${header}.${claim}`);
  const signature = sign
    .sign(sa.private_key, "base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claim}.${signature}`,
    }),
  });
  if (!res.ok) {
    throw new Error(`Google OAuth hatası (${res.status}): ${await res.text()}`);
  }
  const data = await res.json();
  return data.access_token;
}

async function runGaReport(propertyId, token, body) {
  const url = `https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(propertyId)}:runReport`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`GA4 API hatası (${res.status}): ${await res.text()}`);
  }
  return res.json();
}

function metricNums(row) {
  const vals = row?.metricValues ?? [];
  return {
    users: Number(vals[0]?.value ?? 0),
    sessions: Number(vals[1]?.value ?? 0),
    views: Number(vals[2]?.value ?? 0),
  };
}

function cleanTitle(rawTitle, pagePath) {
  if (!rawTitle || rawTitle === "(not set)") return pagePath;
  return rawTitle.replace(/\s+[—-]\s+Zararsız Yaşam$/, "").trim() || pagePath;
}

function formatSource(raw) {
  if (!raw || raw === "(direct) / (none)") return "Doğrudan giriş (link / adres çubuğu)";
  if (raw === "google / organic") return "Google Arama";
  if (raw === "bing / organic") return "Bing Arama";
  if (raw.includes("instagram")) return "Instagram";
  if (raw.includes("whatsapp")) return "WhatsApp";
  if (raw.includes("facebook")) return "Facebook";
  if (raw.includes("youtube")) return "YouTube";
  return raw;
}

async function fetchStats() {
  const propertyId = process.env.GA4_PROPERTY_ID?.trim();
  const saRaw = process.env.GA4_SERVICE_ACCOUNT_JSON?.trim();
  if (!propertyId || !saRaw) {
    throw new Error("GA4_PROPERTY_ID veya GA4_SERVICE_ACCOUNT_JSON tanımlı değil.");
  }

  const sa = JSON.parse(saRaw);
  const token = await getGoogleAccessToken(sa);

  const [dailyRes, weeklyRes, pagesRes, sourcesRes] = await Promise.all([
    // Dün ve önceki gün
    runGaReport(propertyId, token, {
      dateRanges: [{ startDate: "yesterday", endDate: "yesterday" }, { startDate: "2daysAgo", endDate: "2daysAgo" }],
      metrics: [{ name: "activeUsers" }, { name: "sessions" }, { name: "screenPageViews" }],
    }),
    // Son 7 gün toplamı
    runGaReport(propertyId, token, {
      dateRanges: [{ startDate: "7daysAgo", endDate: "yesterday" }],
      metrics: [{ name: "activeUsers" }, { name: "sessions" }, { name: "screenPageViews" }],
    }),
    // Dün en çok ziyaret edilen 8 sayfa
    runGaReport(propertyId, token, {
      dateRanges: [{ startDate: "yesterday", endDate: "yesterday" }],
      dimensions: [{ name: "pagePath" }, { name: "pageTitle" }],
      metrics: [{ name: "screenPageViews" }, { name: "activeUsers" }],
      orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
      limit: 8,
    }),
    // Son 7 gün trafik kaynakları
    runGaReport(propertyId, token, {
      dateRanges: [{ startDate: "7daysAgo", endDate: "yesterday" }],
      dimensions: [{ name: "sessionSourceMedium" }],
      metrics: [{ name: "sessions" }, { name: "activeUsers" }],
      orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
      limit: 6,
    }),
  ]);

  const dailyRows = dailyRes.rows ?? [];
  // Birden fazla dateRange verilince GA4 her aralık için ayrı satır döndürür (dateRange dimension'ı ile)
  const yesterdayRow = dailyRows.find((r) => r.dimensionValues?.[0]?.value === "date_range_0") ?? dailyRows[0];
  const prevRow = dailyRows.find((r) => r.dimensionValues?.[0]?.value === "date_range_1") ?? dailyRows[1];

  const yesterday = metricNums(yesterdayRow);
  const prevDay = metricNums(prevRow);
  const week = metricNums(weeklyRes.rows?.[0]);

  const topPages = (pagesRes.rows ?? []).map((r) => {
    const path = r.dimensionValues?.[0]?.value ?? "/";
    const title = cleanTitle(r.dimensionValues?.[1]?.value, path);
    return {
      path,
      title,
      views: Number(r.metricValues?.[0]?.value ?? 0),
      users: Number(r.metricValues?.[1]?.value ?? 0),
    };
  });

  const sources = (sourcesRes.rows ?? []).map((r) => ({
    label: formatSource(r.dimensionValues?.[0]?.value),
    sessions: Number(r.metricValues?.[0]?.value ?? 0),
    users: Number(r.metricValues?.[1]?.value ?? 0),
  }));

  return { yesterday, prevDay, week, topPages, sources };
}

function sampleStats() {
  return {
    yesterday: { users: 48, sessions: 56, views: 112 },
    prevDay: { users: 39, sessions: 44, views: 89 },
    week: { users: 312, sessions: 378, views: 740 },
    topPages: [
      { path: "/", title: "Zararsız Yaşam — Melis Zararsız", views: 42, users: 35 },
      { path: "/kitap/", title: "Kabuk — Bir Dönüşüm Hikâyesi", views: 24, users: 19 },
      { path: "/blog/mindfulnessbulusmasi/", title: "Bir An Dur: Büyükada'da Mindfulness Üzerine Bir Buluşma", views: 18, users: 15 },
      { path: "/birlikte-calisalim/", title: "Birlikte Çalışalım", views: 11, users: 9 },
      { path: "/hakkimda/", title: "Merhaba, ben Melis", views: 8, users: 7 },
    ],
    sources: [
      { label: "Instagram", sessions: 164, users: 142 },
      { label: "Google Arama", sessions: 112, users: 98 },
      { label: "Doğrudan giriş (link / adres çubuğu)", sessions: 74, users: 61 },
      { label: "WhatsApp", sessions: 28, users: 24 },
    ],
  };
}

function buildEmail(stats) {
  const tarih = istanbulDateStr(1);
  const { yesterday, prevDay, week, topPages, sources } = stats;
  const userDelta = deltaLabel(yesterday.users, prevDay.users);
  const viewDelta = deltaLabel(yesterday.views, prevDay.views);

  const subject = `Zararsız Yaşam · ${tarih} — ${fmtNum(yesterday.users)} ziyaretçi`;

  const pagesRowsHtml = topPages.length
    ? topPages
        .map(
          (p) => `
          <tr>
            <td style="padding:10px 0;border-bottom:1px solid #DACDB6;">
              <a href="${SITE_URL}${esc(p.path)}" style="color:#5C1F2A;text-decoration:none;font-weight:600;">${esc(p.title)}</a>
              <div style="font-size:12px;color:#665B4C;margin-top:2px;">${esc(p.path)}</div>
            </td>
            <td style="padding:10px 0 10px 12px;border-bottom:1px solid #DACDB6;text-align:right;white-space:nowrap;color:#2E251D;">
              <strong>${fmtNum(p.views)}</strong> <span style="font-size:12px;color:#665B4C;">görüntüleme</span>
            </td>
          </tr>`
        )
        .join("")
    : `<tr><td style="padding:12px 0;color:#665B4C;font-style:italic;">Dün için kaydedilmiş sayfa görüntülemesi yok.</td></tr>`;

  const sourcesRowsHtml = sources.length
    ? sources
        .map(
          (s) => `
          <tr>
            <td style="padding:8px 0;border-bottom:1px solid #DACDB6;color:#2E251D;">${esc(s.label)}</td>
            <td style="padding:8px 0 8px 12px;border-bottom:1px solid #DACDB6;text-align:right;white-space:nowrap;color:#665B4C;">
              <strong style="color:#2E251D;">${fmtNum(s.users)}</strong> kişi (${fmtNum(s.sessions)} oturum)
            </td>
          </tr>`
        )
        .join("")
    : `<tr><td style="padding:12px 0;color:#665B4C;font-style:italic;">Son 7 gün için kaynak verisi yok.</td></tr>`;

  const html = `<!doctype html>
<html lang="tr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F4EEE2;color:#2E251D;font-family:Georgia,'Times New Roman',serif;">
  <div style="max-width:600px;margin:0 auto;padding:28px 18px;">
    <div style="background:#5C1F2A;color:#F4E7D9;border-radius:20px 20px 0 0;padding:26px 28px;">
      <div style="font-size:11px;letter-spacing:2.5px;text-transform:uppercase;color:#D8B9A4;font-weight:bold;">Zararsız Yaşam · Günlük Özet</div>
      <h1 style="margin:8px 0 4px;font-size:24px;font-weight:normal;color:#F4E7D9;">${esc(tarih)}</h1>
      <p style="margin:0;font-size:14px;color:#E9D9CB;">meliszararsiz.com ziyaretçi özeti</p>
    </div>

    <div style="background:#EFE6D6;border:1px solid #DACDB6;border-top:0;border-radius:0 0 20px 20px;padding:26px 28px;">
      <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:10px 0;margin:0 -10px 22px;">
        <tr>
          <td width="33%" style="background:#F4EEE2;border:1px solid #DACDB6;border-radius:14px;padding:14px;text-align:center;">
            <div style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#665B4C;">Dün Ziyaretçi</div>
            <div style="font-size:28px;color:#5C1F2A;margin:6px 0 2px;">${fmtNum(yesterday.users)}</div>
            <div style="font-size:12px;color:#665B4C;">önceki güne göre ${esc(userDelta)}</div>
          </td>
          <td width="33%" style="background:#F4EEE2;border:1px solid #DACDB6;border-radius:14px;padding:14px;text-align:center;">
            <div style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#665B4C;">Sayfa Okuma</div>
            <div style="font-size:28px;color:#5C1F2A;margin:6px 0 2px;">${fmtNum(yesterday.views)}</div>
            <div style="font-size:12px;color:#665B4C;">önceki güne göre ${esc(viewDelta)}</div>
          </td>
          <td width="33%" style="background:#5E5E44;border-radius:14px;padding:14px;text-align:center;color:#F1EAD9;">
            <div style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#E2DDD0;">Son 7 Gün</div>
            <div style="font-size:28px;color:#F1EAD9;margin:6px 0 2px;">${fmtNum(week.users)}</div>
            <div style="font-size:12px;color:#E2DDD0;">${fmtNum(week.views)} görüntüleme</div>
          </td>
        </tr>
      </table>

      <h2 style="font-size:18px;font-weight:normal;color:#2E251D;margin:0 0 10px;">Dün En Çok Bakılan Sayfalar</h2>
      <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-bottom:24px;font-size:15px;">
        ${pagesRowsHtml}
      </table>

      <h2 style="font-size:18px;font-weight:normal;color:#2E251D;margin:0 0 10px;">Son 7 Günde Nereden Geldiler?</h2>
      <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-bottom:22px;font-size:14px;">
        ${sourcesRowsHtml}
      </table>

      <div style="border-top:1px solid #DACDB6;padding-top:16px;font-size:12px;color:#665B4C;text-align:center;">
        Bu özet her sabah Google Analytics (GA4) verilerinden otomatik hazırlanır ·
        <a href="${SITE_URL}" style="color:#5C1F2A;">meliszararsiz.com</a>
      </div>
    </div>
  </div>
</body>
</html>`;

  const text = [
    `ZARARSIZ YAŞAM · GÜNLÜK ÖZET (${tarih})`,
    "",
    `Dün ziyaretçi: ${fmtNum(yesterday.users)} (önceki güne göre ${userDelta})`,
    `Dün sayfa okuma: ${fmtNum(yesterday.views)} (önceki güne göre ${viewDelta})`,
    `Son 7 gün: ${fmtNum(week.users)} kişi, ${fmtNum(week.views)} sayfa görüntüleme`,
    "",
    "Dün En Çok Bakılan Sayfalar:",
    ...topPages.map((p, idx) => `  ${idx + 1}. ${p.title} (${p.path}) — ${fmtNum(p.views)} görüntüleme`),
    "",
    "Son 7 Günde Nereden Geldiler:",
    ...sources.map((s) => `  - ${s.label}: ${fmtNum(s.users)} kişi (${fmtNum(s.sessions)} oturum)`),
  ].join("\n");

  return { subject, html, text };
}

async function sendMail({ subject, html, text }) {
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT || 465);
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  const to = process.env.REPORT_TO_EMAIL?.trim() || "ben@meliszararsiz.com";
  const from = process.env.REPORT_FROM_EMAIL?.trim() || user;

  if (!host || !user || !pass) {
    throw new Error("SMTP_HOST, SMTP_USER veya SMTP_PASS tanımlı değil.");
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  const info = await transporter.sendMail({
    from: `"Zararsız Yaşam İstatistik" <${from}>`,
    to,
    subject,
    text,
    html,
  });
  console.log(`Rapor e-postası gönderildi (${to}) — messageId: ${info.messageId}`);
}

async function main() {
  if (DRY_RUN) {
    const email = buildEmail(sampleStats());
    const outPath = "/tmp/zararsiz-analytics-preview.html";
    await writeFile(outPath, email.html, "utf8");
    console.log(`[dry-run] Konu: ${email.subject}`);
    console.log(`[dry-run] HTML önizleme yazıldı: ${outPath}`);
    return;
  }

  const required = ["GA4_PROPERTY_ID", "GA4_SERVICE_ACCOUNT_JSON", "SMTP_HOST", "SMTP_USER", "SMTP_PASS"];
  const missing = required.filter((k) => !process.env[k]?.trim());
  if (missing.length) {
    const msg = `Eksik GitHub Secrets: ${missing.join(", ")}`;
    if (process.env.GITHUB_EVENT_NAME === "schedule") {
      console.log(`${msg} — kurulum tamamlanana kadar zamanlanmış çalışma atlandı.`);
      return;
    }
    console.error(msg);
    process.exit(1);
  }

  const stats = await fetchStats();
  const email = buildEmail(stats);
  await sendMail(email);
}

main().catch((err) => {
  console.error("Günlük rapor hatası:", err);
  process.exit(1);
});
