// Sorts the lines of a CV into portfolio sections.

const HEADINGS = {
  about: ['summary', 'professional summary', 'career summary', 'profile', 'professional profile', 'personal profile', 'about', 'about me', 'objective', 'career objective', 'objectives', 'personal statement'],
  experience: ['experience', 'work experience', 'professional experience', 'employment', 'employment history', 'work history', 'career history', 'working experience', 'relevant experience', 'internship', 'internships', 'attachment', 'industrial attachment', 'volunteer experience', 'volunteering'],
  projects: ['projects', 'key projects', 'personal projects', 'selected projects', 'portfolio'],
  education: ['education', 'education background', 'educational background', 'academic background', 'academic qualifications', 'education and training', 'qualifications', 'academics', 'academic history'],
  certificates: ['certifications', 'certification', 'certificates', 'courses', 'training', 'trainings', 'professional qualifications', 'licenses and certifications', 'awards', 'achievements', 'awards and achievements'],
  skills: ['skills', 'key skills', 'technical skills', 'core skills', 'professional skills', 'skills and abilities', 'core competencies', 'competencies', 'skills and competencies', 'expertise', 'areas of expertise'],
  languages: ['languages'],
  interests: ['interests', 'hobbies', 'hobbies and interests', 'interests and hobbies'],
  contact: ['contact', 'contacts', 'contact details', 'contact information', 'personal details', 'personal information', 'bio data', 'biodata'],
  attributes: ['personal attributes', 'attributes', 'strengths', 'personal qualities'],
  referees: ['referees', 'references', 'referee', 'reference'],
};

// Checked in this order.
const KEYWORDS = [
  ['referees', /\b(referees?|references?)\b/],
  ['projects', /\b(projects?|portfolio)\b/],
  ['certificates', /\b(certificat\w*|training|awards?|achievements?)\b/],
  ['experience', /\b(experience|employment|work history|internship|attachment|content creation|teaching|tutoring|freelance|volunteer\w*)\b/],
  ['education', /\b(education\w*|academic\w*|qualifications?)\b/],
  ['attributes', /\b(attributes|strengths|qualities)\b/],
  ['skills', /\b(skills?|competenc\w*|expertise)\b/],
  ['languages', /\blanguages\b/],
  ['interests', /\b(interests|hobbies)\b/],
  ['about', /\b(profile|summary|objective)\b/],
  ['contact', /\b(contacts?|personal (details|information))\b/],
];

