import { supabase } from './supabase.js';
import { renderPage, defaultSections, cleanSections, imagesIn, imageUrl, IMAGE_SECTIONS, PALETTES, SECTION_TYPES, FIELDS, MAX_SECTIONS, MAX_ITEMS, MAX_PHOTOS } from '/shared/render.js';
import { preparePhoto } from './photo.js';

const $ = (id) => document.getElementById(id);
const saveButton = $('save');
let maxPages = 5; // the database enforces the real limit
const bucket = () => supabase.storage.from('site-images');
let website, style, userId, sections;
let pages = []; // home page first
let current;
let deletedPages = [];
let hostname = '';
let published = false;
let saving = false;
const seenImages = new Set();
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
  saveButton.disabled = saving;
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

async function upload(files, room, use) {
  const chosen = [...files].slice(0, room);
  try {
    for (const [i, file] of chosen.entries()) {
      show(`Uploading photo ${i + 1} of ${chosen.length}…`);
      const path = `${userId}/${crypto.randomUUID()}.jpg`;
      const { error } = await bucket().upload(path, await preparePhoto(file), { contentType: 'image/jpeg', cacheControl: '31536000' });
      if (error) {
        throw new Error(/row-level security|policy/i.test(error.message)
          ? 'Upload refused. You may have reached your plan\'s photo limit: remove some and tap Save.' : error.message);
      }
      seenImages.add(path);
      use(path);
      redraw();
    }
  } catch (error) {
    show(error.message || 'Could not upload. Please try again.', true);
  }
}

function picker(text, multiple, onFiles) {
  const input = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple });
  input.addEventListener('change', () => { onFiles([...input.files]); input.value = ''; });
  return el('label', { className: 'pick' }, text, input);
}

const thumb = (path, onRemove) => el('figure', {},
  el('img', { src: imageUrl(path), alt: 'Uploaded photo' }), button('Remove', onRemove));

function photoField(object, label) {
  const node = el('div', { className: 'photo' }, el('b', { textContent: label }));
  if (object.image) node.append(el('div', { className: 'thumbs' }, thumb(object.image, () => { object.image = ''; redraw(); })));
  node.append(picker(object.image ? 'Change photo' : 'Add photo', false, (files) => upload(files, 1, (path) => { object.image = path; })));
  return node;
}

function galleryField(section) {
  const node = el('div', { className: 'photo' }, el('b', { textContent: `Photos (${section.images.length} of ${MAX_PHOTOS})` }),
    el('div', { className: 'thumbs' }, ...section.images.map((path, i) => thumb(path, () => { section.images.splice(i, 1); redraw(); }))));
  const room = MAX_PHOTOS - section.images.length;
  if (room > 0) node.append(picker('Add photos', true, (files) => upload(files, room, (path) => { section.images.push(path); })));
  return node;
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
      field(item, 'text', website.category_id === 'portfolio' ? 'Details' : 'Details or price', 1000, true),
      photoField(item, 'Item photo'),
      button('Remove item', () => { section.items.splice(i, 1); redraw(); }, { className: 'small' }))));
    node.append(button('Add item', () => { section.items.push({ title: '', text: '', image: '' }); redraw(); },
      { className: 'small', disabled: section.items.length >= MAX_ITEMS }));
  }
  if (IMAGE_SECTIONS.includes(section.type)) node.append(photoField(section, section.type === 'hero' ? 'Background photo' : 'Photo'));
  if (section.type === 'gallery') node.append(galleryField(section));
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

function drawPages() {
  const index = pages.indexOf(current);
  $('page').replaceChildren(...pages.map((p, i) => new Option(p.title, i, false, p === current)));
  $('page-add').disabled = pages.length >= maxPages;
  $('page-up').disabled = index <= 1;
  $('page-down').disabled = index === 0 || index === pages.length - 1;
  $('page-delete').disabled = index === 0;
}

function openPage(page) {
  current = page;
  sections = page.sections;
  drawPages();
  drawSections();
}

