// Link previews for shared homes (Vercel serverless function).
//
// WhatsApp, Facebook, Telegram and similar apps build a preview by reading a
// page's HTML without running JavaScript, so the single-page app can't give
// them per-home details. vercel.json sends only those preview bots, on
// /homes/:id, to this function; real visitors always get the normal app.
// If the API is slow (asleep) or the home isn't found, a generic preview is
// returned so sharing never fails.

const SITE = 'https://student-home-iota.vercel.app';
const API = process.env.PREVIEW_API_URL || 'https://student-nest-api.onrender.com/api';
const FETCH_TIMEOUT_MS = 6000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GENERIC = {
  title: 'Student Nest: student homes near campus',
  description: 'Find student accommodation near your campus in Zambia and contact landlords directly.',
  image: `${SITE}/logo.png`,
};

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (value) => `K${Number(value).toLocaleString('en-ZM', { maximumFractionDigits: 0 })}`;

/** 1200x630 JPEG crop of a Cloudinary photo (the size preview cards use). */
export function previewImage(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return GENERIC.image;
    if (parsed.hostname === 'res.cloudinary.com' && parsed.pathname.includes('/image/upload/')) {
      parsed.pathname = parsed.pathname.replace('/image/upload/', '/image/upload/f_jpg,q_auto,c_fill,g_auto,w_1200,h_630/');
    }
    return parsed.href;
  } catch {
    return GENERIC.image;
  }
}

/** Title, description and image for a home, from the public listing data. */
export function describeHome(home) {
  const prices = (home.rooms || []).map((r) => Number(r.price_per_month)).filter(Number.isFinite);
  const parts = [
    prices.length ? `From ${money(Math.min(...prices))} / month` : null,
    home.school_name ? `near ${home.school_name}` : null,
    home.is_verified ? 'Verified by Student Nest' : null,
  ].filter(Boolean);
  const photo = (home.photos || []).find((p) => p.is_cover) || (home.photos || [])[0];
  return {
    title: `${home.title} | Student Nest`,
    description: parts.length ? `${parts.join(' · ')}. ${home.address || ''}`.trim() : GENERIC.description,
    image: photo?.url ? previewImage(photo.url) : GENERIC.image,
  };
}

export function renderPage({ title, description, image }, url) {
  const t = escapeHtml(title); const d = escapeHtml(description); const i = escapeHtml(image); const u = escapeHtml(url);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>${t}</title>
<meta name="description" content="${d}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Student Nest">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:image" content="${i}">
<meta property="og:url" content="${u}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${t}">
<meta name="twitter:description" content="${d}">
<meta name="twitter:image" content="${i}">
<link rel="canonical" href="${u}">
</head><body><a href="${u}">${t}</a></body></html>`;
}

export default async function handler(req, res, { fetchImpl = globalThis.fetch } = {}) {
  const id = String(req.query?.id || '');
  const url = `${SITE}/homes/${encodeURIComponent(id)}`;
  let meta = GENERIC;
  if (UUID.test(id)) {
    try {
      const response = await fetchImpl(`${API}/properties/${id}`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (response.ok) {
        const { property } = await response.json();
        if (property) meta = describeHome(property);
      }
    } catch { /* API asleep or unreachable: fall back to the generic preview */ }
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  // Cache good previews at Vercel's edge for an hour; generic fallbacks only briefly.
  res.setHeader('Cache-Control', meta === GENERIC ? 'public, s-maxage=60' : 'public, s-maxage=3600, stale-while-revalidate=86400');
  res.status(200).send(renderPage(meta, url));
}
