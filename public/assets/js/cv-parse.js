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
  referees: ['referees', 'references', 'referee', 'reference'],
};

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
const tidy = (text) => text.replace(/^[\s|,;:·\-–—]+|[\s|,;:·\-–—]+$/g, '').replace(/\s+/g, ' ');
const titleCase = (text) => (text === text.toUpperCase()
  ? text.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (c) => c.toUpperCase()) : text);

function headingOf(line) {
  const [before, ...after] = line.split(':');
  const key = before.toLowerCase().replace(/&/g, 'and').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^my /, '');
  if (before.length > 40) return null;
  const found = Object.keys(HEADINGS).find((type) => HEADINGS[type].includes(key));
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

function entries(lines) {
  const list = [];
  let entry = null;
  let gap = false;
  for (const line of unwrap(lines)) {
    if (!line) { gap = true; continue; }
    const bullet = BULLET.test(line);
    const text = line.replace(BULLET, '');
    const date = !bullet && text.match(DATES);
    const short = !bullet && text.length < 90 && !/[.!?]$/.test(text);
    const done = entry && (entry.details.length || entry.date);
    const starts = !entry
      || (short && date && entry.date)
      || (short && !date && (entry.bulleted || (gap && done)));
    if (starts) {
      entry = { title: '', place: '', date: '', details: [], bulleted: false };
      list.push(entry);
    }
    gap = false;
    const rest = date ? tidy(text.replace(date[0], ' ')) : tidy(text);
    if (date && !entry.date) entry.date = tidy(date[0].replace(/[()]/g, ''));
    if (!rest) continue;
    if (bullet) {
      entry.details.push(rest);
      entry.bulleted = true;
    } else if (!entry.title) entry.title = rest;
    else if (!entry.place && !entry.details.length && short) entry.place = rest;
    else entry.details.push(rest);
  }
  return list.filter((e) => e.title || e.details.length).slice(0, 24).map((e) => ({
    title: clip([e.title || e.details.shift(), e.place].filter(Boolean).join(' — '), 80),
    text: clip([e.date, e.details.map((d) => d.replace(/[.;]$/, '')).join('. ')].filter(Boolean).join(' · '), 300),
  }));
}

function words(lines) {
  const parts = lines.flatMap((line) => line.replace(BULLET, '').split(/[•●▪|;]|,(?![^()]*\))/))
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
      groups[type] ||= [];
      if (heading.rest) groups[type].push(heading.rest);
    } else groups[type].push(line);
  }

  // Contacts: never taken from the referees, who are other people.
  const own = Object.entries(groups).filter(([key]) => key !== 'referees').flatMap(([, value]) => value);
  const email = own.join('\n').match(EMAIL)?.[0] || '';
  const phone = tidy(own.join('\n').match(PHONE)?.[0] || '').replace(/-/g, ' ');
  const contactLines = [...groups.top, ...(groups.contact || [])];
  const labelled = contactLines.find((l) => /^(location|address|residence|town|city)\s*:/i.test(l));
  const located = labelled ? labelled.split(':').slice(1).join(':') : contactLines.find((l) => TOWNS.test(l) && l.length < 80) || '';
  const location = located.split(/[|•·]/).find((part) => labelled || TOWNS.test(part)) || '';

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
  const projects = entries(groups.projects || []);
  const education = entries(groups.education || []);
  const certificates = entries(groups.certificates || []);
  const skills = words((groups.skills || []).filter((l) => !isContact(l)));
  const languages = words((groups.languages || []).filter((l) => !isContact(l)));

  return { name: clip(name, 60), headline: clip(headline, 200), about: clip(about, 2000), experience, projects, education, certificates, skills: clip(skills, 2000), languages: clip(languages, 2000), email: clip(email, 100), phone: clip(phone, 30), location: clip(tidy(location), 150),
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
