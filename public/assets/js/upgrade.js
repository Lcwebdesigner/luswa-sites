import { supabase } from './supabase.js';

const $ = (id) => document.getElementById(id);
const form = $('form');
const button = form.querySelector('button');
const money = (amount) => `KSh ${Number(amount).toLocaleString('en-KE')}`;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function show(text, isError = false) {
  $('message').textContent = text;
  $('message').classList.toggle('error', isError);
}

function check({ data, error }) {
  if (error) throw error;
  return data;
}

async function api(path, body) {
  const { data: { session } } = await supabase.auth.getSession();
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

async function showPlan() {
  const plan = check(await supabase.rpc('my_plan'));
  const until = plan.expires_at && new Date(plan.expires_at).toLocaleDateString('en-KE', { dateStyle: 'medium' });
  $('current').textContent = until ? `You are on Premium until ${until}. Paying again adds more time.` : 'You are on the Free plan.';
}

async function follow(id) {
  for (let i = 0; i < 30; i += 1) {
    await wait(4000);
    const { status, detail } = await api('/api/pay/status', { id }).catch(() => ({ status: 'pending' }));
    if (status === 'paid') {
      await showPlan();
      show('Payment received. Thank you! Premium is active.');
      return;
    }
    if (status === 'failed') {
      show(`Payment not completed. ${detail}`, true);
      return;
    }
  }
  show('We have not had an answer from M-Pesa yet. If money left your account, Premium will appear shortly. Do not pay again.');
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  button.disabled = true;
  show('Sending the request to your phone…');
  try {
    const { id } = await api('/api/pay/start', { period: form.elements.period.value, phone: $('phone').value });
    show('Check your phone and enter your M-Pesa PIN there. Never type your PIN on this website.');
    await follow(id);
  } catch (error) {
    show(error.message, true);
  }
  button.disabled = false;
});

async function start() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { location.replace('/login'); return; }
  const plans = check(await supabase.from('plans').select('id, max_pages, max_photos, price_month, price_year'));
  const premium = plans.find((p) => p.id === 'premium');
  $('price-month').textContent = `${money(premium.price_month)} for one month`;
  $('price-year').textContent = `${money(premium.price_year)} for one year`;
  $('benefits').replaceChildren(...[
    'No "Made with Luswa Sites" badge',
    `Up to ${premium.max_pages} pages`,
    `Up to ${premium.max_photos} photos`,
  ].map((text) => Object.assign(document.createElement('li'), { textContent: `✓ ${text}` })));
  await showPlan();
  form.hidden = false;
  show('Each payment is for one period. Nothing is taken from your phone automatically.');
}

start().catch((error) => show(error.message || 'Could not connect. Please reload.', true));
