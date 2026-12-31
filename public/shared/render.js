// Turns a site name, website type and style into safe HTML. All text is escaped.
import { CONTENT } from './templates.js';

const STYLES = ['classic', 'bold'];
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ENTITIES[char]);
}

export function renderSite(name, category, style) {
  const known = Object.hasOwn(CONTENT, category) ? category : 'other';
  const content = CONTENT[known];
  const e = escapeHtml;
  const items = content.items
    .map(([title, text]) => `<li><h3>${e(title)}</h3><p>${e(text)}</p></li>`)
    .join('');
  const gallery = content.gallery
    ? '<section><h2>Gallery</h2><div class="s-gallery"><i></i><i></i><i></i><i></i></div></section>'
    : '';
  return `<div class="site s-${STYLES.includes(style) ? style : 'classic'} c-${known}">
    <header><b>${e(name)}</b><span>About · ${e(content.listTitle)} · Contact</span></header>
    <div class="s-hero"><h1>${e(name)}</h1><p>${e(content.tagline)}</p><em>${e(content.button)}</em></div>
    <section><h2>About</h2><p>${e(content.about)}</p></section>
    <section><h2>${e(content.listTitle)}</h2><ul class="s-items">${items}</ul></section>
    ${gallery}
    <section><h2>Contact</h2><p>Your phone number · Your email · Your location</p></section>
    <footer>© ${e(name)}</footer>
  </div>`;
}