// Never copied to a public website.
const PRIVATE = /^\W*(id( card)?( no| number)?|national id|passport|kra pin|pin no|date of birth|d\.?o\.?b|born|age|gender|sex|marital|religion|tribe|ethnicity|nationality|nssf|nhif|health)\b\.?\s*[:\-–#]|\b(id (no|number)|passport (no|number))\b/i;

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE = /(\+?254|\b0)[\s-]?[17](?:[\s-]?\d){8}\b|\+\d(?:[\s-]?\d){8,13}\b/;
const TOWNS = /\b(kenya|nairobi|mombasa|kisumu|nakuru|eldoret|kakamega|bungoma|kisii|thika|nyeri|meru|machakos|kitale|busia|uganda|tanzania|kampala|kigali)\b/i;
const BULLET = /^\s*(?:[•●▪■◦‣⁃*✓✔➢➤\uf0b7\uf0a7]|[-–—](?=\s))\s*/;
const MONTH = '(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\\.?\\s+|\\d{1,2}/)?';
const DATES = new RegExp(`\\(?\\b${MONTH}(?:19|20)\\d{2}(?:\\s*(?:-|–|—|to)\\s*(?:${MONTH}(?:19|20)\\d{2}|present|current|date|now|to date))?\\)?`, 'i');

const clip = (text, max) => {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ') > max * 0.6 ? cut.lastIndexOf(' ') : cut.length)}…`;
};
const tidy = (text) => text.replace(/^(?:[\s|,;:·]|[-–—](?=\s))+|(?:[\s|,;:·]|\s[-–—])+$/g, '').replace(/\s+/g, ' ');
const ACRONYMS = /\b(ict|it|hr|tvet|kstvet|kcse|kcpe|ke|sql|html|css|php|ui|ux|qa|ai|ceo|ngo|cbo)\b/gi;
const isCapitals = (text) => /\p{L}/u.test(text) && text === text.toUpperCase();
// Text typed all in capitals is easier to read in title case.
const titleCase = (text) => (!isCapitals(text) ? text : text.toLowerCase()
  .replace(/(^|[\s'(/-])\p{L}/gu, (c) => c.toUpperCase())
  .replace(/(?<=\s)(And|Of|In|The|For|To)(?=\s)/g, (w) => w.toLowerCase())
  .replace(ACRONYMS, (w) => w.toUpperCase()));

function headingOf(line) {
  const [before, ...after] = line.split(':');
  const key = before.toLowerCase().replace(/&/g, 'and').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^my /, '');
  // "Portfolio: https://…" is a link, not a heading.
  if (before.length > 40 || /https?:|www\./.test(after.join(':'))) return null;
  let found = Object.keys(HEADINGS).find((type) => HEADINGS[type].includes(key));
  // Combined or unusual headings, e.g. "EDUCATION & QUALIFICATIONS": written in capitals, or "X and Y" of known words.
  const capitals = before === before.toUpperCase() && !/[\d@|,.]/.test(before) && key.split(' ').length <= 6;
  const joined = key.split(' and ').some((part) => Object.values(HEADINGS).some((list) => list.includes(part)));
  if (!found && key && (capitals || (joined && key.split(' ').length <= 5))) {
    found = KEYWORDS.find(([, pattern]) => pattern.test(key))?.[0];
  }
  return found ? { type: found, rest: after.join(':').trim() } : null;
}

// Join lines that a PDF wrapped in the middle of a sentence.
function unwrap(lines) {
  const out = [];
  for (const line of lines) {
    const last = out[out.length - 1];
    if (last && /^[a-z(]/.test(line) && !EMAIL.test(line)) out[out.length - 1] = `${last} ${line}`;
    else out.push(line);
  }
  return out;
}

const STATUS = /^(graduated|enrolled|completed|awarded|expected)\b/i;

function entries(lines) {
  const filled = lines.filter(Boolean);
  // A plain bulleted list (such as certificates): each bullet is its own entry.
  if (filled.length && filled.every((l) => BULLET.test(l))) {
    return filled.slice(0, 24).map((line) => {
      const text = line.replace(BULLET, '');
      const comma = text.indexOf(',');
      return comma > 10 && comma <= 80
        ? { title: tidy(text.slice(0, comma)), text: clip(tidy(text.slice(comma + 1)), 1000) }
        : { title: clip(text, 80), text: '' };
    });
  }
  const list = [];
  let entry = null;
  let gap = false;
  for (const line of unwrap(lines)) {
    if (!line) { gap = true; continue; }
    const bullet = BULLET.test(line);
    const text = line.replace(BULLET, '');
    // "JOB TITLE | PLACE" always starts a new entry.
    const parts = !bullet && text.includes('|') ? text.split('|').map(tidy).filter(Boolean) : [];
    const titled = parts.length > 1 && isCapitals(parts[0]);
    const status = !bullet && STATUS.test(text);
    const date = !bullet && !titled && !status && text.match(DATES);
    const short = !bullet && !status && text.length < 90 && !/[.!?]$/.test(text);
    const done = entry && (entry.details.length || entry.date);
    const starts = !entry || titled
      || (short && date && entry.date)
      || (short && !date && (entry.bulleted || (gap && done)));
    if (starts) {
      entry = { title: '', place: '', date: '', details: [], bulleted: false };
      list.push(entry);
    }
    gap = false;
    if (titled) {
      entry.title = titleCase(parts[0]);
      entry.place = titleCase(parts.slice(1).join(', '));
      continue;
    }
    const rest = date ? tidy(text.replace(date[0], ' ')) : tidy(text);
    if (date && !entry.date) entry.date = tidy(date[0].replace(/[()]/g, ''));
    if (!rest) continue;
    if (bullet) {
      entry.details.push(rest);
      entry.bulleted = true;
    } else if (status) entry.details.push(rest);
    else if (!entry.title) entry.title = titleCase(rest);
    else if (!entry.place && !entry.details.length && short) entry.place = titleCase(rest);
    else entry.details.push(rest);
  }
  return list.filter((e) => e.title || e.details.length).slice(0, 24).map((e) => {
    const heading = e.title || e.details.shift();
    const full = [heading, e.place].filter(Boolean).join(' — ');
    const short = full.length <= 80;
    const first = [short ? '' : e.place, e.date].filter(Boolean).join(' · ');
    const text = e.bulleted
      ? [first, ...e.details.map((d) => `• ${d}`)].filter(Boolean).join('\n')
      : [first, e.details.map((d) => d.replace(/[.;]$/, '')).join('. ')].filter(Boolean).join(' · ');
    return { title: clip(short ? full : heading, 80), text: clip(text, 1000) };
  });
}

// Projects are often one per line: "Name: what it is" or "Name: https://…"
function projectEntries(lines) {
  const named = [];
  const other = [];
  for (const line of unwrap(lines)) {
    const text = line.replace(BULLET, '');
    for (const part of /https?:|www\./.test(text) ? text.split('|') : [text]) {
      const match = part.match(/^\s*([^:]{2,60}):\s*(?!\/\/)(\S.*)$/);
      if (match) named.push({ title: tidy(match[1]), text: clip(tidy(match[2]), 1000) });
      else if (part.trim() || !line) other.push(line ? part.trim() : '');
    }
  }
  return [...named, ...entries(other)].slice(0, 24);
}

function words(lines) {
  // "Support: a, b" groups stay one per line, with wrapped lines joined back.
  const label = /^[^:,]{2,30}:(\s|$)/;
  const filled = lines.map((line) => line.replace(BULLET, '')).filter(Boolean);
  if (filled.length && label.test(filled[0])) {
    const groups = [];
    for (const line of filled) {
      if (label.test(line)) groups.push(line);
      else groups[groups.length - 1] += ` ${line}`;
    }
    return groups.map(tidy).join('\n');
  }
  const parts = lines.flatMap((line) => (BULLET.test(line) ? [line.replace(BULLET, '')] : line.split(/[•●▪|;]|,(?![^()]*\))/)))
    .map((part) => tidy(part).replace(/\.$/, ''))
    .filter((part) => part.length > 1);
  return [...new Set(parts)].join('  •  ');
}

export function parseCv(input) {
  const lines = input.map((line) => line.replace(/\s+/g, ' ').trim()).filter((line) => !PRIVATE.test(line));
  const groups = { top: [] };
  let type = 'top';
  for (const line of lines) {
    const heading = line && !BULLET.test(line) ? headingOf(line) : null;
    if (heading) {
      type = heading.type;
      if (groups[type]) groups[type].push('');
      else groups[type] = [];
      if (heading.rest) groups[type].push(heading.rest);
    } else groups[type].push(line);
  }

  // Contacts: never taken from the referees, who are other people.
  const own = Object.entries(groups).filter(([key]) => key !== 'referees').flatMap(([, value]) => value);
  const email = own.join('\n').match(EMAIL)?.[0] || '';
  const phone = tidy(own.join('\n').match(PHONE)?.[0] || '').replace(/-/g, ' ');
  const contactLines = [...groups.top, ...(groups.contact || [])];
  const labelled = contactLines.find((l) => /^(location|address|residence|town|city)\s*:/i.test(l));
  const places = contactLines.flatMap((l) => l.split(/[|•·]/)).filter((part) => TOWNS.test(part) && part.length < 80 && !EMAIL.test(part));
  // A town written on its own is better than a postal address.
  const location = labelled ? labelled.split(':').slice(1).join(':').split(/[|•·]/)[0]
    : places.find((part) => !/p\.? ?o\.? box/i.test(part)) || places[0] || '';

  const isContact = (l) => EMAIL.test(l) || PHONE.test(l) || /https?:|www\.|^(phone|tel|mobile|email|location|address)\b|p\.? ?o\.? box/i.test(l);
  const top = groups.top.filter((l) => l && !/^(curriculum vitae|resume|résumé|cv)$/i.test(l));
  const nameLine = top.slice(0, 6).map((l) => tidy(l.replace(/^(name\s*:|curriculum vitae( of| for)?|resume( of| for)?)/i, '').split(/[|•·]/)[0]))
    .find((l) => /^\p{L}[\p{L}.'’-]*( \p{L}[\p{L}.'’-]*){1,4}$/u.test(l) && l.length <= 60) || '';
  const name = titleCase(nameLine);
  const after = top.slice(top.findIndex((l) => nameLine && l.includes(nameLine)) + 1);
  const headline = titleCase(tidy(after.find((l) => l.length >= 3 && l.length <= 90 && !isContact(l) && !TOWNS.test(l) && !/[.!?]$/.test(l)) || ''));
  const intro = after.filter((l) => l.length > 90 && !isContact(l)).join(' ');

  const about = unwrap((groups.about || []).filter((l) => l && !isContact(l))).join(' ') || intro;
  const experience = entries(groups.experience || []);
  const projects = projectEntries(groups.projects || []);
  const education = entries(groups.education || []);
  const certificates = entries(groups.certificates || []);
  const attributes = words((groups.attributes || []).filter((l) => !isContact(l)));
  const skills = words((groups.skills || []).filter((l) => !isContact(l)));
  const languages = words((groups.languages || []).filter((l) => !isContact(l)));

  return { name: clip(name, 60), headline: clip(headline, 200), about: clip(about, 2000), experience, projects, education, certificates, skills: clip(skills, 2000), attributes: clip(attributes, 2000), languages: clip(languages, 2000), email: clip(email, 100), phone: clip(phone, 30), location: clip(tidy(location.replace(/p\.? ?o\.? box[^,]*,?/i, '')), 150),
    // Used only when no section headings were recognised.
    rest: type === 'top' ? clip(unwrap(after.filter((l) => l && !isContact(l))).join('\n'), 2000) : '',
  };
}

export function portfolioSections(cv, siteName) {
  const list = (title, items) => items.length && { type: 'list', title, items };
  const text = (title, body) => body && { type: 'text', title, body };
  return [
    { type: 'hero', title: cv.name || siteName, text: cv.headline || 'Welcome to my portfolio', button: cv.email || cv.phone ? 'Contact me' : '', link: cv.email ? `mailto:${cv.email}` : cv.phone },
    text('About me', cv.about || cv.rest),
    list('Experience', cv.experience),
    list('Projects', cv.projects),
    text('Skills', cv.skills),
    list('Education', cv.education),
    list('Certificates and awards', cv.certificates),
    text('Personal attributes', cv.attributes),
    text('Languages', cv.languages),
    { type: 'contact', title: 'Contact', phone: cv.phone, email: cv.email, location: cv.location },
  ].filter(Boolean);
}

export function summarise(cv) {
  const count = (items, one, many) => items.length && `${items.length} ${items.length === 1 ? one : many}`;
  return [
    cv.name,
    count(cv.experience, 'job', 'jobs'),
    count(cv.projects, 'project', 'projects'),
    count(cv.education, 'education entry', 'education entries'),
    cv.skills && 'skills',
    (cv.email || cv.phone) && 'contacts',
  ].filter(Boolean).join(', ');
}
