// Turns website content into safe HTML. All text is escaped and links are checked.
import { CONTENT } from './templates.js';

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
      if (s.type === 'list') {
        clean.items = (Array.isArray(s.items) ? s.items : [])
          .slice(0, MAX_ITEMS)
          .map((item) => ({ title: clip(item?.title, 80), text: clip(item?.text, 300) }));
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

function renderSection(s) {
  const e = escapeHtml;
  const title = s.title ? `<h2>${e(s.title)}</h2>` : '';
  if (s.type === 'hero') {
    const link = safeLink(s.link);
    const button = !s.button ? ''
      : link ? `<a class="s-button" href="${e(link)}" rel="noopener nofollow">${e(s.button)}</a>`
        : `<em class="s-button">${e(s.button)}</em>`;
    return `<div class="s-hero"><h1>${e(s.title)}</h1><p>${e(s.text)}</p>${button}</div>`;
  }
  if (s.type === 'text') return `<section>${title}<p class="s-body">${e(s.body)}</p></section>`;
  if (s.type === 'list') {
    const items = s.items.map((i) => `<li><h3>${e(i.title)}</h3><p>${e(i.text)}</p></li>`).join('');
    return `<section>${title}<ul class="s-items">${items}</ul></section>`;
  }
  if (s.type === 'gallery') return `<section>${title}<div class="s-gallery"><i></i><i></i><i></i><i></i></div></section>`;
  const lines = [s.phone, s.email, s.location].filter(Boolean).map((line) => `<p>${e(line)}</p>`).join('');
  return `<section>${title}${lines}</section>`;
}

export function renderPage({ name, category, style, palette, sections }) {
  const clean = cleanSections(sections);
  const look = STYLES.includes(style) ? style : 'classic';
  const colour = PALETTES.includes(palette) ? palette : 'default';
  const nav = clean.filter((s) => s.type !== 'hero' && s.title).map((s) => escapeHtml(s.title)).join(' · ');
  return `<div class="site s-${look} c-${knownCategory(category)} p-${colour}">
    <header><b>${escapeHtml(name)}</b><span>${nav}</span></header>
    ${clean.map(renderSection).join('')}
    <footer>© ${escapeHtml(name)}</footer>
  </div>`;
}

export function renderSite(name, category, style) {
  return renderPage({ name, category, style, sections: defaultSections(name, category) });
}
