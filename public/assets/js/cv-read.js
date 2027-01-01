// Reads a CV (PDF or Word .docx) into plain lines of text, inside the visitor's browser.
// The file is never uploaded.
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_PAGES = 10;

export async function readCv(file) {
  if (file.size > MAX_BYTES) throw new Error('That file is too big. Use a CV under 5 MB.');
  const name = file.name.toLowerCase();
  let lines;
  try {
    if (name.endsWith('.pdf') || file.type === 'application/pdf') lines = await readPdf(file);
    else if (name.endsWith('.docx')) lines = await readDocx(file);
    else throw new Error('type');
  } catch (error) {
    if (error.message === 'type') throw new Error('Choose a PDF or a Word (.docx) file. Old .doc files and photos do not work.');
    if (error.name === 'PasswordException') throw new Error('That PDF has a password. Save a copy without one.');
    throw new Error('Could not read that file. Try saving your CV as a PDF again.');
  }
  if (lines.join('').replace(/\s/g, '').length < 80) {
    throw new Error('No text found. A scanned or photographed CV cannot be read: export it from Word or Google Docs as a PDF.');
  }
  return lines;
}

async function readPdf(file) {
  const pdfjs = await import('../vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, disableFontFace: true });
  const doc = await task.promise;
  const lines = [];
  for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n += 1) {
    const page = await doc.getPage(n);
    const { items } = await page.getTextContent();
    const words = items.filter((i) => i.str.trim()).map((i) => ({
      text: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: i.height || Math.abs(i.transform[3]),
    }));
    for (const column of columns(words, page.view[2])) lines.push(...toLines(column), '');
  }
  await task.destroy();
  return lines;
}

// Many CVs have a side column. Find a clear vertical gap and read each side on its own.
function columns(words, width) {
  let best = null;
  for (let split = width * 0.25; split <= width * 0.65; split += 4) {
    const left = words.filter((w) => w.x + w.w <= split);
    const right = words.filter((w) => w.x >= split);
    const crossing = words.length - left.length - right.length;
    const enough = Math.max(6, words.length * 0.2);
    // A real side column has lines of its own, not just dates beside the main text.
    const own = right.filter((w) => !left.some((l) => Math.abs(l.y - w.y) < 2)).length;
    if (left.length >= enough && right.length >= enough && own >= right.length * 0.25
      && crossing <= words.length * 0.06 && (!best || crossing < best.crossing)) {
      best = { split, crossing };
    }
  }
  if (!best) return [words];
  const head = words.filter((w) => w.x < best.split && w.x + w.w > best.split); // full-width lines, usually the name
  const left = words.filter((w) => w.x + w.w <= best.split);
  const right = words.filter((w) => w.x >= best.split);
  const main = right.length > left.length ? [right, left] : [left, right];
  return [head, ...main].filter((part) => part.length);
}

function toLines(words) {
  const rows = [];
  for (const word of [...words].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row.y - word.y) <= Math.max(2, word.h * 0.4)) row.words.push(word);
    else rows.push({ y: word.y, h: word.h, words: [word] });
  }
  const cells = rows.map(splitCells);
  const lines = [];
  for (let i = 0; i < rows.length; i += 1) {
    if (i && rows[i - 1].y - rows[i].y > Math.max(rows[i].h, rows[i - 1].h) * 2) lines.push('');
    const block = sideBySide(cells, i);
    if (block) {
      lines.push(...block.left, '', ...block.right, '');
      i = block.end - 1;
    } else lines.push(join(cells[i]));
  }
  return lines;
}

// Break a row wherever there is a wide empty space.
function splitCells(row) {
  const cells = [];
  let end = null;
  for (const word of row.words.sort((a, b) => a.x - b.x)) {
    if (end === null || word.x - end > row.h * 1.8) cells.push({ x: word.x, text: word.text });
    else {
      const cell = cells[cells.length - 1];
      if (word.x - end > row.h * 0.15 && !cell.text.endsWith(' ')) cell.text += ' ';
      cell.text += word.text;
    }
    end = word.x + word.w;
    cells[cells.length - 1].end = end;
  }
  return cells;
}

const join = (cells) => cells.map((c) => c.text).join(' ').replace(/\s+/g, ' ').trim();

// Two blocks of text next to each other (such as a skills grid) are read one after the other.
function sideBySide(cells, start) {
  if (cells[start].length !== 2) return null;
  const x = cells[start][1].x;
  const left = [];
  const right = [];
  let end = start;
  for (; end < cells.length; end += 1) {
    const row = cells[end];
    const second = row.find((c) => Math.abs(c.x - x) < 8);
    const first = row.filter((c) => c !== second);
    if (first.length > 1 || first.some((c) => c.end > x)) break;
    if (first.length) left.push(join(first));
    if (second) right.push(second.text.trim());
  }
  // Only real paragraphs or lists: not dates on the right, and not short labels on the left.
  const long = (list) => list.length >= 2 && list.join('').length / list.length > 16;
  return long(left) && long(right) ? { left, right, end } : null;
}

// A .docx file is a zip archive holding XML.
async function readDocx(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('not a zip');
  const entries = new Map();
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i -= 1) {
    const nameLength = view.getUint16(at + 28, true);
    entries.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)), {
      method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), offset: view.getUint32(at + 42, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  const names = [...entries.keys()].filter((n) => /^word\/header\d*\.xml$/.test(n)).sort();
  names.push('word/document.xml');
  const lines = [];
  for (const name of names) {
    const entry = entries.get(name);
    if (!entry) throw new Error('not a Word file');
    const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
    let data = new Blob([bytes.subarray(start, start + entry.size)]);
    if (entry.method === 8) data = await new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    lines.push(...paragraphs(await data.text()));
  }
  return lines;
}

function paragraphs(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  doc.querySelectorAll('Fallback').forEach((node) => node.remove()); // repeated copies of text boxes
  return [...doc.getElementsByTagName('w:p')].flatMap((p) => {
    let text = '';
    for (const node of p.getElementsByTagName('*')) {
      if (node.closest('p') !== p) continue;
      if (node.nodeName === 'w:t') text += node.textContent;
      else if (node.nodeName === 'w:tab' && node.parentNode.nodeName === 'w:r') text += ' ';
      else if (node.nodeName === 'w:br') text += '\n';
    }
    const listStyle = p.getElementsByTagName('w:pStyle')[0]?.getAttribute('w:val') || '';
    if (text.trim() && (p.getElementsByTagName('w:numPr').length || /^List/.test(listStyle))) text = `• ${text}`;
    return text.split('\n').map((line) => line.replace(/\s+/g, ' ').trim());
  });
}
