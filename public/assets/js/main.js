// Domain endings offered to customers. Edit this list to change them.
const DOMAINS = ['luswaclinton.online', '5gtradingbot.shop'];

// 3-30 characters: a-z, 0-9 and hyphens, not at either end.
const NAME_RULE = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;

const form = document.getElementById('address-form');
const nameInput = document.getElementById('site-name');
const domainSelect = document.getElementById('site-domain');
const result = document.getElementById('address-result');
const mockUrl = document.getElementById('mock-url');

DOMAINS.forEach((domain) => {
  domainSelect.add(new Option('.' + domain, domain));
});

function currentAddress() {
  const name = nameInput.value.trim().toLowerCase();
  return { name, address: (name || 'yourname') + '.' + domainSelect.value };
}

function updatePreview() {
  mockUrl.textContent = currentAddress().address;
}

nameInput.addEventListener('input', updatePreview);
domainSelect.addEventListener('change', updatePreview);

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const { name, address } = currentAddress();
  const valid = NAME_RULE.test(name);
  result.classList.toggle('error', !valid);
  result.textContent = valid
    ? `Your address would be ${address}. Availability is not checked yet.`
    : 'Use 3–30 letters, numbers or hyphens, without a hyphen at the start or end.';
});

const menuButton = document.querySelector('.menu-btn');
const nav = document.getElementById('nav');

function setMenu(open) {
  nav.classList.toggle('open', open);
  menuButton.setAttribute('aria-expanded', String(open));
}

menuButton.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
nav.addEventListener('click', (event) => {
  if (event.target.closest('a')) setMenu(false);
});

document.getElementById('year').textContent = new Date().getFullYear();
