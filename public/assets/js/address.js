import { supabase } from './supabase.js';

const form = document.getElementById('form');
const input = document.getElementById('label');
const root = document.getElementById('root');
const checkButton = document.getElementById('check');
const reserveButton = document.getElementById('reserve');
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

const label = () => input.value.trim().toLowerCase();

function preview() {
  document.getElementById('full').textContent = `${label() || 'yourname'}.${root.value}`;
}

async function run(action) {
  checkButton.disabled = reserveButton.disabled = true;
  show('Please wait…');
  try {
    await action();
  } catch (error) {
    show(error.message || 'Something went wrong. Please try again.', true);
  }
  checkButton.disabled = reserveButton.disabled = false;
}

async function loadReservation() {
  const rows = check(await supabase.from('domains')
    .select('label, root_domain, hostname, status, reserved_until')
    .eq('website_id', website.id));
  const domain = rows[0];
  if (!domain) return;
  input.value = domain.label;
  root.value = domain.root_domain;
  const node = document.getElementById('current');
  const until = new Date(domain.reserved_until);
  if (domain.status !== 'reserved') node.textContent = domain.hostname;
  else if (until > new Date()) node.textContent = `Reserved: ${domain.hostname} until ${until.toLocaleDateString('en-KE', { dateStyle: 'medium' })}`;
  else node.textContent = `The reservation for ${domain.hostname} has expired. Reserve it again.`;
  node.hidden = false;
}

checkButton.addEventListener('click', () => run(async () => {
  const problem = check(await supabase.rpc('check_subdomain', { p_label: label(), p_root: root.value }));
  show(problem || 'Available!', Boolean(problem));
}));

form.addEventListener('submit', (event) => {
  event.preventDefault();
  run(async () => {
    const hostname = check(await supabase.rpc('reserve_subdomain', {
      p_website: website.id, p_label: label(), p_root: root.value,
    }));
    await loadReservation();
    show(`${hostname} is reserved for you. It goes live when publishing is ready.`);
  });
});

input.addEventListener('input', preview);
root.addEventListener('change', preview);

async function start() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    location.replace('/login');
    return;
  }
  website = check(await supabase.from('websites').select('id').order('created_at').limit(1))[0];
  if (!website) {
    location.replace('/create');
    return;
  }
  const roots = check(await supabase.from('root_domains').select('domain').order('sort_order'));
  roots.forEach(({ domain }) => root.add(new Option(`.${domain}`, domain)));
  await loadReservation();
  preview();
  show('');
  form.hidden = false;
}

start().catch((error) => show(error.message || 'Could not connect. Please reload.', true));
