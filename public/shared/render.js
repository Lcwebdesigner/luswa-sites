// Turns website content into safe HTML. All text is escaped and links are checked.
import { CONTENT } from './templates.js';
import { SUPABASE_URL } from '../assets/js/config.js';

const STYLES = ['classic', 'bold'];
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const PALETTES = ['default', 'green', 'blue', 'red', 'purple', 'black', 'gold', 'teal'];
export const SECTION_TYPES = { hero: 'Top banner', text: 'Text', list: 'List (services, products, menu)', gallery: 'Gallery', contact: 'Contact' };
export const FIELDS = {
  hero: [['title', 'Heading', 80], ['text', 'Short line', 200], ['button', 'Button words', 30], ['link', 'Button link: WhatsApp number or https:// address', 200]],
  text: [['title', 'Heading', 80], ['body', 'Paragraph', 2000, true]],
  list: [['title', 'Heading', 80]],
  gallery: [['title', 'Heading', 80]],
  contact: [['title', 'Heading', 80], ['phone', 'Phone', 30], ['email', 'Email', 100], ['location', 'Location', 150]],
};
export const MAX_SECTIONS = 20;
export const MAX_ITEMS = 24;
export const MAX_PHOTOS = 12;
export const IMAGE_SECTIONS = ['hero', 'text'];

const IMAGE_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/;
const cleanImage = (path) => (typeof path === 'string' && IMAGE_PATH.test(path) ? path : '');
export const imageUrl = (path) => `${SUPABASE_URL}/storage/v1/object/public/site-images/${path}`;
const img = (path, alt, extra = '') => `<img ${extra} src="${escapeHtml(imageUrl(path))}" alt="${escapeHtml(alt || '')}" loading="lazy">`;

export function imagesIn(sections) {
  return cleanSections(sections)
    .flatMap((s) => [s.image, ...(s.images || []), ...(s.items || []).map((i) => i.image)])
    .filter(Boolean);
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ENTITIES[char]);
}

// Only web, phone and email links are allowed. A plain number becomes WhatsApp.
export function safeLink(value) {
  const link = String(value || '').trim();
  if (/^\+?[0-9 ]{9,16}$/.test(link)) {
    const digits = link.replace(/\D/g, '').replace(/^0/, '254');
    return `https://wa.me/${digits}`;
  }
  return /^(https:\/\/|mailto:|tel:)[^\s]+$/i.test(link) ? link : '';
}

const clip = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');

// Accept only known section types and fields.
export function cleanSections(sections) {
  if (!Array.isArray(sections)) return [];
  return sections
    .filter((s) => s && Object.hasOwn(FIELDS, s.type))
    .slice(0, MAX_SECTIONS)
    .map((s) => {
      const clean = { type: s.type };
      for (const [key, , max] of FIELDS[s.type]) clean[key] = clip(s[key], max);
      if (IMAGE_SECTIONS.includes(s.type)) clean.image = cleanImage(s.image);
      if (s.type === 'gallery') {
        clean.images = (Array.isArray(s.images) ? s.images : []).map(cleanImage).filter(Boolean).slice(0, MAX_PHOTOS);
      }
      if (s.type === 'list') {
        clean.items = (Array.isArray(s.items) ? s.items : [])
          .slice(0, MAX_ITEMS)
          .map((item) => ({ title: clip(item?.title, 80), text: clip(item?.text, 1000), image: cleanImage(item?.image) }));
      }
      return clean;
    });
}

const knownCategory = (category) => (Object.hasOwn(CONTENT, category) ? category : 'other');

export function defaultSections(name, category) {
  const content = CONTENT[knownCategory(category)];
  return cleanSections([
    { type: 'hero', title: name, text: content.tagline, button: content.button, link: '' },
    { type: 'text', title: 'About', body: content.about },
    { type: 'list', title: content.listTitle, items: content.items.map(([title, text]) => ({ title, text })) },
    ...(content.gallery ? [{ type: 'gallery', title: 'Gallery' }] : []),
    { type: 'contact', title: 'Contact', phone: 'Your phone number', email: 'Your email', location: 'Your location' },
  ]);
}

