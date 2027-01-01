import { supabase } from './supabase.js';

const form = document.getElementById('form');
const message = document.getElementById('message');
form.elements.site.value = new URLSearchParams(location.search).get('site') || '';

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = form.querySelector('button');
  button.disabled = true;
  message.textContent = 'Sending…';
  const { error } = await supabase.rpc('report_site', {
    p_host: form.elements.site.value, p_reason: form.elements.reason.value,
  });
  message.classList.toggle('error', Boolean(error));
  message.textContent = error ? error.message : 'Thank you. We will review this website.';
  button.disabled = Boolean(!error);
});