function askName(question, start = '') {
  return (prompt(question, start) || '').trim().slice(0, 60);
}

function newSlug(title) {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36) || 'page';
  let slug = base;
  for (let n = 2; pages.some((p) => p.slug === slug); n += 1) slug = `${base}-${n}`;
  return slug;
}

function movePage(step) {
  const index = pages.indexOf(current);
  pages.splice(index, 1);
  pages.splice(index + step, 0, current);
  changed();
  drawPages();
}

$('page').addEventListener('change', () => openPage(pages[$('page').value]));
$('page-add').addEventListener('click', () => {
  const title = askName('Name of the new page (for example: Services)');
  if (!title || pages.length >= maxPages) return;
  const page = { slug: newSlug(title), title, sections: cleanSections([{ type: 'text', title }]) };
  pages.push(page);
  changed();
  openPage(page);
});
$('page-rename').addEventListener('click', () => {
  const title = askName('Page name in the menu', current.title);
  if (!title) return;
  current.title = title;
  changed();
  drawPages();
});
$('page-up').addEventListener('click', () => movePage(-1));
$('page-down').addEventListener('click', () => movePage(1));
$('page-delete').addEventListener('click', () => {
  if (!confirm(`Delete the page "${current.title}"? This happens when you tap Save.`)) return;
  if (current.id) deletedPages.push(current.id);
  pages.splice(pages.indexOf(current), 1);
  changed();
  openPage(pages[0]);
});
$('preview').addEventListener('click', (event) => {
  const target = event.target.closest('a');
  if (!target) return;
  event.preventDefault();
  const page = pages.find((p) => p.slug === target.dataset.page);
  if (page) { openPage(page); setView($('preview').classList.contains('desktop') ? 'desktop' : 'phone'); }
});

function setView(view) {
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
  const preview = $('preview');
  $('edit').hidden = view !== 'edit';
  preview.hidden = view === 'edit';
  if (view === 'edit') return;
  preview.className = `preview ${view}`;
  preview.innerHTML = renderPage({ // escaped by renderPage
    name: website.name, category: website.category_id, style, palette: website.palette, sections, pages, current: current.slug,
  });
  // Shrink the 1000px desktop layout to fit the screen.
  const site = preview.firstElementChild;
  if (view === 'desktop') site.style.zoom = Math.min(1, preview.clientWidth / 1000);
}

// Delete photos that no page uses any more. Recent uploads from another tab are left alone.
async function removeUnusedPhotos() {
  const { data } = await bucket().list(userId, { limit: 1000 });
  if (!data) return;
  // Photos on the live website must stay until it is published again.
  const live = check(await supabase.from('website_publications').select('snapshot').eq('website_id', website.id));
  const used = new Set([...pages, ...(live[0]?.snapshot.pages || [])].flatMap((p) => imagesIn(p.sections)));
  const unused = data
    .map((file) => ({ path: `${userId}/${file.name}`, age: Date.now() - new Date(file.created_at) }))
    .filter(({ path, age }) => !used.has(path) && (seenImages.has(path) || age > 86400000))
    .map(({ path }) => path);
  if (unused.length) await bucket().remove(unused);
}

async function save() {
  saving = true;
  saveButton.disabled = true;
  show('Saving…');
  const version = changes;
  try {
    // Deletions go first so they free room for new pages.
    for (const id of [...deletedPages]) {
      check(await supabase.from('website_pages').delete().eq('id', id));
      deletedPages = deletedPages.filter((other) => other !== id);
    }
    for (const [index, page] of [...pages].entries()) {
      const values = { title: page.title, sections: cleanSections(page.sections), sort_order: index };
      if (page.id) {
        check(await supabase.from('website_pages').update(values).eq('id', page.id).select('id').single());
      } else {
        page.id = check(await supabase.from('website_pages')
          .insert({ website_id: website.id, slug: page.slug, ...values }).select('id').single()).id;
      }
    }
    check(await supabase.from('websites').update({ palette: website.palette }).eq('id', website.id).select('id').single());
    savedChanges = version;
    if (changes === version) {
      show('Saved.');
      await removeUnusedPhotos().catch(() => {}); // a failed tidy-up must not fail the save
    }
  } catch (error) {
    show(error.message || 'Could not save. Please try again.', true);
  } finally {
    saving = false;
    saveButton.disabled = changes === savedChanges;
    if (changes !== savedChanges && !$('message').classList.contains('error')) show('Unsaved changes.');
  }
}

