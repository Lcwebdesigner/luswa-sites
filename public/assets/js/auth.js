import { supabase, linkError } from './supabase.js';

const page = document.body.dataset.page;
const form = document.getElementById('form');
const button = form.querySelector('button');
const message = document.getElementById('message');

function show(text, isError = false) {
  message.textContent = text;
  message.classList.toggle('error', isError);
}

const value = (name) => form.elements[name].value.trim();
const password = () => form.elements.password.value;

function onSubmit(action) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    button.disabled = true;
    show('Please wait…');
    try {
      await action();
    } catch (error) {
      show(error.message || 'Something went wrong. Please try again.', true);
    }
    button.disabled = false;
  });
  button.disabled = false;
}

function check({ data, error }) {
  if (error) throw error;
  return data;
}

async function start() {
  const { data: { session } } = await supabase.auth.getSession();
  show(linkError || '', Boolean(linkError));

  if ((page === 'login' || page === 'signup') && session) {
    location.replace('/dashboard');
    return;
  }

  if (page === 'signup') {
    onSubmit(async () => {
      const data = check(await supabase.auth.signUp({
        email: value('email'),
        password: password(),
        options: {
          data: { full_name: value('full_name') },
          emailRedirectTo: `${location.origin}/account`,
        },
      }));
      if (data.session) location.replace('/dashboard');
      else {
        form.reset();
        show('Check your email for a confirmation link.');
      }
    });
  }

  if (page === 'login') {
    onSubmit(async () => {
      check(await supabase.auth.signInWithPassword({ email: value('email'), password: password() }));
      location.replace('/dashboard');
    });
  }

  if (page === 'forgot-password') {
    onSubmit(async () => {
      check(await supabase.auth.resetPasswordForEmail(value('email'), {
        redirectTo: `${location.origin}/reset-password`,
      }));
      show('If that email has an account, a reset link is on its way.');
    });
  }

  if (page === 'reset-password') {
    if (!session) {
      show(linkError || 'This page needs a valid reset link. Request a new one below.', true);
      return;
    }
    form.hidden = false;
    onSubmit(async () => {
      check(await supabase.auth.updateUser({ password: password() }));
      form.reset();
      show('Password saved.');
    });
  }

  if (page === 'account') await account(session);
}

async function account(session) {
  if (!session) {
    location.replace('/login');
    return;
  }
  const logout = document.getElementById('logout');
  logout.hidden = false;
  logout.addEventListener('click', async () => {
    await supabase.auth.signOut();
    location.replace('/login');
  });

  const { user } = session;
  const profile = check(await supabase.from('profiles').select('full_name, phone').eq('id', user.id).single());
  form.elements.email.value = user.email;
  form.elements.full_name.value = profile.full_name;
  form.elements.phone.value = profile.phone;
  form.hidden = false;

  onSubmit(async () => {
    check(await supabase.from('profiles')
      .update({ full_name: value('full_name'), phone: value('phone') })
      .eq('id', user.id)
      .select('id')
      .single());
    show('Changes saved.');
  });
}

start().catch((error) => show(error.message || 'Could not connect. Please reload.', true));
