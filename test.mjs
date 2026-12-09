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
// Finance is asserted for the same reason as Calculators & Converters: the row and
// the heading are two places one number is published, and a category that gains a
// tool has to move in both.
assert.equal(published(/\| 8 \| Finance \| (\d+) \|/, 'the Finance row'), catalog.filter((t) => t.category === 'Finance').length, 'Finance row');
assert.equal(published(/^### Finance \((\d+)\)/m, 'the Finance heading'), catalog.filter((t) => t.category === 'Finance').length, 'Finance heading');
const twoPlus = tools.filter((t) => Array.isArray(t.inputs) && t.inputs.length >= 2);
assert.equal(twoPlus.length, 109, `expected 109 tools with two or more fields, got ${twoPlus.length}`);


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

// Gratuity — the statutory rounding is half the answer, so each case is one where a
// naive implementation (round the years, or skip the rounding) gives a different
// number. 15/26 is the Act's rate, 15/30 the uncovered one; the two are 15.4% apart.
const gr = (salary, years, covered) => runTool('Gratuity', { text: String(salary), b: String(years), ...(covered ? { covered } : {}) });
assert.match(await gr(30000, 10), /Gratuity: ₹1,73,076\.92/, '15/26 × 30,000 × 10 years');
assert.match(await gr(30000, 10), /15\/26/);
assert.match(await gr(30000, 10), /within the ₹20,00,000 exemption/);
// More than six months in the final year is a full year: 9y7m pays the same as 10y.
const amount = (out) => (out.match(/Gratuity: (₹[\d,.]+)/) || [])[1];
assert.equal(amount(await gr(30000, 9.6)), amount(await gr(30000, 10)), '9 years 7 months must pay as 10');
assert.match(await gr(30000, 9.6), /more than six months rounds up/);
// Exactly six months does not round up — 9y6m is 9 years, and that is 10% less.
assert.match(await gr(30000, 9.5), /Service: 9 years 6 months → 9 years counted \(six months or less does not round up\)/);
assert.match(await gr(30000, 9.5), /Gratuity: ₹1,55,769\.23/);
// The rounding runs BEFORE the five-year test, so 4y7m is payable and 4y6m is not.
assert.match(await gr(30000, 4.6), /Gratuity: ₹86,538\.46/, '4 years 7 months counts as 5 and is payable');
assert.match(await gr(30000, 4.5), /Not payable: the Act pays gratuity only after five years/);
assert.doesNotMatch(await gr(30000, 4.5), /Gratuity: ₹/, 'an ineligible case must not print an amount');
// Uncovered employers pay half a month per year, and the tool says which rule it used.
assert.match(await gr(30000, 10, 'No / not sure'), /Gratuity: ₹1,50,000\.00/);
assert.match(await gr(30000, 10, 'No / not sure'), /15\/30/);
assert.match(await gr(30000, 10, 'No / not sure'), /15\.4% more/);
assert.match(await gr(30000, 10, 'Yes (10+ employees)'), /15\/26/, 'the default is the covered rule');
// The ₹20 lakh figure is the s.10(10) exemption, not a ceiling on the payout.
assert.match(await gr(200000, 20), /Gratuity: ₹23,07,692\.31/);
assert.match(await gr(200000, 20), /₹3,07,692\.31 of this is taxable/);
// Every refusal names the field it is about, and a salary of zero is refused
// because gratuity is a share of a salary that has to exist.
await assert.rejects(() => gr('', 10), /Monthly salary is empty/);
await assert.rejects(() => gr('12a', 10), /Monthly salary \(“12a”\) is not a number/);
await assert.rejects(() => gr(0, 10), /Monthly salary must be more than zero/);
await assert.rejects(() => gr(30000, ''), /Years of service is empty/);
await assert.rejects(() => gr(30000, -1), /Years of service cannot be negative/);
// A lakh-grouped salary is read, not refused — people paste "1,20,000".
assert.match(await gr('1,20,000', 10), /Gratuity: ₹6,92,307\.69/);
// House rent allowance — s.10(13A) exempts the LEAST of three amounts, and each case
// below is one a naive implementation gets wrong: the 10% taken off the rent is of
// SALARY, the 50% applies in four cities only, and a rent below 10% of salary exempts
// nothing rather than a negative.
const hra = (salary, b, c, city, months) => runTool('House rent allowance (HRA)', {
  text: String(salary), b: String(b), c: String(c),
  ...(city ? { d: city } : {}), ...(months === undefined ? {} : { e: String(months) }),
});
const METRO = 'Delhi / Mumbai / Kolkata / Chennai (50%)';
const ELSEWHERE = 'Anywhere else (40%)';
// Limb 2 binds: 20,000 rent − 10% of 50,000 = 15,000, against 25,000 HRA and 25,000.
assert.match(await hra(50000, 25000, 20000), /Exempt: ₹15,000\.00 per month — the least of the three, which is Limb 2, rent minus 10% of salary\./);
assert.match(await hra(50000, 25000, 20000), /Exempt for the year: ₹1,80,000\.00 \(12 months/);
// Limb 1 binds: the HRA received is the smallest of the three.
assert.match(await hra(40000, 12000, 30000, ELSEWHERE), /Exempt: ₹12,000\.00 per month/);
assert.match(await hra(40000, 12000, 30000, ELSEWHERE), /which is Limb 1, the HRA you received/);
// Limb 3 binds, and the city is the difference: 50% of 40,000 is 20,000, 40% is 16,000.
assert.match(await hra(40000, 30000, 30000, METRO), /Exempt: ₹20,000\.00 per month/);
assert.match(await hra(40000, 30000, 30000, ELSEWHERE), /Exempt: ₹16,000\.00 per month/);
assert.match(await hra(40000, 30000, 30000, ELSEWHERE), /which is Limb 3, 40% of salary/);
assert.match(await hra(40000, 30000, 30000), /Limb 3 — 50% of salary \(Delhi, Mumbai, Kolkata, Chennai\): ₹20,000\.00/, 'the four metros are the default and are named');
// The 10% is of salary, not of rent and not of HRA: same rent, a bigger salary, a
// smaller exemption — 30,000 − 5,000 = 25,000 becomes 30,000 − 8,000 = 22,000.
assert.match(await hra(50000, 30000, 30000, ELSEWHERE), /rent minus 10% of salary \(₹5,000\.00\): ₹25,000\.00/);
assert.match(await hra(80000, 30000, 30000, ELSEWHERE), /rent minus 10% of salary \(₹8,000\.00\): ₹22,000\.00/);
// A rent below 10% of salary exempts nothing — it must not go negative and then be
// reported as if it were the least of the three.
const low = await hra(50000, 20000, 3000);
assert.match(low, /rent minus 10% of salary \(₹5,000\.00\): ₹0\.00 — the rent is below 10% of salary, so this limb exempts nothing/);
assert.match(low, /Exempt: ₹0\.00 — the least of the three limbs is zero/);
// Part of a year is per-month × months, not an annual figure pro-rated.
assert.match(await hra(40000, 12000, 30000, ELSEWHERE, 7), /Exempt for the year: ₹84,000\.00 \(7 months/);
assert.match(await hra(40000, 12000, 30000, ELSEWHERE, 1), /Exempt for the year: ₹12,000\.00 \(1 month;/);
// No rent paid: nothing is exempt, and the tool says so rather than printing ₹0 quietly.
assert.match(await hra(50000, 20000, 0), /No rent is paid, so nothing is exempt under s\.10\(13A\)/);
assert.doesNotMatch(await hra(50000, 20000, 0), /Exempt for the year/);
// The landlord's PAN threshold is computed from the rent and the months, not assumed.
assert.match(await hra(40000, 12000, 12000, ELSEWHERE), /above ₹1,00,000, so the landlord's PAN is required/);
assert.match(await hra(40000, 12000, 8000, ELSEWHERE), /under ₹1,00,000, so no PAN is needed/);
// ...and it is the rent actually paid for the months given, not the monthly rent
// times twelve: ₹9,000 a month is ₹1,08,000 over a year and ₹81,000 over nine months.
assert.match(await hra(40000, 12000, 9000, ELSEWHERE), /above ₹1,00,000, so the landlord's PAN is required/);
assert.match(await hra(40000, 12000, 9000, ELSEWHERE, 9), /under ₹1,00,000, so no PAN is needed/);
assert.match(await hra(50000, 20000, 25000), /s\.115BAC is the default and allows no HRA exemption/);
// Refusals name the field, and a lakh-grouped salary is read rather than refused.
await assert.rejects(() => hra('', 20000, 25000), /Monthly salary \(Basic \+ DA\) is empty/);
await assert.rejects(() => hra('12a', 20000, 25000), /Monthly salary \(Basic \+ DA\) \(“12a”\) is not a number/);
await assert.rejects(() => hra(0, 20000, 25000), /Monthly salary must be more than zero/);
await assert.rejects(() => hra(50000, '', 25000), /HRA received per month is empty/);
await assert.rejects(() => hra(50000, -1, 25000), /HRA received cannot be negative/);
await assert.rejects(() => hra(50000, 20000, ''), /Rent paid per month is empty/);
await assert.rejects(() => hra(50000, 20000, -5), /Rent paid cannot be negative/);
await assert.rejects(() => hra(50000, 20000, 25000, METRO, 13), /Months in the year must be a whole number from 1 to 12/);
await assert.rejects(() => hra(50000, 20000, 25000, METRO, 2.5), /Months in the year must be a whole number from 1 to 12/);
assert.match(await hra('1,20,000', 20000, 25000), /Salary: ₹1,20,000\.00 per month/);
assert.ok(getImplementation('House rent allowance (HRA)'), 'the HRA tool must have a handler');
assert.ok(getImplementation('Gratuity'), 'the Gratuity tool must have a handler');

// Advance tax — the instalments are CUMULATIVE (15/45/75/100), not four equal
// quarters, and s.234C's 12% and 36% provisos spare June and September but not
// December. Each case below is one a naive implementation gets wrong.
const at = (tax, j, s, d, m, presumptive) => runTool('Advance tax', {
  text: String(tax),
  b: presumptive ? 'Presumptive s.44AD/44ADA — one, by 15 March' : 'Regular — four instalments',
  c: String(j), d: String(s), e: String(d), f: String(m),
});
// Nothing paid: 3% of 15,000 + 3% of 45,000 + 3% of 75,000 + 1% of 1,00,000 = 5,050.
const none = await at(100000, 0, 0, 0, 0);
assert.match(none, /Tax due for the year: ₹1,00,000\.00/);
assert.match(none, /15 June — due ₹15,000\.00 \(15%\), paid ₹0\.00, shortfall ₹15,000\.00 → interest ₹450\.00 \(1% × 3 months\)/);
assert.match(none, /15 September — due ₹45,000\.00 \(45%\).*interest ₹1,350\.00/);
assert.match(none, /15 December — due ₹75,000\.00 \(75%\).*interest ₹2,250\.00/);
assert.match(none, /15 March — due ₹1,00,000\.00 \(100%\).*interest ₹1,000\.00 \(1% × 1 month\)/);
assert.match(none, /Interest under s\.234C: ₹5,050\.00/);
assert.match(none, /not four equal quarters/);
assert.match(none, /under 90%, so s\.234B adds 1% a month from 1 April/);
// Cumulative, not quarterly: paying the whole 1,00,000 on 15 March still costs 4,050,
// because June, September and December each fell short of their own share.
assert.match(await at(100000, 0, 0, 0, 100000), /Interest under s\.234C: ₹4,050\.00/);
// The provisos: 12% by 15 June and 36% by 15 September spare those two dates even
// though the instalments are 15% and 45%.
const spared = await at(100000, 12000, 36000, 75000, 100000);
assert.match(spared, /Interest under s\.234C: ₹0\.00/);
assert.match(spared, /no interest: at least 12% of the tax was paid by this date \(the proviso to s\.234C\(1\)\)/);
assert.match(spared, /no interest: at least 36% of the tax was paid by this date/);
assert.match(spared, /90% or more, so no s\.234B interest runs from 1 April/);
// One rupee under each proviso: the shortfall is still measured from 15%/45%, and the
// December date has no proviso at all — 74,999 against 75,000 attracts 0.03.
const edge = await at(100000, 11999, 35999, 74999, 100000);
assert.match(edge, /15 June — due ₹15,000\.00 \(15%\), paid ₹11,999\.00, shortfall ₹3,001\.00 → interest ₹90\.03/);
assert.match(edge, /15 September — due ₹45,000\.00 \(45%\), paid ₹35,999\.00, shortfall ₹9,001\.00 → interest ₹270\.03/);
assert.match(edge, /15 December — due ₹75,000\.00 \(75%\), paid ₹74,999\.00, shortfall ₹1\.00 → interest ₹0\.03/);
assert.match(edge, /Interest under s\.234C: ₹360\.09/);
assert.match(edge, /do not reach December, whose 75% stands/);
// A presumptive assessee (s.44AD/44ADA) pays once, by 15 March: one instalment, one
// month of interest, and no June/September/December shortfalls invented.
const pres = await at(100000, 0, 0, 0, 0, true);
assert.match(pres, /s\.44AD\/44ADA pays 100% by 15 March in ONE instalment/);
assert.match(pres, /15 March — due ₹1,00,000\.00 \(100%\), paid ₹0\.00, shortfall ₹1,00,000\.00 → interest ₹1,000\.00 \(1% × 1 month\)/);
assert.match(pres, /Interest under s\.234C: ₹1,000\.00/);
assert.doesNotMatch(pres, /15 June — due/, 'a presumptive assessee has no June instalment');
assert.match(await at(100000, 0, 0, 0, 100000, true), /Interest under s\.234C: ₹0\.00/);
// Below ₹10,000, s.208 requires no advance tax — and the tool must not print a schedule
// for a liability that does not exist.
const small = await at(9000, 0, 0, 0, 0);
assert.match(small, /Below ₹10,000, s\.208 does not require advance tax at all/);
assert.doesNotMatch(small, /15 June — due/);
assert.doesNotMatch(small, /Interest under s\.234C/);
// The s.234B share is computed from what was paid, not asserted.
assert.match(await at(100000, 0, 0, 0, 50000), /Advance tax for the year: ₹50,000\.00 \(50% of the tax due\) — under 90%/);
// Refusals name the field, and the paid figures must be cumulative.
await assert.rejects(() => at('', 0, 0, 0, 0), /Tax due for the year is empty/);
await assert.rejects(() => at('12a', 0, 0, 0, 0), /Tax due for the year \(“12a”\) is not a number/);
await assert.rejects(() => at(-1, 0, 0, 0, 0), /Tax due for the year cannot be negative/);
await assert.rejects(() => at(100000, '', 0, 0, 0), /Advance tax paid by 15 June is empty/);
await assert.rejects(() => at(100000, -5, 0, 0, 0), /Advance tax paid by 15 June cannot be negative/);
await assert.rejects(() => at(100000, 20000, 10000, 0, 0), /is less than the figure paid by 15 June .*can only go up/);
// A lakh-grouped figure is read, not refused.
assert.match(await at('1,00,000', 0, 0, 0, 0), /Tax due for the year: ₹1,00,000\.00/);
// What the tool does not do is stated, not left to be discovered.
assert.match(none, /s\.207\(2\)/);
assert.match(none, /Rule 119A/);
assert.ok(getImplementation('Advance tax'), 'the Advance tax tool must have a handler');
assert.equal(globalThis.TTB_CATALOG.filter((t) => t.category === 'Finance').length, 23);
