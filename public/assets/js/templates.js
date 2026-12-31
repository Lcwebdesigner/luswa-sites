import { supabase } from './supabase.js';
import { renderSite } from '/shared/render.js';

const list = document.getElementById('list');
const message = document.getElementById('message');
const dialog = document.getElementById('preview');
const useButton = document.getElementById('use');
let website = null;
let templates = [];
let previewing = null;

function show(text, isError = false) {
  message.textContent = text;
  message.classList.toggle('error', isError);
}

function check({ data, error }) {
  if (error) throw error;
  return data;
}

function button(text, onClick) {
  const node = document.createElement('button');
  node.type = 'button';
  node.textContent = text;
  node.addEventListener('click', onClick);
  return node;
}

function card(template) {
  const chosen = template.id === website.template_id;
  const node = document.createElement('article');
  node.className = chosen ? 'template chosen' : 'template';
  const thumb = document.createElement('div');
  thumb.className = 'thumb';
  thumb.setAttribute('aria-hidden', 'true');
  thumb.innerHTML = renderSite(website.name, website.category_id, template.style); // escaped by renderSite
  const title = document.createElement('h2');
  title.textContent = chosen ? `${template.name} ✓ Selected` : template.name;
  const actions = document.createElement('div');
  actions.className = 'actions';
  actions.append(button('Preview', () => preview(template)), button('Use', () => use(template)));
  node.append(thumb, title, actions);
  return node;
}

function preview(template) {
  previewing = template;
  document.getElementById('preview-body').innerHTML =
    renderSite(website.name, website.category_id, template.style);
  dialog.showModal();
  dialog.scrollTop = 0;
}

async function use(template) {
  show('Saving…');
  try {
    check(await supabase.from('websites')
      .update({ template_id: template.id })
      .eq('id', website.id)
      .select('id')
      .single());
    website.template_id = template.id;
    document.getElementById('address-link').hidden = false;
    list.replaceChildren(...templates.map(card));
    show(`${template.name} selected. Tap "Edit my website" to add your words.`);
  } catch (error) {
    show(error.message || 'Could not save. Please try again.', true);
  }
}

document.getElementById('close').addEventListener('click', () => dialog.close());
useButton.addEventListener('click', () => {
  dialog.close();
  use(previewing);
});

async function start() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    location.replace('/login');
    return;
  }
  const rows = check(await supabase.from('websites')
    .select('id, name, category_id, template_id')
    .order('created_at')
    .limit(1));
  website = rows[0];
  if (!website) {
    location.replace('/create');
    return;
  }
  templates = check(await supabase.from('website_templates')
    .select('id, name, style')
    .eq('category_id', website.category_id)
    .order('sort_order'));
  list.replaceChildren(...templates.map(card));
  document.getElementById('address-link').hidden = !website.template_id;
  show(templates.length ? `Designs for ${website.name}` : 'No templates are available yet.');
}

start().catch((error) => show(error.message || 'Could not connect. Please reload.', true));
