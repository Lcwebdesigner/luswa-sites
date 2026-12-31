import { supabase } from './supabase.js';
import { renderPage, defaultSections, cleanSections, PALETTES, SECTION_TYPES, FIELDS, MAX_SECTIONS, MAX_ITEMS } from '/shared/render.js';

const $ = (id) => document.getElementById(id);
const saveButton = $('save');
let website, style, pageId, sections;
let changes = 0;
let savedChanges = 0;

function show(text, isError = false) {
  $('message').textContent = text;
  $('message').classList.toggle('error', isError);
}

function check({ data, error }) {
  if (error) throw error;
  return data;
}

function changed() {
  changes += 1;
  saveButton.disabled = false;
  show('Unsaved changes.');
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const button = (text, onclick, extra = {}) => el('button', { type: 'button', textContent: text, onclick, ...extra });

function field(object, key, label, max, long) {
  const input = el(long ? 'textarea' : 'input', { value: object[key] || '', maxLength: max });
  if (long) input.rows = 5;
  input.addEventListener('input', () => { object[key] = input.value; changed(); });
  return el('label', {}, label, input);
}

function redraw() {
  changed();
  drawSections();
}

function move(index, step) {
  const [section] = sections.splice(index, 1);
  sections.splice(index + step, 0, section);
  redraw();
}

function block(section, index) {
  const name = SECTION_TYPES[section.type];
  const head = el('div', { className: 'block-head' }, el('b', { textContent: name }),
    button('↑', () => move(index, -1), { disabled: index === 0, ariaLabel: 'Move up' }),
    button('↓', () => move(index, 1), { disabled: index === sections.length - 1, ariaLabel: 'Move down' }),
    button('Delete', () => {
      if (confirm(`Delete the ${name} section?`)) { sections.splice(index, 1); redraw(); }
    }));
  const node = el('div', { className: 'block' }, head,
    ...FIELDS[section.type].map(([key, label, max, long]) => field(section, key, label, max, long)));
  if (section.type === 'list') {
    section.items.forEach((item, i) => node.append(el('div', { className: 'item' },
      field(item, 'title', `Item ${i + 1} name`, 80),
      field(item, 'text', 'Details or price', 300),
      button('Remove item', () => { section.items.splice(i, 1); redraw(); }, { className: 'small' }))));
    node.append(button('Add item', () => { section.items.push({ title: '', text: '' }); redraw(); },
      { className: 'small', disabled: section.items.length >= MAX_ITEMS }));
  }
  if (section.type === 'gallery') node.append(el('p', { className: 'note', textContent: 'Photo upload arrives in the next update.' }));
  return node;
}

function drawSections() {
  $('sections').replaceChildren(...sections.map(block));
  $('add').disabled = sections.length >= MAX_SECTIONS;
}

function drawPalettes() {
  $('palettes').replaceChildren(...PALETTES.map((name) => button('', () => {
    website.palette = name;
    changed();
    drawPalettes();
  }, { className: `swatch w-${name}`, ariaLabel: `${name} colour`, ariaPressed: String(website.palette === name) })));
}

function setView(view) {
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
  const preview = $('preview');
  $('edit').hidden = view !== 'edit';
  preview.hidden = view === 'edit';
  if (view === 'edit') return;
  preview.className = `preview ${view}`;
  preview.innerHTML = renderPage({ // escaped by renderPage
    name: website.name, category: website.category_id, style, palette: website.palette, sections,
  });
  // Shrink the 1000px desktop layout to fit the screen.
  const site = preview.firstElementChild;
  if (view === 'desktop') site.style.zoom = Math.min(1, preview.clientWidth / 1000);
}

async function save() {
  saveButton.disabled = true;
  show('Saving…');
  const version = changes;
  try {
    const clean = cleanSections(sections);
    if (pageId) {
      check(await supabase.from('website_pages').update({ sections: clean }).eq('id', pageId).select('id').single());
    } else {
      pageId = check(await supabase.from('website_pages')
        .insert({ website_id: website.id, sections: clean }).select('id').single()).id;
    }
    check(await supabase.from('websites').update({ palette: website.palette }).eq('id', website.id).select('id').single());
    savedChanges = version;
    if (changes === version) show('Saved.');
    else { saveButton.disabled = false; show('Unsaved changes.'); }
  } catch (error) {
    saveButton.disabled = false;
    show(error.message || 'Could not save. Please try again.', true);
  }
}

saveButton.addEventListener('click', save);
$('add').addEventListener('click', () => {
  sections.push(cleanSections([{ type: $('new-type').value }])[0]);
  redraw();
  $('sections').lastElementChild.scrollIntoView({ behavior: 'smooth' });
});
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
window.addEventListener('beforeunload', (event) => {
  if (changes !== savedChanges) event.preventDefault();
});

async function start() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { location.replace('/login'); return; }
  website = check(await supabase.from('websites')
    .select('id, name, category_id, template_id, palette').order('created_at').limit(1))[0];
  if (!website) { location.replace('/create'); return; }
  if (!website.template_id) { location.replace('/templates'); return; }
  style = website.template_id.endsWith('-bold') ? 'bold' : 'classic';

  const page = check(await supabase.from('website_pages')
    .select('id, sections').eq('website_id', website.id).eq('slug', ''))[0];
  pageId = page?.id;
  sections = page ? cleanSections(page.sections) : defaultSections(website.name, website.category_id);

  Object.entries(SECTION_TYPES).forEach(([value, text]) => $('new-type').add(new Option(text, value)));
  drawPalettes();
  drawSections();
  $('edit').hidden = false;
  saveButton.disabled = Boolean(page);
  show(page ? '' : 'Replace the sample text with your own, then tap Save.');
}

start().catch((error) => show(error.message || 'Could not connect. Please reload.', true));
