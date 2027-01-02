import { renderPage, escapeHtml } from '../public/shared/render.js';
import { SUPABASE_URL, SUPABASE_KEY } from '../public/assets/js/config.js';

const MAIN_URL = 'https://webbuilder.luswaclinton.online';
const PLATFORM = ['www', 'webbuilder', 'websitebuilder'];
const TENANT = /^([a-z0-9-]+)\.(luswaclinton\.online)$/;

// Continue to the normal Luswa Sites files (what next() from @vercel/functions does).
const carryOn = () => new Response(null, { headers: { 'x-middleware-next': '1' } });

function page(status, title, body, description = '') {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(description)}">
<link rel="stylesheet" href="/shared/tenant.css"><link rel="stylesheet" href="/shared/site.css"></head>
<body>${body}</body></html>`;
  return new Response(html, { status, headers: {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'public, max-age=0, must-revalidate',
    'x-content-type-options': 'nosniff',
    // Customer pages never run scripts.
    'content-security-policy': `default-src 'none'; style-src 'self'; img-src 'self' ${SUPABASE_URL}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  } });
}

const notice = (status, title, text) =>
  page(status, title, `<main class="notice"><h1>${title}</h1><p>${text}</p><a href="${MAIN_URL}">Luswa Sites</a></main>`);

export async function handle(request) {
  const host = (request.headers.get('host') || '').toLowerCase().split(':')[0];
  const match = TENANT.exec(host);
  if (!match || PLATFORM.includes(match[1])) return carryOn();

  let site;
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_published_site`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ p_host: host }),
    });
    if (!response.ok) throw new Error(`Database answered ${response.status}`);
    site = await response.json();
  } catch (error) {
    console.error(error);
    return notice(503, 'Please try again', 'This website could not be loaded just now.');
  }
  if (!site) return notice(404, 'Nothing here yet', 'No website is published at this address.');

  const slug = new URL(request.url).pathname.replace(/^\/|\/$/g, '');
  const current = site.pages.find((p) => p.slug === slug);
  if (!current) return notice(404, 'Page not found', '<a href="/">Go to the home page</a>');

  // Visitors never see an empty gallery's placeholder boxes.
  const sections = current.sections.filter((s) => s.type !== 'gallery' || s.images?.length);
  const body = renderPage({ ...site, sections, current: slug });
  // Premium websites drop the badge. Every website keeps the report link.
  const badge = site.premium ? '' : `<a href="${MAIN_URL}">Made with Luswa Sites</a> · `;
  const credit = `<p class="credit">${badge}<a href="${MAIN_URL}/report?site=${encodeURIComponent(host)}">Report this site</a></p>`;
  const hero = current.sections.find((s) => s.type === 'hero');
  return page(200, slug ? `${current.title} | ${site.name}` : site.name, body + credit, hero?.text || '');
}
