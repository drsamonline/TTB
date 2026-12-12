// TTB — read an .xlsx workbook and give back its cells as CSV.
//
// The v0.11 audit deleted "Excel viewer" because it needed an unbundled library.
// It does not: an .xlsx is a ZIP of XML, and the browser has had the two pieces
// needed to open one for years — DecompressionStream('deflate-raw') for the ZIP
// and DOMParser-free string scanning for the sheet XML. So this reads the real
// file, on the device, with no upload and no dependency.
//
// Deliberate limits, because a viewer that lies is worse than one that stops:
//   * cell VALUES only — formulas are reported as the value Excel last stored,
//     not recalculated (a browser has no spreadsheet engine);
//   * number formats are not applied, so a date arrives as its serial number
//     (45000, not 2023-03-15). The tool says so in its output rather than
//     guessing a locale;
//   * .xls (the 1997 binary format) and .xlsb are refused by name — they are a
//     different container, not a different extension.

const utf8 = (bytes) => new TextDecoder('utf-8').decode(bytes);

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw Error('This browser cannot decompress files (DecompressionStream is missing), so the workbook cannot be opened.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();
  const done = (async () => {
    const chunks = [];
    for (;;) {
      const { done: d, value } = await reader.read();
      if (d) break;
      chunks.push(value);
    }
    const total = chunks.reduce((n, c) => n + c.length, 0);
    const out = new Uint8Array(total);
    let at = 0;
    for (const c of chunks) { out.set(c, at); at += c.length; }
    return out;
  })();
  writer.write(bytes);
  writer.close();
  return done;
}

// ------------------------------------------------------------------- ZIP

export async function unzip(bytes) {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const u16 = (o) => view.getUint16(o, true);
  const u32 = (o) => view.getUint32(o, true);

  // End of central directory: scan back over the (max 64 KB) comment.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (u32(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw Error('Not a ZIP container — an .xlsx file starts with "PK". If this is a .xls or .xlsb, this tool cannot read it.');

  const count = u16(eocd + 10);
  let p = u32(eocd + 16);
  const files = new Map();
  for (let n = 0; n < count && p + 46 <= buf.length; n++) {
    if (u32(p) !== 0x02014b50) break;
    const method = u16(p + 10);
    const compSize = u32(p + 20);
    const nameLen = u16(p + 28);
    const extraLen = u16(p + 30);
    const commentLen = u16(p + 32);
    const localOff = u32(p + 42);
    const name = utf8(buf.subarray(p + 46, p + 46 + nameLen));
    if (u32(localOff) === 0x04034b50) {
      const lNameLen = u16(localOff + 26);
      const lExtraLen = u16(localOff + 28);
      const dataStart = localOff + 30 + lNameLen + lExtraLen;
      const data = buf.subarray(dataStart, dataStart + compSize);
      files.set(name, { method, data });
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

async function readEntry(files, name) {
  const entry = files.get(name);
  if (!entry) return null;
  if (entry.method === 0) return utf8(entry.data);
  if (entry.method === 8) return utf8(await inflateRaw(entry.data));
  throw Error(`Unsupported compression in the workbook (method ${entry.method}).`);
}

// ------------------------------------------------------------------- XML

const unescapeXML = (s) => String(s)
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&amp;/g, '&');

function textOf(xml) {
  // every <t> inside the fragment, concatenated (rich text runs are one string)
  const out = [];
  const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let m;
  while ((m = re.exec(xml))) out.push(unescapeXML(m[1]));
  return out.join('');
}

export function colToIndex(ref) {
  const letters = String(ref).match(/^[A-Z]+/i)?.[0] || '';
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n; // 1-based, 0 when the ref has no letters
}

const indexToCol = (n) => {
  let s = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};

// --------------------------------------------------------------- workbook

async function sheetList(files) {
  const wb = await readEntry(files, 'xl/workbook.xml');
  if (!wb) throw Error('The workbook has no xl/workbook.xml — this is not an .xlsx file.');
  const rels = (await readEntry(files, 'xl/_rels/workbook.xml.rels')) || '';
  const targets = new Map();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = m[0].match(/Id="([^"]+)"/)?.[1];
    const target = m[0].match(/Target="([^"]+)"/)?.[1];
    if (id && target) targets.set(id, target.replace(/^\/?xl\//, '').replace(/^\//, ''));
  }
  const sheets = [];
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const name = unescapeXML(m[0].match(/name="([^"]*)"/)?.[1] ?? '');
    const rid = m[0].match(/r:id="([^"]+)"/)?.[1];
    const file = rid && targets.get(rid);
    if (name) sheets.push({ name, file: file ? `xl/${file}` : null });
  }
  return sheets;
}

