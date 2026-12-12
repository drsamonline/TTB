# Changelog

## 0.17.0 — The formatter, signing and spreadsheets the audit gave up on

The v0.11 audit deleted 29 entries that "could never produce a result in a
browser", 22 of them for needing an unbundled third-party library: Prettier,
OpenPGP, the Excel viewer and every PDF tool. Three of those were the wrong call.
A browser has had the pieces to do all three for years, so they are back — and the
formatter that replaced Prettier was itself broken, which is now fixed.

### Added
- **Minisign signature verify** (Security, 570 tools). Ed25519 comes from
  WebCrypto; BLAKE2b-512, which WebCrypto does not have, is implemented in
  `tools/t-sign.js` and checked against RFC 7693 and hashlib on nine lengths
  including the empty input and an exact 128-byte block. Both minisign formats are
  read: `Ed` (raw Ed25519 over the file) and `ED` (Ed25519 over the BLAKE2b-512 of
  the file), plus the global signature over `signature ‖ trusted comment`, so a
  tampered trusted comment is reported as tampered instead of merely displayed.
  The two fixture pairs in `test-fixtures/minisign/` were produced or confirmed by
  minisign 2.0.1 itself. SLH-DSA keys (minisign 2's default) are refused **by
  name** — that algorithm is not in WebCrypto, and a false "invalid" would be worse
  than an honest refusal.
- **XLSX viewer** (Data, 570 tools). A real `.xlsx` reader: ZIP central directory,
  `DecompressionStream('deflate-raw')` for the deflated parts, then
  `xl/workbook.xml`, the relationship map, `xl/sharedStrings.xml` and the sheet
  XML, with cells placed by their `r` reference so a skipped cell does not shift
  the row. Values only: formulas are not recalculated (a cell with no stored result
  shows its formula), and dates arrive as serial numbers rather than being guessed
  at. `.xls` and `.xlsb` are refused by name.
- **JSON** is now a language in the formatter, and it is validated rather than
  reindented blindly (`Not valid JSON: …` names the parse error).

### Changed
- **The formatter is no longer three regexes.** `JS/CSS/HTML beautify` used to
  rewrite `const s = "}{";` into four lines that do not parse, because a regex
  cannot tell a brace in a string from a brace in code. It now tokenizes first
  (`tools/t-format.js`) — strings, template literals, regex literals and comments
  are copied through byte for byte, and only whitespace between tokens is
  rewritten. Verified by formatting all 28 JavaScript files in this repository and
  running `node --check` on each: 28/28 valid, 28/28 idempotent, and the multiset
  of string/template/regex/comment literals identical before and after in every
  file. CSS and HTML format to a fixed point too, with `<script>`/`<style>`/`<pre>`
  contents copied rather than indented as markup.

### Not restored, and why
- **PDF tools.** A PDF text layer needs a font/CMap engine — a megabyte of
  third-party code, not a weekend handler. `offline-pdf-toolkit` already does 27
  PDF operations in a browser; the README and `AUDIT.md` now point there instead of
  leaving the gap silent.
- **OpenPGP.** Ed25519 covers the signing half that matters for release files;
  the OpenPGP packet format (key material, subkeys, S2K) does not belong in a
  570-tool toolbox. Minisign does the same job with a 42-byte key.

### Fixed
- `AUDIT.md` said the 22 deleted tools "require an unbundled third-party library".
  For three of them that was a judgement, not a measurement. Corrected in place,
  with the count of what is actually still missing.

## 0.16.0 — Unit price comparison, and counts that are asserted

One new tool in Calculators & Converters (69 → 70), and the doc numbers are now
checked by the test instead of only printed by it.

### Added
- **Unit price comparison** (Calculators & Converters, 568 tools). Four numbers —
  price A, size A, price B, size B — and the answer is the price **per unit**, not
  the total: `120 for 800 g` is `0.15 per g`, `95 for 750 g` is `0.1267 per g`, so
  the cheaper-looking pack is not the cheaper one. The saving is reported against
  the dearer pack (`15.6% less per g`) and the tie case says *same price per unit*
  rather than `0% cheaper`.
- The unit is stated **once**, for both sizes, so the tool never guesses whether
  `500` means grams or millilitres; it echoes the unit it read in every line.
- Every refusal names the field it is about, because *enter a valid number* says
  nothing when a tool has four numbers: a blank field, a non-number, a size of zero
  or less (*a unit price divides by the size*), and a negative price are each
  refused by name. A price of `0` is allowed — free is a price.

### Changed
- **`test.mjs` now asserts the published counts.** `ALL_TOOLS.md` is hand-written
  and the module's own count is the truth, so the tool count, the
  *with dedicated inputs* count, the version, and the Calculators & Converters row
  and heading are each compared against `data/tools.js`, the registry and
  `package.json`. Adding a tool, or dropping an `inputs` array, without updating the
  doc now fails the suite instead of drifting quietly — seven mutations (each doc
  number wrong, the tie check, the zero-size guard, the cheaper-side pick and the
  blank-field guard removed) each turn it red.
- `567` → `568` in `README.md`, `BROWSER_SUPPORT.md`, `docs/index.html`,
  `manifest.json` and `PROJECT_METADATA.json`, from one release rather than drifting.

## 0.15.0 — Reverse DNS (PTR) name

One new tool in Network (8 → 9), and it is the question the other network tools
leave unanswered: *what name does this address have in the reverse tree?* A
subnet calculator tells you the range, `dig -x` needs this. It is pure
computation — no query, no network — and the label order is the whole answer.

### Added
- **Reverse DNS (PTR) name** (Network, 567 tools). `192.168.1.10` returns
  `10.1.168.192.in-addr.arpa`; `2001:db8::1` returns the full 32-nibble name
  `1.0.0.0….8.b.d.0.1.0.0.2.ip6.arpa`. The shorthand and the expanded IPv6 form
  are one answer, hex is case-folded (DNS compares lower case), and a bracketed
  `[2001:db8::1]` is accepted.
- A **prefix** returns the ZONE, not the host: `192.168.1.0/24` →
  `1.168.192.in-addr.arpa`, `2001:db8::/32` → `8.b.d.0.1.0.0.2.ip6.arpa` (the
  delegation the registries actually use). `/32` on IPv4 and `/128` on IPv6 are
  single names, not zones, and `/0` is the root of `in-addr.arpa` / `ip6.arpa`.
- Each refusal names the rule it broke, instead of one catch-all: a prefix that is
  not aligned to the label size (`/20` → *the nearest zones are /16 and /24*;
  `/34` → *the nearest zones are /32 and /36*), a prefix outside 0–32 / 0–128, an
  IPv4 octet above 255, an octet with a leading zero (some parsers read it as
  octal, so `192.168.001.10` is ambiguous rather than "just" wrong), and a
  hostname — which is refused with the honest instruction to resolve it first,
  because a name has no reverse zone of its own.

### Fixed
- `ALL_TOOLS.md` still announced version 0.13.0 and `README.md`, `manifest.json`,
  `docs/index.html` and `BROWSER_SUPPORT.md` still announced a 566-tool catalog.
  All now read 0.15.0 / 567 / Network 9, from one release rather than drifting
  one file at a time. `TOOL_AUDIT.md`, `AUDIT.md` and
  `CATEGORY_DISCOVERY_FINAL_AUDIT.json` are left as they were — they record what
  was audited in that release, not what ships today.

## 0.14.0 — Hostname validator

One new tool in the thinnest category (Network had 7). It answers the question a
form actually needs answered — *is this a hostname, and what will go on the wire* —
rather than the one a regex answers.

### Added
- **Hostname validator** (Network, 566 tools). Give it `münchen.de` and it returns
  the A-label (`xn--mnchen-3ya.de`) that DNS actually resolves, plus the label
  count, the TLD and whether the name was written fully-qualified. `EXAMPLE.COM`
  comes back lowercased, because that is the form that is compared.
- Each refusal names the rule it broke, instead of one catch-all "invalid":
  an underscore, an empty label (`a..b`), a label that starts or ends with a
  hyphen, a label over 63 characters, a name over 253, a `:port` typed into the
  host box, and an IPv4 octet above 255. `site.123` is refused for ending in a
  numeric label — that is an address, not a hostname.
- An IPv4 literal is recognised as an address (`kind: "ipv4"`) rather than
  reported as a four-label hostname, including the shorthand a browser accepts:
  `100` is `0.0.0.100`, and the tool says so instead of quietly calling it a host.

### Fixed
- The shipped `manifest.json` description still advertised a 563-tool catalog and
  `docs/index.html` a 564-tool one; both now match the catalog (566). `AUDIT.md`,
  `TOOL_AUDIT.md` and `CATEGORY_DISCOVERY_FINAL_AUDIT.json` are left as they were —
  they record what was audited in that release, not what ships today.

## 0.13.0 — IPv6 expand/compress

One new tool in the thinnest category (Network had 6). It computes both directions
from one box and follows RFC 5952 for the compressed form, because the compression
is the part that is easy to get subtly wrong.

### Added
- **IPv6 expand/compress** (Network, 565 tools). Give it `2001:db8::1` and it returns
  the fully expanded address (`2001:0db8:0000:0000:0000:0000:0000:0001`) and the
  correctly compressed one. Compression picks the **longest** run of zero groups,
  the **leftmost** run when two are equally long, never compresses a run of one, and
  drops leading zeros — so `fe80:0:0:0:1:0:0:1` becomes `fe80::1:0:0:1` and
  `2001:db8:0:0:1:0:0:1` becomes `2001:db8::1:0:0:1`. A `/prefix` is read and kept
  (0–128, out-of-range refused), and a bracketed `[addr]` is accepted.
- Invalid input is named, not coerced: `2001:db8:::1` is refused for the lone colon,
  `1:2:3` for not having 8 groups, and a non-hex group is quoted back.

### Changed
- `manifest.json` reports 0.13.0. It had still said 0.11.0 through the 0.12.0
  release, so the packaged extension and the package disagreed about their version.

## 0.12.0 — Semver compare & bump

One new tool, built the way the 0.11.0 audit demanded: it computes, and its output
is proven against known answers rather than claimed.

### Added
- **Semver compare & bump** (Developer, 564 tools). Parses
  `MAJOR.MINOR.PATCH[-prerelease][+build]` and does three jobs from one box:
  sort a list of versions by **precedence exactly as semver.org §11 defines it**
  (numeric identifiers compare numerically, so `beta.2 < beta.11`; numeric ranks
  below alphanumeric; a release outranks its own prereleases; build metadata never
  changes precedence), **bump** patch/minor/major (a patch bump on a prerelease
  only drops the prerelease, as npm does), and **check a range** — `^`, `~`,
  `>=`/`>`/`<=`/`<`, partials, `1.x`, hyphen ranges, space-separated AND and `||`
  OR — with npm's rule that a prerelease only matches a set naming a prerelease of
  the same version.
- Invalid input is rejected by name, not silently coerced: `1.0` is not a version,
  and `1.0.0-01` is refused because a numeric prerelease identifier may not carry
  leading zeroes.
- The suite now covers it with 40 assertions, including four mutations of the
  implementation (lexical id comparison, unbounded caret, dropped prerelease rule,
  prerelease-incrementing patch bump) that each fail the tests.

## 0.11.0 — Functional audit, catalog trim, UI rebuild

This release starts from evidence, not from a coverage claim. Every tool was
executed with realistic input and its **actual output** graded (`TOOL_AUDIT.md`,
`tool-audit.json`, `npm run audit`).

### Removed
- **29 catalog entries that could never work** were deleted instead of shipped as
  placeholders: 22 that need an unbundled third-party library (all PDF tools, OCR,
  Excel viewer, Prettier, OpenPGP, axe-core, screenshot→markdown) and 7 that no
  extension can implement (notification blocker, popup blocker, canvas-fingerprint
  blocker, WebRTC leak test, IP viewer, metadata stripper, frames→GIF).
- `tools/phase7.js` and the whole `lazy/` loader are gone — they only existed to
  report missing dependencies.

### Recovered
- **vCard QR code** now works, using the bundled QR encoder.
- **Password strength meter** is a real entropy calculation.

### Fixed
- **A handler that returned nothing was reported as “not implemented”.** Page and
  storage tools that legitimately produced no output fell through to the catalog
  fallback; they now return a clear result.
- **`Contrast checker` was silently shadowed** by a broken duplicate in `phase6.js`.
  The registry now refuses to let a later module replace a working implementation
  with one that declares fewer inputs.
- **Matrix** crashed on a dimension mismatch; it now validates shape and explains
  what is wrong.
- **Colour contrast** ignored its second-colour field; **Profit margin** and
  **Markup** produced `NaN%` instead of asking for the missing value;
  **Factorial** returned `null` for non-integers.
- **Command palette** returned an empty string when nothing matched.

### UI
- Rebuilt the popup: brand header with live tool count, icon category rail,
  searchable list with keyboard navigation (↑ ↓ Enter), favourites (★) and recents,
  a proper empty state, labelled per-tool fields, a primary Run button, and a
  result pane that reports size and renders text, HTML or image output.
- New dark theme with consistent tokens and visible focus rings.


## 0.10.1 — 2026-10-25

- **Licence: PolyForm Noncommercial 1.0.0.** Every repository now carries the canonical text
  from polyformproject.org with the Required Notice line, and the four places a repo states
  its licence agree: LICENSE, the SPDX headers, the README and package.json.
- **The public demo is the app.** A build now fails if `docs/play/index.html` is not the app,
  because a demo running older code is two code paths for one program.


## Unreleased

### Added
- **NATO phonetic alphabet** tool (Text & Writing) — spells text as the NATO/ICAO phonetic alphabet (A→Alfa … Z→Zulu), digits passed through. Catalog 590 → 591.
- **Number to words** tool (Calculators & Converters) — 12345678 is
  "One Crore Twenty-Three Lakh Forty-Five Thousand Six Hundred Seventy-Eight" in the
  Indian system and "Twelve Million Three Hundred Forty-Five Thousand Six Hundred
  Seventy-Eight" in the international one, from one routine with two scale tables;
  the grouping is the feature, and no tool in the catalog did either. Accepts Indian
  digit grouping (`1,23,45,678`), negatives, and decimals read digit by digit so
  `1234.50` keeps its trailing zero. Crore repeats above 99 (`1e9` is "One Hundred
  Crore"); no arab/kharab names are invented. 15-digit limit, refused plainly above
  it. Catalog 591 → 592.

## 0.10.0 — Cross-browser builds (Chrome, Edge, Firefox, Safari)

### Added
- **One source tree, four browser builds.** `npm run build` assembles `dist/chrome`, `dist/edge`, `dist/firefox` and `dist/safari` from per-browser manifest fragments in `browsers/`.
- **`tools/compat.js`** — a single compatibility layer that points `chrome` at Firefox's promise-based `browser` namespace and records which APIs actually exist, so handlers report an honest message instead of throwing.
- **Capability guards** across the system, security, media and text tools. On Safari, history/bookmark/download/management/cache/font tools now say the API is not available; on Firefox, QR scanning and the screen colour picker do the same.
- **`BROWSER_SUPPORT.md`** — the full feature-parity matrix and the exact gaps per browser, generated by the build.
- **Downloads fallback** — file and image tools use an `<a download>` click when the downloads API is absent, so they still work on Safari.
- **CI now builds and smoke-tests every target** and uploads `ttb-chrome.zip`, `ttb-edge.zip`, `ttb-firefox.zip` and `ttb-safari.zip` as artifacts.

### Changed
- Firefox build: MV3 event page (`background.scripts`) instead of a service worker, and `sidebar_action` instead of `side_panel` — Firefox has neither a service worker nor a side panel.
- Safari build: no side panel and no privileged browser APIs in the manifest.
- `background.js` inlines the namespace alias so it can run as a classic background script on Firefox.
- Neutral wording in the manifest and tool messages (no longer "for Chrome").

## 0.9.1 — Documentation and presentation
- Added README badges (build status, license, version, Manifest V3, Chrome version, tool/category counts, no-network).
- Added real screenshots of the UI under `docs/screenshots/`, captured from the extension in headless Chrome, and a `npm run shots` script that regenerates them.
- **Fixed:** HTML-preview results rendered on a white iframe while many tools style their text for a dark background, making them hard to read. The preview now inherits the extension's dark theme.

## 0.9.0 — Full implementation, hardening and documentation pass

### Implemented
- **Every catalog entry now resolves to a handler** (590/590, up from ~190). New modules cover text, calculators, developer, data, design, media, system, security, productivity, finance, education, communication, SEO, network, accessibility and fun tools.
- **Per-tool input schema.** `ui/app.js` now renders the fields each tool needs — extra values (`a`/`b`/`c`/`d`), select switches (encode/decode, units, methods), file pickers, and a destructive-action confirmation tick. Encode/decode and multi-field tools that previously could not receive their arguments now work.
- **Rich output.** Tools may declare `output: 'html'` (rendered in a sandboxed preview) or `output: 'image'` (rendered inline with a download link).
- **Self-contained QR encoder** (`tools/qr.js`) — byte mode, ECC L/M/Q/H, versions 1–40, verified against a reference implementation.
- **Real cryptography** — TOTP (RFC 6238), HOTP (RFC 4226), AES-GCM with PBKDF2 key derivation, encrypted secure notes, working hash verifier.

### Fixed
- **Password generator** used `% 72` on a 65-character alphabet, injecting the literal text `undefined`; it now uses `crypto.getRandomValues` with rejection sampling. PIN generation no longer uses `Math.random`.
- **IBAN validator** and **.gitignore generator** had name literals that never matched the catalog and silently did nothing.
- **`minimum_chrome_version`** raised to 127 to match `chrome.action.openPopup()`; the `tabs` permission added so tab tools actually read URLs.
- **`font size controller`** sent a message no listener received; it now injects a style directly.
- **Duplicate-tab closer** could not see tab URLs and always found nothing.
- Removed a dead service-worker message listener and an unreachable `runText` branch.
- **Destructive tools** (history/cookie/cache cleaners, duplicate-tab closer, auto-close tabs) are now dry-run until confirmed.

### Changed
- **Reversible page editing** — reading mode snapshots the page first and a new **Restore page** tool (plus **Reset page styles**) undoes visual changes.
- `package.json` added (`type: module`) so every `.js` file is unambiguous ESM.
- CI now runs the smoke test, not just syntax checks.
- Documentation rewritten: `README.md`, `ALL_TOOLS.md` (regenerated), `AUDIT.md`, `PROJECT_METADATA.json`, `CATEGORY_DISCOVERY_FINAL_AUDIT.json`.

## 0.8.0 — Final cleanup/rebuild
- Reworked popup/sidebar startup to use external classic scripts.
- Separated catalog rendering from tool execution.
- Removed duplicate JSON catalog and dependency sources; removed obsolete UI modules.
- Removed the unused `sessions` permission.
- Preserved the 590-entry catalog and the distinction between implemented and catalog-only tools.
- Kept lazy third-party dependencies local-only; no remote download fallback.
