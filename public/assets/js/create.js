import { supabase } from './supabase.js';

const form = document.getElementById('form');
const button = form.querySelector('button');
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
  button.textContent = 'Save changes';
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  button.disabled = true;
  show('Please wait…');
  const name = form.elements.name.value.trim();
  const category = form.elements.category.value;
  try {
    if (website) {
      check(await supabase.from('websites')
        .update({ name, category_id: category })
        .eq('id', website.id)
        .select('id')
        .single());
      show('Changes saved.');
    } else {
      check(await supabase.rpc('create_website', { p_name: name, p_category: category }));
      await loadWebsite();
      show('Website created and saved as a draft. Now choose a template.');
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