function drawPublish() {
  const status = $('publish-status');
  status.replaceChildren();
  if (!hostname) {
    status.append(el('a', { href: '/address', textContent: 'Choose your web address' }), ' before publishing.');
  } else if (published) {
    status.append('Live at ', el('a', { href: `https://${hostname}`, target: '_blank', rel: 'noopener', textContent: hostname }));
  } else {
    status.append(`Not published yet. Your address: ${hostname}`);
  }
  $('publish').disabled = !hostname;
  $('publish').textContent = published ? 'Publish changes' : 'Publish';
  $('unpublish').hidden = !published;
}

async function publishing(action) {
  $('publish').disabled = $('unpublish').disabled = true;
  try {
    await action();
  } catch (error) {
    show(error.message || 'Something went wrong. Please try again.', true);
  }
  $('unpublish').disabled = false;
  drawPublish();
}

$('publish').addEventListener('click', () => publishing(async () => {
  if (saving) return;
  if (!pages[0].id || changes !== savedChanges) await save();
  if (!pages[0].id) changes += 1; // nothing was saved
  if (changes !== savedChanges) return; // save() has shown why
  check(await supabase.rpc('publish_website', { p_website: website.id }));
  published = true;
  show('Published.');
}));
$('unpublish').addEventListener('click', () => publishing(async () => {
  if (!confirm('Take your website offline?')) return;
  check(await supabase.rpc('unpublish_website', { p_website: website.id }));
  published = false;
  show('Your website is offline.');
}));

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
    .select('id, name, category_id, template_id, palette, status').order('created_at').limit(1))[0];
  if (!website) { location.replace('/create'); return; }
  if (!website.template_id) { location.replace('/templates'); return; }
  style = website.template_id.endsWith('-bold') ? 'bold' : 'classic';

  userId = session.user.id;
  const { data: plan } = await supabase.rpc('my_plan');
  if (plan) maxPages = plan.max_pages;
  const rows = check(await supabase.from('website_pages')
    .select('id, slug, title, sections').eq('website_id', website.id).order('sort_order'));
  pages = rows.map((row) => ({ ...row, sections: cleanSections(row.sections) }));
  const hasHome = pages.some((p) => p.slug === '');
  if (!hasHome) pages.unshift({ slug: '', title: 'Home', sections: defaultSections(website.name, website.category_id) });
  pages.sort((a, b) => Number(b.slug === '') - Number(a.slug === ''));
  pages.forEach((p) => imagesIn(p.sections).forEach((path) => seenImages.add(path)));

  Object.entries(SECTION_TYPES).forEach(([value, text]) => $('new-type').add(new Option(text, value)));
  drawPalettes();
  const domain = check(await supabase.from('domains').select('hostname').eq('website_id', website.id))[0];
  hostname = domain?.hostname || '';
  published = website.status === 'published';
  drawPublish();
  openPage(pages[0]);
  $('edit').hidden = false;
  // The dashboard's Preview button opens straight into a preview.
  const view = new URLSearchParams(location.search).get('view');
  if (view === 'phone' || view === 'desktop') setView(view);
  saveButton.disabled = hasHome;
  const fromCv = new URLSearchParams(location.search).get('from') === 'cv';
  show(fromCv ? 'Your portfolio is ready. Check every section, remove anything private, add your photo, then Publish. Your phone and email will be public.'
    : hasHome ? '' : 'Replace the sample text with your own, then tap Save.');
}

start().catch((error) => show(error.message || 'Could not connect. Please reload.', true));
