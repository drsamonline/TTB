// TTB smoke test — catalog integrity, dispatcher coverage, registry metadata.
import assert from 'node:assert/strict';
import './data/tools.js';
import fs from 'node:fs';
const meta = JSON.parse(fs.readFileSync(new URL('./PROJECT_METADATA.json', import.meta.url), 'utf8'));

const catalog = globalThis.TTB_CATALOG;
assert.ok(Array.isArray(catalog), 'catalog should be an array');
assert.equal(catalog.length, meta.tools, `expected ${meta.tools} catalog entries, got ${catalog.length}`);

const ids = catalog.map((t) => t.id);
assert.equal(new Set(ids).size, ids.length, 'catalog ids must be unique');
const names = catalog.map((t) => t.name.toLowerCase());
assert.equal(new Set(names).size, names.length, 'catalog names must be unique');
const cats = new Set(catalog.map((t) => t.category));
assert.equal(cats.size, 18, `expected 18 categories, got ${cats.size}`);

// chrome stub so browser-only handlers can be exercised under Node
const R = (v) => () => Promise.resolve(v);
globalThis.chrome = new Proxy({}, {
  get: (_, k) => {
    if (k === 'scripting') return { executeScript: R([{ result: 'ok' }]), insertCSS: R() };
    if (k === 'tabs') return { query: R([]), update: R({}), reload: R(), remove: R(), discard: R(), group: R(1), setZoom: R(), sendMessage: R(), create: R({}), captureVisibleTab: R('data:image/png;base64,') };
    if (k === 'cookies') return { getAll: R([]) };
    if (k === 'history') return { search: R([]), deleteRange: R() };
    if (k === 'downloads') return { search: R([]), download: R(1) };
    if (k === 'bookmarks') return { getTree: R({}), search: R([]) };
    if (k === 'management') return { getAll: R([]) };
    if (k === 'browsingData') return { remove: R() };
    if (k === 'fontSettings') return { getFontList: R([]) };
    if (k === 'permissions') return { getAll: R({}) };
    if (k === 'alarms') return { create: R() };
    if (k === 'storage') return { local: { get: R({}), set: R() }, session: { get: R({}), set: R() } };
    if (k === 'runtime') return { getManifest: () => ({ version: '0.9.0' }), getURL: (u) => u };
    return R(undefined);
  },
  apply: () => Promise.resolve(undefined),
});

const { runTool } = await import('./tools/core.js');
const { tools, getImplementation } = await import('./ui/registry.js');

let fallback = 0, threw = 0;
for (const t of catalog) {
  try {
    const r = await runTool(t.name, { text: '100', a: '100', b: '5', c: '1', d: '1', tab: { id: 1, url: 'https://example.com', title: 'x', windowId: 1 } });
    const s = typeof r === 'string' ? r : JSON.stringify(r);
    if (s.startsWith('Catalog entry:')) { fallback++; console.error('  no handler:', t.name); }
  } catch { threw++; }
}
assert.equal(fallback, 0, `${fallback} catalog entries have no handler`);
console.log(`dispatcher: ${catalog.length - fallback}/${catalog.length} resolved, ${threw} need specific input (ok)`);

// registry metadata sanity
const withInputs = tools.filter((t) => t.inputs && t.inputs.length);
assert.ok(withInputs.length > 40, `expected many tools to expose inputs, got ${withInputs.length}`);
assert.ok(tools.find((t) => t.name === 'History cleaner')?.dangerous, 'History cleaner must be flagged dangerous');
assert.ok(tools.find((t) => t.name === 'Cookie cleaner')?.dangerous, 'Cookie cleaner must be flagged dangerous');
assert.equal(tools.find((t) => t.name === 'Markdown preview')?.output, 'html');
assert.equal(tools.find((t) => t.name === 'QR gen')?.output, 'image');
assert.ok(getImplementation('Lorem ipsum'), 'new handlers should be registered');