const EMAIL = /^[^\s@<>"'?]+@[^\s@<>"'?]+\.[^\s@<>"'?]+$/;
const link = (href, text, cls = '') => `<a class="${cls}" href="${escapeHtml(href)}" rel="noopener nofollow">${escapeHtml(text)}</a>`;

function renderContact(s) {
  const e = escapeHtml;
  const phone = /^\+?[0-9 ]{9,16}$/.test(s.phone.trim()) ? s.phone.trim() : '';
  const rows = [
    s.phone && ['Phone', phone ? link(`tel:${phone.replace(/ /g, '')}`, s.phone) : e(s.phone)],
    s.email && ['Email', EMAIL.test(s.email.trim()) ? link(`mailto:${s.email.trim()}`, s.email) : e(s.email)],
    s.location && ['Location', e(s.location)],
  ].filter(Boolean).map(([label, value]) => `<div><small>${label}</small><p>${value}</p></div>`).join('');
  const chat = phone ? link(safeLink(phone), 'Chat on WhatsApp', 's-button') : '';
  return `<div class="s-contact">${rows}</div>${chat}`;
}

function renderSection(s) {
  const e = escapeHtml;
  const title = s.title ? `<h2>${e(s.title)}</h2>` : '';
  if (s.type === 'hero') {
    const href = safeLink(s.link);
    const button = !s.button ? ''
      : href ? link(href, s.button, 's-button') : `<em class="s-button">${e(s.button)}</em>`;
    const photo = s.image ? img(s.image, '', 'class="s-cover"') : '';
    return `<div class="s-hero${photo ? ' has-photo' : ''}">${photo}<div class="s-hero-text"><h1>${e(s.title)}</h1><p>${e(s.text)}</p>${button}</div></div>`;
  }
  if (s.type === 'text') {
    const photo = s.image ? img(s.image, s.title) : '';
    return `<section><div class="s-split${photo ? ' has-photo' : ''}"><div>${title}<p class="s-body">${e(s.body)}</p></div>${photo}</div></section>`;
  }
  if (s.type === 'list') {
    const items = s.items.map((i) => `<li>${i.image ? img(i.image, i.title) : ''}<div><h3>${e(i.title)}</h3><p>${e(i.text)}</p></div></li>`).join('');
    return `<section class="s-alt">${title}<ul class="s-items">${items}</ul></section>`;
  }
  if (s.type === 'gallery') {
    const photos = s.images.length ? s.images.map((path) => img(path, s.title)).join('') : '<i></i><i></i><i></i><i></i>';
    return `<section>${title}<div class="s-gallery">${photos}</div></section>`;
  }
  return `<section class="s-alt">${title}${renderContact(s)}</section>`;
}

export function renderPage({ name, category, style, palette, sections, pages = [], current = '' }) {
  const e = escapeHtml;
  const clean = cleanSections(sections);
  const look = STYLES.includes(style) ? style : 'classic';
  const colour = PALETTES.includes(palette) ? palette : 'default';
  // With several pages the menu links to them. With one page it lists the sections.
  const menu = pages.length > 1
    ? pages.map((p) => `<a href="/${e(p.slug)}" data-page="${e(p.slug)}"${p.slug === current ? ' aria-current="page"' : ''}>${e(p.title)}</a>`).join('')
    : clean.filter((s) => s.type !== 'hero' && s.title).map((s) => `<span>${e(s.title)}</span>`).join('');
  return `<div class="site s-${look} c-${knownCategory(category)} p-${colour}">
    <header><b>${e(name)}</b><nav>${menu}</nav></header>
    ${clean.map(renderSection).join('')}
    <footer><b>${e(name)}</b><p>© ${new Date().getFullYear()} ${e(name)}</p></footer>
  </div>`;
}

export function renderSite(name, category, style) {
  return renderPage({ name, category, style, sections: defaultSections(name, category) });
}