async function sharedStrings(files) {
  const xml = await readEntry(files, 'xl/sharedStrings.xml');
  if (!xml) return [];
  const out = [];
  for (const m of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) out.push(textOf(m[1]));
  return out;
}

function parseSheet(xml, shared) {
  const rows = new Map(); // row number -> array of cells (1-based columns)
  let maxCol = 0;
  let maxRow = 0;
  let rowNo = 0;

  for (const rm of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const attr = rm[1];
    const rAttr = attr.match(/\br="(\d+)"/);
    rowNo = rAttr ? Number(rAttr[1]) : rowNo + 1;
    const cells = [];
    let cursor = 0;
    for (const cm of rm[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const cAttr = cm[1] || '';
      const inner = cm[2] || '';
      const ref = cAttr.match(/\br="([A-Z]+\d+)"/i)?.[1];
      const type = cAttr.match(/\bt="([^"]+)"/)?.[1] || 'n';
      const col = ref ? colToIndex(ref) : cursor + 1;
      cursor = col;

      let value = '';
      if (type === 'inlineStr') {
        value = textOf(inner);
      } else {
        const v = inner.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1];
        const f = inner.match(/<f(?:\s[^>]*)?>([\s\S]*?)<\/f>/)?.[1];
        const stored = v != null && v.trim() !== '';
        if (!stored && f != null) value = '=' + unescapeXML(f); // no cached result: show the formula
        else if (!stored) value = '';
        else if (type === 's') value = shared[Number(v)] ?? '';
        else if (type === 'b') value = v.trim() === '1' ? 'TRUE' : 'FALSE';
        else if (type === 'str' || type === 'e') value = unescapeXML(v);
        else value = unescapeXML(v);
      }
      cells[col] = value;
      if (col > maxCol) maxCol = col;
    }
    if (rowNo > maxRow) maxRow = rowNo;
    rows.set(rowNo, cells);
  }
  return { rows, maxRow, maxCol };
}

const csvCell = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function xlsxToCsv(bytes, sheetChoice = '') {
  const files = await unzip(bytes);
  const sheets = await sheetList(files);
  if (!sheets.length) throw Error('The workbook lists no sheets.');

  let sheet = sheets[0];
  const choice = String(sheetChoice || '').trim();
  if (choice) {
    const byName = sheets.find((s) => s.name.toLowerCase() === choice.toLowerCase());
    const byIndex = /^\d+$/.test(choice) ? sheets[Number(choice) - 1] : null;
    sheet = byName || byIndex;
    if (!sheet) {
      throw Error(`No sheet called “${choice}”. This workbook has ${sheets.length}: ${sheets.map((s, i) => `${i + 1}. ${s.name}`).join(', ')}.`);
    }
  } else if (sheets.length > 1) {
    throw Error(`This workbook has ${sheets.length} sheets: ${sheets.map((s, i) => `${i + 1}. ${s.name}`).join(', ')}. Enter the number or the name of the one you want.`);
  }

  const path = sheet.file || 'xl/worksheets/sheet1.xml';
  const xml = await readEntry(files, path);
  if (!xml) throw Error(`The sheet “${sheet.name}” points at ${path}, which is not in the file.`);
  const shared = await sharedStrings(files);
  const { rows, maxRow, maxCol } = parseSheet(xml, shared);
  if (!maxRow || !maxCol) throw Error(`The sheet “${sheet.name}” is empty.`);

  const lines = [];
  for (let r = 1; r <= maxRow; r++) {
    const cells = rows.get(r) || [];
    const line = [];
    for (let c = 1; c <= maxCol; c++) line.push(csvCell(cells[c]));
    lines.push(line.join(','));
  }
  const first = (rows.get(1) || []).slice(1, maxCol + 1);
  const header = first.filter((v) => v != null && v !== '').length;
  const note = `${sheet.name}: ${maxRow} ${maxRow === 1 ? 'row' : 'rows'} × ${maxCol} ${maxCol === 1 ? 'column' : 'columns'}`
    + `${header ? '' : ' (no header row detected)'}`
    + `\nValues only — formulas are not recalculated (a cell with no stored result shows its formula), and dates come through as serial numbers.`;
  return { csv: lines.join('\n'), note, sheet: sheet.name, rows: maxRow, cols: maxCol };
}

export { indexToCol };