// a couple of real computations
assert.equal(await runTool('Roman numerals', { text: '1987' }), 'MCMLXXXVII');
assert.match(await runTool('Base converter', { text: '255', b: '10', c: '16' }), /FF/);
assert.match(await runTool('Slug generator', { text: 'Hello, World!' }), /hello-world/);
// Case converter, title mode: the rest of the word goes down, and an apostrophe
// does not start a new one — "don't" used to become "Don't" with a capital T,
// and an all-caps input came back unchanged.
assert.equal(await runTool('Case converter', { text: 'HELLO WORLD', mode: 'Title Case' }), 'Hello World');
assert.equal(await runTool('Case converter', { text: 'hello WORLD', mode: 'Title Case' }), 'Hello World');
assert.equal(await runTool('Case converter', { text: "don't stop", mode: 'Title Case' }), "Don't Stop");
assert.equal(await runTool('Case converter', { text: 'Hello World', mode: 'lower' }), 'hello world');
const luhn = await runTool('Credit card validator (Luhn)', { text: '4242424242424242' });
assert.equal(luhn, 'Valid');
assert.equal(await runTool('NATO phonetic alphabet', { text: 'SOS' }), 'Sierra Oscar Sierra');
assert.equal(await runTool('NATO phonetic alphabet', { text: 'a-1' }), 'Alfa 1');

// Number to words — the grouping IS the feature, so each system is checked
// against a number whose grouping differs between them.
const nw = (text, b) => runTool('Number to words', { text, b: b || 'Indian (lakh/crore)' });
assert.equal(await nw('0'), 'Zero');
assert.equal(await nw('19'), 'Nineteen');
assert.equal(await nw('100'), 'One Hundred');
assert.equal(await nw('999'), 'Nine Hundred Ninety-Nine');
assert.equal(await nw('100000'), 'One Lakh');
assert.equal(await nw('12345678'), 'One Crore Twenty-Three Lakh Forty-Five Thousand Six Hundred Seventy-Eight');
assert.equal(await nw('12345678', 'International (million/billion)'), 'Twelve Million Three Hundred Forty-Five Thousand Six Hundred Seventy-Eight');
assert.equal(await nw('1000000000'), 'One Hundred Crore');
assert.equal(await nw('1000000000', 'International (million/billion)'), 'One Billion');
assert.equal(await nw('1,23,45,678'), 'One Crore Twenty-Three Lakh Forty-Five Thousand Six Hundred Seventy-Eight');
assert.equal(await nw('1234.50'), 'One Thousand Two Hundred Thirty-Four Point Five Zero');
assert.equal(await nw('-7'), 'Minus Seven');
assert.match(await nw(''), /Enter a number/);
assert.rejects(() => nw('12a'), /not a number/);
assert.rejects(() => nw('9'.repeat(16)), /Too large/);

// IPv6 expand/compress — the compression IS the feature, so each case is an
// address whose RFC 5952 answer differs from the naive one: the LONGEST run of
// zero groups wins, the LEFTMOST wins a tie, and a run of one is never compressed.
const v6 = async (text) => JSON.parse(await runTool('IPv6 expand/compress', { text }));
assert.equal((await v6('2001:db8::1')).expanded, '2001:0db8:0000:0000:0000:0000:0000:0001');
assert.equal((await v6('2001:db8::1')).compressed, '2001:db8::1');
assert.equal((await v6('::')).compressed, '::');
assert.equal((await v6('::1')).compressed, '::1');
assert.equal((await v6('fe80:0:0:0:1:0:0:1')).compressed, 'fe80::1:0:0:1');
assert.equal((await v6('2001:db8:0:0:1:0:0:1')).compressed, '2001:db8::1:0:0:1');
assert.equal((await v6('1:2:3:4:5:6:7:8')).compressed, '1:2:3:4:5:6:7:8');
assert.equal((await v6('0:0:0:1:0:0:0:1')).compressed, '::1:0:0:0:1');
assert.equal((await v6('2001:DB8::/32')).compressed, '2001:db8::');
assert.equal((await v6('2001:db8::/32')).prefix, 32);
assert.equal((await v6('[2001:db8::1]')).compressed, '2001:db8::1');
await assert.rejects(() => v6('2001:db8:::1'), /lone ":"/);
await assert.rejects(() => v6('1:2:3'), /8 groups/);
await assert.rejects(() => v6('2001:db8::/129'), /0–128/);

