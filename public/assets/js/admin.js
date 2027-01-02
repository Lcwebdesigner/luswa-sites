// Administrator screens. The database refuses every admin_ function to anyone who is not an admin,
// so this page is only the interface. All text is added with textContent, never as HTML.
import { supabase } from './supabase.js';

const $ = (id) => document.getElementById(id);
let tab = 'overview';
let turn = 0;

function show(text, isError = false) {
  $('message').textContent = text;
  $('message').classList.toggle('error', isError);
}

async function call(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}

const when = (value) => new Date(value).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' });
const badge = (status) => el('span', { className: `badge ${status}`, textContent: status });
const panel = (...children) => el('section', { className: 'panel' }, ...children);
const line = (text, className = '') => el('p', { textContent: text, className });
const heading = (text, extra) => el('div', { className: 'title-row' }, el('h2', { textContent: text }), extra);
const none = (text) => panel(line(text, 'soft'));

// A button that asks first, runs an admin action, then reloads the current tab.
function action(text, question, name, args, danger) {
  const button = el('button', { type: 'button', textContent: text, className: danger ? 'action danger' : 'action' });
  button.addEventListener('click', async () => {
    if (question && !confirm(question)) return;
    button.disabled = true;
    show('Please wait…');
    try {
      await call(name, args);
      await open(tab);
      show('Done.');
    } catch (error) {
      button.disabled = false;
      show(error.message || 'Something went wrong.', true);
    }
  });
  return button;
}

const suspendButton = (id, name, status) => (status === 'suspended'
  ? action('Restore', `Restore "${name}"?`, 'admin_set_suspended', { p_website: id, p_suspended: false })
  : action('Suspend', `Suspend "${name}"? Visitors will no longer see it.`, 'admin_set_suspended', { p_website: id, p_suspended: true }, true));

const visit = (hostname) => el('a', { href: `https://${hostname}`, target: '_blank', rel: 'noopener', textContent: hostname });

const views = {
  async overview() {
    const { stats, activity } = await call('admin_overview');
    const labels = { customers: 'Customers', new_this_week: 'New this week', websites: 'Websites', published: 'Published', suspended: 'Suspended', open_reports: 'Open reports' };
    return [
      el('div', { className: 'stats' }, ...Object.entries(labels).map(([key, label]) =>
        el('section', { className: 'panel stat' }, el('b', { textContent: stats[key] }), label))),
      panel(heading('Recent activity'), ...activity.map((a) => el('div', { className: 'row' },
        el('span', { textContent: `${a.what}: ${a.who || ''}` }), el('span', { className: 'soft', textContent: when(a.at) })))),
    ];
  },

  async websites() {
    const sites = await call('admin_websites', { p_search: $('query').value });
    return sites.length ? sites.map((s) => panel(
      heading(s.name, badge(s.status)),
      s.hostname ? el('p', {}, visit(s.hostname)) : line('No address', 'soft'),
      line(`${s.email} · ${s.category} · created ${when(s.created)}`, 'soft'),
      s.reports ? line(`${s.reports} open report(s)`, 'notice') : null,
      el('div', { className: 'actions' }, suspendButton(s.id, s.name, s.status),
        s.hostname && s.status !== 'published'
          ? action('Release address', `Release ${s.hostname}? Someone else will be able to take it.`, 'admin_release_address', { p_website: s.id }, true) : null),
    )) : [none('No websites found.')];
  },

  async customers() {
    const people = await call('admin_customers', { p_search: $('query').value });
    return people.length ? people.map((c) => panel(
      heading(c.name || '(no name)', c.status ? badge(c.status) : null),
      line(c.email),
      line(`${c.phone || 'No phone'} · joined ${when(c.joined)}`, 'soft'),
      line(c.website ? `Website: ${c.website}` : 'No website yet', 'soft'),
    )) : [none('No customers found.')];
  },

  async reports() {
    const reports = await call('admin_reports');
    return reports.length ? reports.map((r) => panel(
      heading(r.name, badge(r.status)),
      r.hostname ? el('p', {}, visit(r.hostname)) : null,
      line(r.reason),
      line(when(r.created), 'soft'),
      el('div', { className: 'actions' }, suspendButton(r.website_id, r.name, r.status),
        action('Close report', '', 'admin_resolve_report', { p_report: r.id })),
    )) : [none('No open reports.')];
  },

  async payments() {
    const { total, subscribers, payments } = await call('admin_payments');
    return [
      el('div', { className: 'stats' },
        el('section', { className: 'panel stat' }, el('b', { textContent: `KSh ${total.toLocaleString('en-KE')}` }), 'Received'),
        el('section', { className: 'panel stat' }, el('b', { textContent: subscribers }), 'Premium customers')),
      ...(payments.length ? payments.map((p) => panel(
        heading(`KSh ${p.amount} · ${p.period}`, badge(p.status)),
        line(p.email),
        line(`${p.phone} · ${p.receipt || 'no receipt'} · ${when(p.created)}`, 'soft'),
        p.detail ? line(p.detail, 'soft') : null,
      )) : [none('No payments yet.')]),
    ];
  },

  async settings() {
    const { categories, templates, reserved, plans } = await call('admin_settings');
    const toggles = (rows, name) => rows.map((row) => el('div', { className: 'row' },
      el('span', { textContent: row.active ? row.name : `${row.name} (hidden)` }),
      action(row.active ? 'Hide' : 'Show', row.active ? `Hide ${row.name} from customers?` : '', name, { p_id: row.id, p_active: !row.active })));

    const input = el('input', { placeholder: 'name to reserve', maxLength: 30, required: true, autocapitalize: 'none' });
    input.setAttribute('aria-label', 'Name to reserve');
    const form = el('form', {}, input, el('button', { type: 'submit', className: 'action', textContent: 'Reserve name' }));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      try {
        await call('admin_set_reserved', { p_label: input.value, p_reserved: true });
        await open(tab);
        show('Done.');
      } catch (error) {
        show(error.message, true);
      }
    });

    return [
      panel(heading('Website categories'), ...toggles(categories, 'admin_set_category')),
      panel(heading('Templates'), ...toggles(templates, 'admin_set_template')),
      panel(heading('Reserved addresses'), line('Customers cannot take these names.', 'soft'), form,
        ...reserved.map((word) => el('div', { className: 'row' }, el('span', { textContent: word }),
          action('Release', `Let customers take "${word}"?`, 'admin_set_reserved', { p_label: word, p_reserved: false })))),
      panel(heading('Plans'), ...plans.map((p) => line(`${p.name}: ${p.websites} website`)),
        line('Prices and limits are changed in the Supabase SQL Editor.', 'soft')),
    ];
  },
};

async function open(name) {
  tab = name;
  const mine = ++turn;
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === name)));
  $('search').hidden = name !== 'websites' && name !== 'customers';
  const content = await views[name]();
  if (mine === turn) $('view').replaceChildren(...content);
}

const go = (name) => {
  show('Loading…');
  open(name).then(() => show('')).catch((error) => show(error.message || 'Could not load.', true));
};

document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { $('query').value = ''; go(b.dataset.tab); }));
$('search').addEventListener('submit', (event) => { event.preventDefault(); go(tab); });

async function start() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { location.replace('/login'); return; }
  if (!(await call('is_admin'))) { show('This page is for administrators only.', true); return; }
  $('admin').hidden = false;
  go('overview');
}

start().catch((error) => show(error.message || 'Could not connect. Please reload.', true));
