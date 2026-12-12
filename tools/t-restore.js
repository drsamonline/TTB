// TTB — the three tools the v0.11 audit deleted and could not restore.
//
// The audit removed 29 entries that "could never produce a result in a browser",
// 22 of them for needing an unbundled library: Prettier, OpenPGP, the Excel
// viewer and every PDF tool. Three of those four were the wrong call, and this
// module is the correction:
//
//   formatting  -> t-format.js: a tokenizer-driven formatter (no Prettier needed)
//   signing     -> t-sign.js:   minisign verification (Ed25519 is in WebCrypto)
//   spreadsheets-> t-sheet.js:  a real .xlsx reader (ZIP + DecompressionStream)
//
// PDF stays out, and the reason is written down rather than hidden: a PDF text
// layer needs a font/CMap engine (hayro, pdf.js, mupdf) — that is a megabyte of
// third-party code, and the fleet already has offline-pdf-toolkit for it. TTB
// points there instead of pretending.

import { verifyMinisign } from './t-sign.js';
import { xlsxToCsv } from './t-sheet.js';

const bytesOf = async (file) => {
  if (!file) return null;
  if (file.buf instanceof Uint8Array) return file.buf;
  if (file.buf instanceof ArrayBuffer) return new Uint8Array(file.buf);
  if (file.dataUrl) {
    const b64 = String(file.dataUrl).split(',')[1] || '';
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return null;
};

export const TTB_RESTORE = {
  'minisign verify': {
    name: 'Minisign signature verify',
    cat: 'security',
    inputs: [
      { key: 'file', label: 'Signed file', type: 'file', hint: 'The file the signature is about' },
      { key: 'sig', label: 'Signature', type: 'textarea', hint: 'Contents of the .minisig file' },
      { key: 'pub', label: 'Public key', type: 'textarea', hint: 'Contents of the .pub file' },
    ],
    run: async (text, ctx = {}) => {
      const signature = String(ctx.sig ?? '').trim();
      const publicKey = String(ctx.pub ?? '').trim();
      if (!signature) throw Error('Paste the .minisig file — it has four lines: two comments and two base64 blocks.');
      if (!publicKey) throw Error('Paste the public key file — minisign writes it as two lines.');
      const fileBytes = await bytesOf(ctx.file);
      const message = fileBytes || new TextEncoder().encode(String(ctx.text ?? ''));
      if (!message.length) throw Error('Choose the signed file (or paste the signed text).');
      return verifyMinisign({ message, signature, publicKey });
    },
  },

  'xlsx viewer': {
    name: 'XLSX viewer',
    cat: 'data',
    inputs: [
      { key: 'file', label: 'Workbook', type: 'file', accept: '.xlsx' },
      { key: 'sheet', label: 'Sheet (name or number)', type: 'text', hint: 'Leave empty for a single-sheet workbook' },
      { key: 'header', label: 'Add a comment header', type: 'checkbox', value: true },
    ],
    run: async (text, ctx = {}) => {
      const bytes = await bytesOf(ctx.file);
      if (!bytes) throw Error('Choose an .xlsx file.');
      if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
        throw Error('That file is not a ZIP container, so it is not an .xlsx. The old .xls format and .xlsb cannot be read here.');
      }
      const { csv, note } = await xlsxToCsv(bytes, ctx.sheet);
      return ctx.header === false ? csv : `# ${note.split('\n').join('\n# ')}\n${csv}`;
    },
  },
};

// The formatter replaces the regex implementation in t-dev-data.js rather than
// sitting beside it: two tools called "beautify" with one of them wrong is how
// a toolbox loses trust. dev.js calls this for the existing catalog entry.
export { formatCode } from './t-format.js';