// Unit price comparison — four numbers, and the answer has to be a per-unit price,
// not a total. The pairs are chosen so a plausible wrong implementation (compare the
// totals, or the raw sizes) picks the other product: 120 for 800 g beats 95 for 750 g
// on price but loses per gram, and 3.50 for 500 g beats 6.00 for 1 kg only if the
// sizes are read as written.
const up = (a, b, c, d, unit) => runTool('Unit price comparison', { text: String(a), b: String(b), c: String(c), d: String(d), unit });
const upOut = await up(120, 800, 95, 750, 'g');
assert.match(upOut, /A: 120 ÷ 800 g = 0\.15 per g/);
assert.match(upOut, /B: 95 ÷ 750 g = 0\.1267 per g/);
assert.match(upOut, /Cheaper: B — 15\.6% less per g/);
assert.match(upOut, /Both sizes are read in g/);
// the unit is a label, not a conversion: 1 kg at 120 is 120 per kg, not 0.12
assert.match(await up(120, 1, 95, 0.75, 'kg'), /A: 120 ÷ 1 kg = 120 per kg/);
// a tie is a tie, not a 0% "cheaper"
assert.match(await up(30, 500, 60, 1000, 'g'), /Same price per g — neither is cheaper/);
// free is a price; zero size is not a size
assert.match(await up(0, 500, 10, 500, 'g'), /Cheaper: A — 100% less per g/);
await assert.rejects(() => up(120, 0, 95, 750, 'g'), /Size A must be more than zero/);
await assert.rejects(() => up(120, 800, 95, -1, 'g'), /Size B must be more than zero/);
await assert.rejects(() => up(-120, 800, 95, 750, 'g'), /Price A cannot be negative/);
// a blank field names itself, because "enter a valid number" says nothing here
await assert.rejects(() => up(120, 800, 95, '', 'g'), /Size B is empty/);
await assert.rejects(() => up(120, 'eight hundred', 95, 750, 'g'), /Size A \(“eight hundred”\) is not a number/);

console.log(`OK — ${catalog.length} tools, ${cats.size} categories, ${withInputs.length} with custom inputs`);

