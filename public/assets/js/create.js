import { supabase } from './supabase.js';
import { readCv } from './cv-read.js';
import { parseCv, portfolioSections, summarise } from './cv-parse.js';
import { cleanSections } from '/shared/render.js';

const form = document.getElementById('form');
const button = form.querySelector('button');
const cvBox = document.getElementById('cv-box');
const cvInput = document.getElementById('cv');
const cvResult = document.getElementById('cv-result');
let cv = null;
const list = document.getElementById('categories');
const message = document.getElementById('message');
let website = null;

function show(text, isError = false) {
  message.textContent = text;
  message.classList.toggle('error', isError);
}

function check({ data, error }) {
  if (error) throw error;
  return data;
}

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function choice(category) {
  const label = element('label', '');
  label.className = 'choice';
  const input = document.createElement('input');
  Object.assign(input, { type: 'radio', name: 'category', value: category.id, required: true });
  const box = element('span', '');
  box.append(element('b', category.name), element('small', category.description));
  label.append(input, box);
  return label;
}

async function loadWebsite() {
  const rows = check(await supabase.from('websites')
    .select('id, name, category_id, status, template_id')
    .order('created_at')
    .limit(1));
  website = rows[0] || null;
  if (!website) return;
  const next = document.getElementById('next');
  next.hidden = false;
  next.textContent = website.template_id ? 'Change template' : 'Choose a template';
  document.getElementById('edit').hidden = !website.template_id;
  form.elements.name.value = website.name;
  form.elements.category.value = website.category_id;
  updateCv();
}

function buttonText() {
  if (cv) return website ? 'Build portfolio from CV' : 'Create portfolio from CV';
  return website ? 'Save changes' : 'Create website';
}

// The CV upload is offered for portfolio websites only.
function updateCv() {
  const portfolio = form.elements.category.value === 'portfolio';
  cvBox.hidden = !portfolio;
  if (!portfolio) {
    cv = null;
    cvInput.value = '';
    cvResult.textContent = '';
  }
  button.textContent = buttonText();
}

list.addEventListener('change', updateCv);

cvInput.addEventListener('change', async () => {
  cv = null;
  button.textContent = buttonText();
  cvResult.classList.remove('error');
  const file = cvInput.files[0];
  if (!file) {
    cvResult.textContent = '';
    return;
  }
  cvResult.textContent = 'Reading your CV…';
  button.disabled = true;
  try {
    cv = parseCv(await readCv(file));
    cvResult.textContent = `Found: ${summarise(cv) || 'text, but no clear headings. Check it in the editor'}.`;
    if (!form.elements.name.value.trim() && cv.name) form.elements.name.value = cv.name;
  } catch (error) {
    cvResult.textContent = error.message;
    cvResult.classList.add('error');
    cvInput.value = '';
  }
  button.disabled = false;
  button.textContent = buttonText();
});

// Writes the CV into the Home page and opens the editor.
async function buildFromCv(name) {
  const pages = check(await supabase.from('website_pages').select('id').eq('website_id', website.id).eq('slug', ''));
  if (pages.length && !confirm('Replace the text on your Home page with your CV? Photos on that page will be removed from it.')) return false;
  const template = website.template_id?.startsWith('portfolio-') ? website.template_id : 'portfolio-classic';
  check(await supabase.from('websites').update({ template_id: template }).eq('id', website.id).select('id').single());
  const sections = cleanSections(portfolioSections(cv, name));
  check(pages.length
    ? await supabase.from('website_pages').update({ sections }).eq('id', pages[0].id).select('id').single()
    : await supabase.from('website_pages').insert({ website_id: website.id, slug: '', title: 'Home', sections, sort_order: 0 }).select('id').single());
  location.assign('/editor?from=cv');
  return true;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  button.disabled = true;
  show('Please wait…');
  const name = form.elements.name.value.trim();
  const category = form.elements.category.value;
  try {
    const isNew = !website;
    if (website) {
      check(await supabase.from('websites')
        .update({ name, category_id: category })
        .eq('id', website.id)
        .select('id')
        .single());
    } else {
      check(await supabase.rpc('create_website', { p_name: name, p_category: category }));
    }
    await loadWebsite();
    if (cv && category === 'portfolio') {
      show('Building your portfolio…');
      if (await buildFromCv(name)) return;
      show('Your Home page was not changed.');
    } else {
      show(isNew ? 'Website created and saved as a draft. Now choose a template.' : 'Changes saved.');
    }
  } catch (error) {
    show(error.message || 'Something went wrong. Please try again.', true);
  }
  button.disabled = false;
});

async function start() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    location.replace('/login');
    return;
  }
  const categories = check(await supabase.from('website_categories')
    .select('id, name, description')
    .order('sort_order'));
  list.replaceChildren(...categories.map(choice));
  await loadWebsite();
  show(!website ? '' : website.status === 'published' ? 'Your website is published.' : 'Your website is saved as a draft.');
  form.hidden = false;
}

start().catch((error) => show(error.message || 'Could not connect. Please reload.', true));
