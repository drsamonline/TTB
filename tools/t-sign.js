// TTB — minisign signature verification, in the browser, with no network.
//
// TTB's v0.11 audit deleted "OpenPGP viewer" because it needed an unbundled
// library. That was true of OpenPGP; it is not true of minisign. A minisign
// signature is Ed25519 over the file (or over its BLAKE2b-512 digest), and both
// halves are available here: Ed25519 comes from WebCrypto, BLAKE2b-512 is
// implemented below (WebCrypto has no BLAKE2). So the tool verifies for real
// instead of displaying a file and claiming nothing.
//
// Formats: legacy `.minisig` ("Ed" = raw Ed25519, "ED" = prehashed) and the
// Ed25519 variant of the newer `.minisig2`. SLH-DSA keys (minisign 2's default
// key type) are refused by name — that algorithm is not in WebCrypto, and saying
// so is better than a false "invalid signature".

// ------------------------------------------------------------ BLAKE2b-512
// Reference: RFC 7693. 64-bit words held as (lo, hi) 32-bit pairs so the code
// runs identically in every browser and in Node without BigInt.

const B2_IV = new Uint32Array([
  0xf3bcc908, 0x6a09e667, 0x84caa73b, 0xbb67ae85, 0xfe94f82b, 0x3c6ef372, 0x5f1d36f1, 0xa54ff53a,
  0xade682d1, 0x510e527f, 0x2b3e6c1f, 0x9b05688c, 0xfb41bd6b, 0x1f83d9ab, 0x137e2179, 0x5be0cd19,
]);

const B2_SIGMA = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
  [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4],
  [7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8],
  [9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13],
  [2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9],
  [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11],
  [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10],
  [6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5],
  [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0],
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
];

function b2G(v, a, b, c, d, xl, xh, yl, yh) {
  const at = a * 2, bt = b * 2, ct = c * 2, dt = d * 2;
  const TWO32 = 4294967296;
  // a = a + b + x   (a carry can be 2 when all three are near 2^32, so it is
  // divided out rather than compared against a single overflow)
  let lo = v[at] + v[bt] + xl;
  let hi = v[at + 1] + v[bt + 1] + xh + Math.floor(lo / TWO32);
  v[at] = lo >>> 0; v[at + 1] = hi >>> 0;
  // d = rotr64(d ^ a, 32)
  let dl = v[dt] ^ v[at], dh = v[dt + 1] ^ v[at + 1];
  v[dt] = dh; v[dt + 1] = dl;
  // c = c + d
  lo = v[ct] + v[dt];
  hi = v[ct + 1] + v[dt + 1] + Math.floor(lo / TWO32);
  v[ct] = lo >>> 0; v[ct + 1] = hi >>> 0;
  // b = rotr64(b ^ c, 24)
  let bl = v[bt] ^ v[ct], bh = v[bt + 1] ^ v[ct + 1];
  v[bt] = ((bl >>> 24) | (bh << 8)) >>> 0;
  v[bt + 1] = ((bh >>> 24) | (bl << 8)) >>> 0;
  // a = a + b + y
  lo = v[at] + v[bt] + yl;
  hi = v[at + 1] + v[bt + 1] + yh + Math.floor(lo / TWO32);
  v[at] = lo >>> 0; v[at + 1] = hi >>> 0;
  // d = rotr64(d ^ a, 16)
  dl = v[dt] ^ v[at]; dh = v[dt + 1] ^ v[at + 1];
  v[dt] = ((dl >>> 16) | (dh << 16)) >>> 0;
  v[dt + 1] = ((dh >>> 16) | (dl << 16)) >>> 0;
  // c = c + d
  lo = v[ct] + v[dt];
  hi = v[ct + 1] + v[dt + 1] + Math.floor(lo / TWO32);
  v[ct] = lo >>> 0; v[ct + 1] = hi >>> 0;
  // b = rotr64(b ^ c, 63) == rotl64(x, 1)
  bl = v[bt] ^ v[ct]; bh = v[bt + 1] ^ v[ct + 1];
  v[bt] = ((bl << 1) | (bh >>> 31)) >>> 0;
  v[bt + 1] = ((bh << 1) | (bl >>> 31)) >>> 0;
}

