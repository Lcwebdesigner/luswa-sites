// The customer's home page. Row Level Security in the database limits every query to their own data.
import { supabase } from './supabase.js';

// Limits are enforced by the database. These are only shown.
const FREE = { id: 'free', name: 'Free', max_websites: 1, max_pages: 5, max_photos: 40 };
const $ = (id) => document.getElementById(id);
let userId;
let website = null;

function show(text, isError = false) {
  $('message').textContent = text;
  $('message').classList.toggle('error', isError);
}

function check({ data, error }) {
  if (error) throw error;
  return data;
}

function item(text, done, href) {
  const li = document.createElement('li');
  if (done) li.className = 'done';
  const node = document.createElement(done || !href ? 'span' : 'a');
  node.textContent = text;
  if (!done && href) node.href = href;
  li.append(node);
  return li;
}

const day = (value) => new Date(value).toLocaleDateString('en-KE', { dateStyle: 'medium' });

async function load() {
  const [sites, plans, photos] = await Promise.all([
    supabase.from('websites').select('id, name, category_id, template_id, status, updated_at').order('created_at').limit(1),
    supabase.rpc('my_plan'),
    supabase.storage.from('site-images').list(userId, { limit: 1000 }),
  ]);
  website = check(sites)[0] || null;
  const plan = plans.data || FREE;
  const photoCount = photos.data?.length;

  let pages = [];
  let domain = null;
  let publication = null;
  let category = '';
  if (website) {
    const results = await Promise.all([
      supabase.from('website_pages').select('updated_at').eq('website_id', website.id),
      supabase.from('domains').select('hostname, status, reserved_until').eq('website_id', website.id),
      supabase.from('website_publications').select('published_at').eq('website_id', website.id),
      supabase.from('website_categories').select('name').eq('id', website.category_id),
    ]);
    pages = check(results[0]);
    domain = check(results[1])[0] || null;
    publication = check(results[2])[0] || null;
    category = check(results[3])[0]?.name || '';
  }

  const premium = plan.id === 'premium';
  $('plan').textContent = premium ? `Premium until ${day(plan.expires_at)}` : 'Free plan · KSh 0';
  $('upgrade').textContent = premium ? 'Renew Premium' : 'Go Premium';
  const usage = [`Websites: ${website ? 1 : 0} of ${plan.max_websites}`];
  if (website) usage.push(`Pages: ${pages.length} of ${plan.max_pages}`);
  if (photoCount !== undefined) usage.push(`Photos: ${photoCount} of ${plan.max_photos}`);
  $('usage').replaceChildren(...usage.map((text) => Object.assign(document.createElement('li'), { textContent: text })));
  $('always').hidden = false;
  $('empty').hidden = Boolean(website);
  $('site').hidden = !website;
  if (website) drawSite({ pages, domain, publication, category });
}

function drawSite({ pages, domain, publication, category }) {
  const suspended = website.status === 'suspended';
  const published = website.status === 'published';
  $('site-name').textContent = website.name;
  $('name').value = website.name;
  $('site-type').textContent = `${category} website`;
  $('badge').textContent = suspended ? 'Suspended' : published ? 'Published' : 'Draft';
  $('badge').className = `badge ${website.status}`;

  // Saved edits stay private until published again.
  const newest = Math.max(...[website, ...pages].map((row) => Date.parse(row.updated_at)));
  const pending = published && publication && newest > Date.parse(publication.published_at);
  const notice = suspended ? 'This website has been suspended. Contact Luswa Sites support.'
    : pending ? 'You have saved changes that are not live yet. Open the editor and tap Publish changes.'
      : '';
  $('notice').textContent = notice;
  $('notice').hidden = !notice;

  const link = published && domain ? `https://${domain.hostname}` : '';
  $('url').textContent = link ? domain.hostname
    : domain ? `${domain.hostname} (not live yet)` : 'No web address yet.';
  $('url-actions').hidden = !link;
  if (link) {
    $('visit').href = link;
    $('share').href = `https://wa.me/?text=${encodeURIComponent(`See my website: ${link}`)}`;
  }
  if (published && publication) $('site-type').textContent += ` · Last published ${day(publication.published_at)}`;

  const ready = Boolean(website.template_id);
  $('edit-actions').hidden = suspended;
  $('edit').textContent = ready ? 'Edit website' : 'Choose a template';
  $('edit').href = ready ? '/editor' : '/templates';
  $('preview').hidden = !ready;
  $('settings').hidden = suspended;
  $('offline').hidden = !published;

  $('steps').replaceChildren(
    item('Choose a template', ready, '/templates'),
    item('Edit and save your content', pages.length > 0, ready ? '/editor' : ''),
    item('Choose your web address', Boolean(domain), '/address'),
    item('Publish your website', published, ready ? '/editor' : ''),
  );
  $('steps-panel').hidden = published || suspended;

  const locked = domain && domain.status !== 'reserved';
  $('domain').textContent = !domain ? 'Pick a free address ending in .luswaclinton.online.'
    : locked ? `${domain.hostname} — this address is yours and cannot be changed here.`
      : Date.parse(domain.reserved_until) > Date.now()
        ? `${domain.hostname} — reserved until ${day(domain.reserved_until)}. Publish to keep it.`
        : `The reservation for ${domain.hostname} has expired. Reserve it again.`;
  $('domain-link').hidden = locked || suspended;
  $('domain-link').textContent = domain ? 'Change address' : 'Choose address';
}

async function run(button, action) {
  button.disabled = true;
  show('Please wait…');
  try {
    await action();
  } catch (error) {
    show(error.message || 'Something went wrong. Please try again.', true);
  }
  button.disabled = false;
}

$('rename').addEventListener('submit', (event) => {
  event.preventDefault();
  run(event.submitter, async () => {
    check(await supabase.from('websites').update({ name: $('name').value.trim() }).eq('id', website.id).select('id').single());
    await load();
    show(website.status === 'published' ? 'Name saved. Publish changes in the editor to update your live website.' : 'Name saved.');
  });
});

$('offline').addEventListener('click', () => {
  if (!confirm('Take your website offline? Visitors will no longer see it.')) return;
  run($('offline'), async () => {
    check(await supabase.rpc('unpublish_website', { p_website: website.id }));
    await load();
    show('Your website is offline. Your content and address are kept.');
  });
});

$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('visit').href);
    show('Link copied.');
  } catch {
    show(`Copy this link: ${$('visit').href}`);
  }
});

$('logout').addEventListener('click', async () => {
  await supabase.auth.signOut();
  location.replace('/login');
});

async function start() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { location.replace('/login'); return; }
  userId = session.user.id;
  $('email').textContent = session.user.email;
  $('logout').hidden = false;
  // Shows the link only. The admin page and database check the permission themselves.
  supabase.rpc('is_admin').then(({ data }) => { $('admin-link').hidden = data !== true; });
  const profile = check(await supabase.from('profiles').select('full_name').eq('id', userId).single());
  const first = profile.full_name.trim().split(/\s+/)[0];
  if (first) $('greeting').textContent = `Hello, ${first}`;
  await load();
  show('');
}

start().catch((error) => show(error.message || 'Could not connect. Please reload.', true));