// The published counts are asserted, not just printed: ALL_TOOLS.md is hand-written
// and the module's own count is the truth, so a tool added (or an `inputs` array
// dropped) without updating the doc now fails here instead of drifting quietly.
const allTools = fs.readFileSync(new URL('./ALL_TOOLS.md', import.meta.url), 'utf8');
const published = (re, what) => {
  const m = allTools.match(re);
  assert.ok(m, `ALL_TOOLS.md no longer publishes ${what}`);
  return Number(m[1]);
};
assert.equal(published(/^\*\*Tools:\*\* (\d+)/m, 'a tool count'), catalog.length, 'ALL_TOOLS.md tool count');
assert.equal(published(/^\*\*With dedicated inputs:\*\* (\d+)/m, 'an input count'), withInputs.length, 'ALL_TOOLS.md "with dedicated inputs" count');
// manifest.json, not package.json: a built package ships the manifest and not the
// package file, and this same test runs inside dist/<target> in CI.
assert.equal(allTools.match(/^\*\*Version:\*\* (\S+)/m)?.[1], JSON.parse(fs.readFileSync(new URL('./manifest.json', import.meta.url), 'utf8')).version, 'ALL_TOOLS.md version');
assert.equal(published(/\| 2 \| Calculators & Converters \| (\d+) \|/, 'a category count'), catalog.filter((t) => t.category === 'Calculators & Converters').length, 'Calculators & Converters row');
assert.equal(published(/^### Calculators & Converters \((\d+)\)/m, 'a category heading'), catalog.filter((t) => t.category === 'Calculators & Converters').length, 'Calculators & Converters heading');
const twoPlus = tools.filter((t) => Array.isArray(t.inputs) && t.inputs.length >= 2);
assert.equal(twoPlus.length, 108, `expected 108 tools with two or more fields, got ${twoPlus.length}`);


// Semver — the spec's own precedence list (semver.org §11) is the known answer,
// and each check is chosen so a plausible wrong implementation fails it.
const sv = (text, ctx) => runTool('Semver compare & bump', { text, ...ctx });
const specOrder = ['1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-alpha.beta', '1.0.0-beta', '1.0.0-beta.2', '1.0.0-beta.11', '1.0.0-rc.1', '1.0.0'];
const shuffled = [specOrder[7], specOrder[4], specOrder[0], specOrder[6], specOrder[2], specOrder[5], specOrder[1], specOrder[3]];
const sorted = await sv(shuffled.join('\n'));
const got = sorted.split('\n').slice(1, 9).map((l) => l.replace(/^\d+\. /, ''));
assert.deepEqual(got, specOrder, 'precedence must follow semver.org §11 exactly');
// beta.11 vs beta.2 separates numeric comparison from lexical ("11" < "2" as text).
assert.ok(sorted.indexOf('1.0.0-beta.2') < sorted.indexOf('1.0.0-beta.11'), 'numeric identifiers must compare numerically');
assert.match(sorted, /Highest: 1\.0\.0$/m);
// A release outranks any prerelease of the same version.
assert.ok(sorted.indexOf('1.0.0-rc.1') < sorted.indexOf('\n8. 1.0.0') || sorted.includes('8. 1.0.0'));
// Build metadata is ignored for precedence but not silently dropped from the output.
const tie = await sv('1.0.0+build.9\n1.0.0+other');
assert.match(tie, /Equal precedence \(build metadata is ignored\)/);
// Parsing reports the parts it actually found.
const one = await sv('2.7.1-rc.2+sha.abc');
assert.match(one, /major 2/); assert.match(one, /minor 7/); assert.match(one, /patch 1/);
assert.match(one, /prerelease rc\.2/); assert.match(one, /build sha\.abc/);
// Rejections: a leading zero in a numeric prerelease id is invalid per the spec.
assert.rejects(() => sv('1.0.0-01'), /leading zeroes/);
assert.rejects(() => sv('1.0'), /Not a semantic version/);
assert.rejects(() => sv(''), /Enter a semantic version/);
// Bump — including the case where a patch bump on a prerelease only drops the prerelease.
assert.equal(await sv('1.2.3', { mode: 'Bump', b: 'patch' }), '1.2.3 → 1.2.4  (patch)');
assert.equal(await sv('1.2.3', { mode: 'Bump', b: 'minor' }), '1.2.3 → 1.3.0  (minor)');
assert.equal(await sv('1.2.3', { mode: 'Bump', b: 'major' }), '1.2.3 → 2.0.0  (major)');
assert.equal(await sv('1.2.3-rc.1', { mode: 'Bump', b: 'patch' }), '1.2.3-rc.1 → 1.2.3  (patch)');
assert.equal(await sv('1.2.3-rc.1+sha', { mode: 'Bump', b: 'minor' }), '1.2.3-rc.1+sha → 1.3.0  (minor)');
// Ranges — caret, tilde, AND, OR, wildcard, and the npm prerelease rule.
const inR = async (v, c) => (await sv(v, { mode: 'Range check', c })).includes('satisfies') && !(await sv(v, { mode: 'Range check', c })).includes('does NOT');
assert.equal(await inR('1.2.9', '^1.2.3'), true);
assert.equal(await inR('1.9.0', '^1.2.3'), true);
assert.equal(await inR('2.0.0', '^1.2.3'), false);
assert.equal(await inR('0.2.9', '^0.2.3'), true, 'caret on 0.x is bounded by the minor');
assert.equal(await inR('0.3.0', '^0.2.3'), false);
assert.equal(await inR('0.0.4', '^0.0.3'), false, 'caret on 0.0.x is bounded by the patch');
assert.equal(await inR('1.2.9', '~1.2.3'), true);
assert.equal(await inR('1.3.0', '~1.2.3'), false, 'tilde is bounded by the minor');
assert.equal(await inR('1.5.0', '>=1.2.0 <2.0.0'), true);
assert.equal(await inR('2.0.0', '>=1.2.0 <2.0.0'), false);
assert.equal(await inR('2.0.0', '1.2.3 || 2.0.0'), true);
assert.equal(await inR('2.0.1', '1.2.3 || 2.0.0'), false);
assert.equal(await inR('1.9.9', '1.x'), true);
assert.equal(await inR('2.0.0', '1.x'), false);
assert.equal(await inR('1.4.0', '1.2.3 - 1.5.0'), true);
assert.equal(await inR('1.6.0', '1.2.3 - 1.5.0'), false);
assert.equal(await inR('1.3.0-rc.1', '^1.2.3'), false, 'npm: a prerelease needs a prerelease in the same set');
assert.equal(await inR('1.2.3-rc.2', '>=1.2.3-rc.1 <2.0.0'), true);
assert.rejects(() => sv('1.0.0', { mode: 'Range check', c: '' }), /Enter a range/);
assert.match(await sv('1.2.3', { mode: 'Range check', c: '^2.0.0' }), /1\.2\.3 does NOT satisfy \^2\.0\.0/);

// Hostname validator — each refusal names its own rule, and the punycode form
// is the one that actually goes on the wire, so a Unicode host is checked as
// its A-label rather than as the characters a person typed.
const hn = async (text) => JSON.parse(await runTool('Hostname validator', { text }));
assert.equal((await hn('example.com')).ascii, 'example.com');
assert.equal((await hn('münchen.de')).ascii, 'xn--mnchen-3ya.de');
assert.equal((await hn('münchen.de')).tld, 'de');
assert.equal((await hn('EXAMPLE.COM')).ascii, 'example.com');
assert.equal((await hn('example.com.')).fqdn, true, 'a trailing dot marks a fully-qualified name');
assert.equal((await hn('localhost')).labels, 1);
assert.equal((await hn('localhost')).fqdn, false);
assert.equal((await hn('192.168.1.1')).kind, 'ipv4');
assert.equal((await hn('100')).ascii, '0.0.0.100', 'URL parsing reads a bare number as an IPv4 shorthand — say so rather than calling it a hostname');
await assert.rejects(() => hn('bad_host.com'), /"_" is not allowed/);
await assert.rejects(() => hn('a..b'), /empty label/);
await assert.rejects(() => hn('-lead.com'), /starts or ends with a hyphen/);
await assert.rejects(() => hn('x.com:8080'), /port/);
await assert.rejects(() => hn('256.1.1.1'), /above 255/);
await assert.rejects(() => hn('1.2.3.999'), /above 255/);
await assert.rejects(() => hn('a'.repeat(64) + '.com'), /at most 63/);
await assert.rejects(() => hn('site.123'), /numeric label/);
await assert.rejects(() => hn('   '), /Enter a hostname/);

// Reverse DNS (PTR) name — the label order IS the tool, so every case below is
// one whose answer a plausible wrong implementation gets wrong: an unreversed
// address, an unexpanded IPv6 run, a zone that keeps the host part, or a prefix
// that is not aligned to the label size.
const ptr = async (text) => JSON.parse(await runTool('Reverse DNS (PTR) name', { text }));
const p4 = (t) => ptr(t);
assert.equal((await p4('8.8.4.4')).name, '4.4.8.8.in-addr.arpa', 'octets reverse — 8.8.4.4 is not 8.8.4.4');
assert.equal((await p4('192.168.1.10')).name, '10.1.168.192.in-addr.arpa');
assert.equal((await p4('0.0.0.0')).name, '0.0.0.0.in-addr.arpa');
assert.equal((await p4('255.255.255.255')).name, '255.255.255.255.in-addr.arpa');
assert.equal((await p4('192.168.1.10')).kind, 'ipv4');
assert.equal((await p4('192.168.1.10')).prefix, 32, 'a bare address is the whole /32 name');
assert.equal((await p4('192.168.1.10')).zone, false);
// A prefix cuts the name at an octet boundary: the zone, not the host.
assert.equal((await p4('192.168.1.0/24')).name, '1.168.192.in-addr.arpa');
assert.equal((await p4('192.168.1.0/24')).labels, 3);
assert.equal((await p4('192.168.1.0/24')).zone, true);
assert.equal((await p4('10.0.0.0/8')).name, '10.in-addr.arpa');
assert.equal((await p4('8.8.8.8/32')).name, '8.8.8.8.in-addr.arpa', 'a /32 is a single name, not a zone');
assert.equal((await p4('8.8.8.8/32')).zone, false);
assert.equal((await p4('0.0.0.0/0')).name, 'in-addr.arpa', 'the /0 zone is the root of in-addr.arpa');
await assert.rejects(() => p4('192.168.1.0/20'), /nearest zones are \/16 and \/24/);
await assert.rejects(() => p4('192.168.1.0/33'), /0–32/);
await assert.rejects(() => p4('256.1.1.1'), /above 255/);
await assert.rejects(() => p4('192.168.001.10'), /ambiguous/);
// IPv6: the full 32 nibbles, reversed, whatever the input's shorthand was.
assert.equal((await p4('2001:db8::1')).name, '1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.b.d.0.1.0.0.2.ip6.arpa');
assert.equal((await p4('2001:0db8:0000:0000:0000:0000:0000:0001')).name, (await p4('2001:db8::1')).name, 'the shorthand and the expanded form are one name');
assert.equal((await p4('::1')).name, '1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.ip6.arpa');
assert.equal((await p4('fe80::1')).name, '1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.e.f.ip6.arpa');
assert.equal((await p4('2001:DB8::1')).name, (await p4('2001:db8::1')).name, 'hex is case-folded — DNS compares lower case');
assert.equal((await p4('[2001:db8::1]')).name, (await p4('2001:db8::1')).name);
assert.equal((await p4('2001:db8::1')).kind, 'ipv6');
assert.equal((await p4('2001:db8::1')).labels, 32);
assert.equal((await p4('2001:db8::1')).name.split('.').length, 34, '32 nibbles + ip6 + arpa');
// An IPv6 zone is nibble-aligned, and /32 is the delegation the registries use.
assert.equal((await p4('2001:db8::/32')).name, '8.b.d.0.1.0.0.2.ip6.arpa');
assert.equal((await p4('2001:db8::/32')).labels, 8);
assert.equal((await p4('2001:db8::/32')).zone, true);
assert.equal((await p4('2001:db8::/128')).name, (await p4('2001:db8::')).name, 'a /128 is a single name');
assert.equal((await p4('2001:db8::/128')).zone, false);
assert.equal((await p4('::/0')).name, 'ip6.arpa', 'the /0 zone is the root of ip6.arpa');
assert.equal((await p4('2001:db8::/36')).name, '0.8.b.d.0.1.0.0.2.ip6.arpa', '/36 is nibble-aligned: nine nibbles');
await assert.rejects(() => p4('2001:db8::/34'), /nibble-aligned.*\/32 and \/36/);
await assert.rejects(() => p4('2001:db8::/129'), /0–128/);
await assert.rejects(() => p4('1:2:3'), /8 groups/);
// A hostname is not an address, and the refusal says what to do instead.
await assert.rejects(() => p4('example.com'), /resolve it first/);
await assert.rejects(() => p4('   '), /Enter an IPv4 or IPv6 address/);
await assert.rejects(() => p4('192.168.1.10/24/8'), /Enter an address/);
// The catalog entry is real: the tool is registered, not merely listed.
assert.ok(getImplementation('Reverse DNS (PTR) name'), 'the PTR tool must have a handler');
assert.equal(globalThis.TTB_CATALOG.filter((t) => t.category === 'Network').length, 9);

// ---- the three tools the v0.11 audit deleted and v0.17 restores -------------
// Each check is chosen so the deleted implementation would fail it: the old
// beautifier was three regexes, so a brace inside a string is the test.
import { formatJS, formatCSS, formatHTML } from './tools/t-format.js';
import { blake2b512, verifyMinisign } from './tools/t-sign.js';
import { xlsxToCsv } from './tools/t-sheet.js';

const fmt = await runTool('JS/CSS/HTML beautify', { text: 'const s="}{";const r=/[}{]/g;for(let i=0;i<2;i++){f(i);}', lang: 'JavaScript' });
assert.match(fmt, /const s = "\}\{";/, 'a brace inside a string must survive formatting');
assert.match(fmt, /const r = \/\[\}\{\]\/g;/, 'a brace inside a regex must survive formatting');
assert.match(fmt, /for \(let i = 0; i < 2; i\+\+\) \{/, 'the for-header must stay on one line');
assert.equal(formatJS(fmt), fmt, 'formatting must be idempotent');
assert.match(await runTool('JS/CSS/HTML beautify', { text: '{"a":1}', lang: 'JSON' }), /"a": 1/);
await assert.rejects(() => runTool('JS/CSS/HTML beautify', { text: '{"a":}', lang: 'JSON' }), /Not valid JSON/);
// CSS: a `}` inside a string value is not a block close; an at-rule keeps its head
const css = formatCSS('.a{content:"}";color:red}@media (max-width:600px){.b{color:blue}}');
assert.match(css, /content: "\}";/);
assert.match(css, /@media \(max-width:600px\) \{/);
assert.equal(formatCSS(css), css, 'CSS formatting must be idempotent');
// HTML: script content is copied, not indented as markup
const html = formatHTML('<div><script>var x="<b>";if(a<b){c()}</script><p>hi</p></div>');
assert.match(html, /var x="<b>";if\(a<b\)\{c\(\)\}/, 'script content is copied through, not parsed as markup');
assert.ok(!html.includes('&lt;b&gt;'), 'a tag inside a script string is not escaped or reflowed');
assert.match(html, /<p>hi<\/p>/, 'a text-only element stays on one line');
assert.equal(formatHTML(html), html, 'HTML formatting must be idempotent');

// BLAKE2b-512 — known answers from RFC 7693 / hashlib, including the empty
// input and an exact 128-byte block (the two cases a hand-rolled version
// usually gets wrong).
const hx = (a) => [...a].map((x) => x.toString(16).padStart(2, '0')).join('');
assert.equal(hx(blake2b512(new Uint8Array(0))), '786a02f742015903c6c6fd852552d272912f4740e15847618a86e217f71f5419d25e1031afee585313896444934eb04b903a685b1448b755d56f701afe9be2ce');
assert.equal(hx(blake2b512(new TextEncoder().encode('abc'))), 'ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d17d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923');
assert.equal(hx(blake2b512(new Uint8Array(128).fill(65))), 'f5011c14425def0732ae5ad325ea7ceb558b908e390cb8157d15c365226d4e076789bd1e9534353bfc852bb90c0c1c85755a7cc43f9fafecd8fabade9bcc8d77');

// minisign — both fixtures were produced or confirmed by minisign 2.0.1 itself:
// msg.txt.minisig is signed by the real binary, msg2.txt.minisig was built with
// hashlib+cryptography and then accepted by `minisign -V`.
const fx = (n) => fs.readFileSync(new URL(`./test-fixtures/minisign/${n}`, import.meta.url), 'utf8');
const raw = await verifyMinisign({ message: fx('msg.txt'), signature: fx('msg.txt.minisig'), publicKey: fx('ed.pub') });
assert.match(raw, /Signature:\s+VALID/);
assert.match(raw, /Comment sig:\s+VALID/);
const pre = await verifyMinisign({ message: fx('msg2.txt'), signature: fx('msg2.txt.minisig'), publicKey: fx('pub2.pub') });
assert.match(pre, /Signature:\s+VALID/);
assert.match(pre, /ED — Ed25519 over the BLAKE2b-512/);
const tampered = await verifyMinisign({ message: fx('msg2.txt') + 'x', signature: fx('msg2.txt.minisig'), publicKey: fx('pub2.pub') });
assert.match(tampered, /Signature:\s+INVALID/, 'one extra byte must invalidate the signature');
assert.match(tampered, /Do not trust this file/);
await assert.rejects(() => verifyMinisign({ message: 'x', signature: fx('msg.txt.minisig'), publicKey: fx('pub2.pub') }), /made by key/);
// the tool path, not just the function
const signTool = await runTool('Minisign signature verify', { file: { buf: new TextEncoder().encode(fx('msg2.txt')) }, sig: fx('msg2.txt.minisig'), pub: fx('pub2.pub') });
assert.match(signTool, /Signature:\s+VALID/);

// xlsx — the fixture is a real workbook written by openpyxl: shared strings, a
// quoted comma, a quoted quote, a boolean, a formula with no cached value, a
// date, a skipped cell and a second sheet.
const xlsx = new Uint8Array(fs.readFileSync(new URL('./test-fixtures/sample.xlsx', import.meta.url)));
await assert.rejects(() => runTool('XLSX viewer', { file: { buf: xlsx } }), /2 sheets/, 'a two-sheet workbook must ask which sheet');
const csv = await runTool('XLSX viewer', { file: { buf: xlsx }, sheet: 'Data', header: false });
assert.match(csv, /^Name,Qty,Price,In stock,Note,far$/m);
assert.match(csv, /"Dal, toor",3,140,FALSE,"has ""quotes"""/, 'commas and quotes must be RFC 4180 quoted');
assert.match(csv, /Rice,12,55\.5,TRUE,5 kg bag,/, 'a boolean is TRUE/FALSE, not 1/0');
assert.match(csv, /Total,=SUM\(B2:B4\)/, 'a formula with no stored result shows the formula');
assert.match(csv, /,,,45000,,/, 'a date arrives as its serial number, not a guess');
// a workbook written by a different tool: shared strings, a formatted date
const shared = new Uint8Array(fs.readFileSync(new URL('./test-fixtures/shared.xlsx', import.meta.url)));
const sharedCsv = await xlsxToCsv(shared);
assert.equal(sharedCsv.csv, 'Item,Count,When\nPen,3,45322\nInk,7,45351', 'shared-string cells must resolve through xl/sharedStrings.xml');
const sheet2 = await xlsxToCsv(xlsx, '2');
assert.match(sheet2.csv, /with unicode — ₹ १२३/, 'UTF-8 survives');
await assert.rejects(() => xlsxToCsv(xlsx, 'Nope'), /No sheet called/);

console.log('restored: formatter (JS/CSS/HTML/JSON), minisign verify, XLSX viewer');