export function blake2b512(input) {
  const data = input instanceof Uint8Array ? input : new Uint8Array(input);
  const h = new Uint32Array(16);
  h.set(B2_IV);
  h[0] ^= 0x01010040; // digest length 64, no key
  const v = new Uint32Array(32);
  const m = new Uint32Array(32);
  // BLAKE2 adds no padding block: an exact multiple of 128 ends on a full block
  // that is itself flagged final, and an empty input is one empty final block.
  const blocks = Math.max(1, Math.ceil(data.length / 128));
  let t0 = 0;
  let t1 = 0;

  for (let i = 0; i < blocks; i++) {
    const start = i * 128;
    const last = i === blocks - 1;
    const len = last ? data.length - start : 128;
    m.fill(0);
    // 16 little-endian 64-bit words, each held as a (lo, hi) pair
    for (let j = 0; j < 128; j++) {
      const byte = j < len ? data[start + j] : 0;
      const w = (j >> 3) * 2 + (j & 4 ? 1 : 0);
      m[w] = (m[w] | (byte << (8 * (j & 3)))) >>> 0;
    }
    t0 += len;
    if (t0 > 0xffffffff) { t0 -= 0x100000000; t1++; }
    v.set(h);
    v.set(B2_IV, 16);
    v[24] ^= t0; v[25] ^= t1;
    if (last) { v[28] = ~v[28] >>> 0; v[29] = ~v[29] >>> 0; }
    for (let r = 0; r < 12; r++) {
      const s = B2_SIGMA[r];
      const w = (k) => [m[s[k] * 2], m[s[k] * 2 + 1]];
      let x = w(0), y = w(1); b2G(v, 0, 4, 8, 12, x[0], x[1], y[0], y[1]);
      x = w(2); y = w(3); b2G(v, 1, 5, 9, 13, x[0], x[1], y[0], y[1]);
      x = w(4); y = w(5); b2G(v, 2, 6, 10, 14, x[0], x[1], y[0], y[1]);
      x = w(6); y = w(7); b2G(v, 3, 7, 11, 15, x[0], x[1], y[0], y[1]);
      x = w(8); y = w(9); b2G(v, 0, 5, 10, 15, x[0], x[1], y[0], y[1]);
      x = w(10); y = w(11); b2G(v, 1, 6, 11, 12, x[0], x[1], y[0], y[1]);
      x = w(12); y = w(13); b2G(v, 2, 7, 8, 13, x[0], x[1], y[0], y[1]);
      x = w(14); y = w(15); b2G(v, 3, 4, 9, 14, x[0], x[1], y[0], y[1]);
    }
    for (let k = 0; k < 16; k++) h[k] ^= v[k] ^ v[k + 16];
  }

  const out = new Uint8Array(64);
  for (let k = 0; k < 16; k++) {
    out[k * 4] = h[k] & 0xff;
    out[k * 4 + 1] = (h[k] >>> 8) & 0xff;
    out[k * 4 + 2] = (h[k] >>> 16) & 0xff;
    out[k * 4 + 3] = (h[k] >>> 24) & 0xff;
  }
  return out;
}

// ---------------------------------------------------------------- base64

export function b64ToBytes(s) {
  const clean = String(s).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = clean.length % 4 ? '='.repeat(4 - (clean.length % 4)) : '';
  let bin;
  if (typeof atob === 'function') bin = atob(clean + pad);
  else bin = Buffer.from(clean + pad, 'base64').toString('binary');
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToB64(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return typeof btoa === 'function' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64');
}

const hex = (a) => [...a].map((x) => x.toString(16).padStart(2, '0')).join('');
const u32 = (a, o) => (a[o] | (a[o + 1] << 8) | (a[o + 2] << 16) | (a[o + 3] << 24)) >>> 0;

// ------------------------------------------------------------ minisign

const ALGS = { Ed: 'raw Ed25519 over the file', ED: 'Ed25519 over the BLAKE2b-512 of the file' };

function parseSigFile(text) {
  const lines = String(text).replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim() !== '');
  if (lines.length < 2) throw Error('That does not look like a minisign signature file (two base64 lines expected).');
  const untrusted = lines[0].startsWith('untrusted comment:') ? lines[0].slice('untrusted comment:'.length).trim() : '';
  const sigBlob = b64ToBytes(lines[1]);
  if (sigBlob.length < 74) throw Error(`The signature line is ${sigBlob.length} bytes; a minisign signature is 74.`);
  const alg = String.fromCharCode(sigBlob[0], sigBlob[1]);
  const keyId = sigBlob.slice(2, 10);
  const sig = sigBlob.slice(10, 74);
  let trusted = null;
  let globalSig = null;
  if (lines.length >= 4 && lines[2].startsWith('trusted comment:')) {
    trusted = lines[2].slice('trusted comment:'.length).replace(/^ /, '');
    globalSig = b64ToBytes(lines[3]);
  }
  return { untrusted, alg, keyId, sig, trusted, globalSig };
}

function parsePubKey(text) {
  const lines = String(text).replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim() !== '');
  const b64 = lines.find((l) => !l.startsWith('untrusted comment:'));
  if (!b64) throw Error('No public key found. Paste the two-line minisign public key file.');
  const blob = b64ToBytes(b64);
  if (blob.length !== 42) throw Error(`A minisign public key is 42 bytes; this one is ${blob.length}.`);
  const alg = String.fromCharCode(blob[0], blob[1]);
  return { alg, keyId: blob.slice(2, 10), key: blob.slice(10, 42) };
}

async function ed25519Verify(pubRaw, msg, sig) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw Error('WebCrypto is not available here, so the signature cannot be checked.');
  let key;
  try {
    key = await subtle.importKey('raw', pubRaw, { name: 'Ed25519' }, false, ['verify']);
  } catch {
    throw Error('This browser has no Ed25519 in WebCrypto (Chrome 113+, Firefox 129+, Safari 17+). The signature was not checked.');
  }
  return subtle.verify({ name: 'Ed25519' }, key, sig, msg);
}

export async function verifyMinisign({ message, signature, publicKey }) {
  const pub = parsePubKey(publicKey);
  if (pub.alg !== 'Ed') throw Error(`Unsupported public key algorithm "${pub.alg}". SLH-DSA keys (minisign 2's default) cannot be checked in a browser.`);
  const sigFile = parseSigFile(signature);
  if (sigFile.alg !== 'Ed' && sigFile.alg !== 'ED') {
    throw Error(`Unsupported signature algorithm "${sigFile.alg}". SLH-DSA signatures cannot be checked in a browser — re-sign with an Ed25519 key (minisign -G -E).`);
  }
  if (hex(sigFile.keyId) !== hex(pub.keyId)) {
    throw Error(`This signature was made by key ${hex(sigFile.keyId)} but the public key is ${hex(pub.keyId)}.`);
  }
  const body = typeof message === 'string' ? new TextEncoder().encode(message) : message;
  const target = sigFile.alg === 'ED' ? blake2b512(body) : body;
  const ok = await ed25519Verify(pub.key, target, sigFile.sig);

  let commentOk = null;
  if (sigFile.globalSig && sigFile.trusted != null) {
    const tc = new TextEncoder().encode(sigFile.trusted);
    const joined = new Uint8Array(64 + tc.length);
    joined.set(sigFile.sig, 0);
    joined.set(tc, 64);
    commentOk = await ed25519Verify(pub.key, joined, sigFile.globalSig);
  }

  const rows = [
    `Signature:      ${ok ? 'VALID' : 'INVALID'}`,
    `Algorithm:      ${sigFile.alg} — ${ALGS[sigFile.alg]}`,
    `Key id:         ${hex(pub.keyId)}`,
    `Trusted comment:${sigFile.trusted != null ? ` ${sigFile.trusted}` : ' (none in this file)'}`,
  ];
  if (commentOk !== null) rows.push(`Comment sig:    ${commentOk ? 'VALID (the trusted comment was not altered)' : 'INVALID (the trusted comment does not match the signature)'}`);
  rows.push(`Untrusted:      ${sigFile.untrusted || '(none)'} — the comment above the signature, never covered by it`);
  rows.push('');
  rows.push(ok && commentOk !== false
    ? 'The file is exactly what the holder of this key signed.'
    : 'Do not trust this file: the bytes do not match the signature.');
  return rows.join('\n');
}
