# Changelog

## 0.19.0 — Advance tax

One new tool in Finance (22 → 23). The four instalments are **cumulative shares of the
year** — 15% by 15 June, 45% by 15 September, 75% by 15 December, 100% by 15 March — so
the four-equal-quarters answer is wrong, and the tool prints the schedule and what
s.234C charges on the dates that were missed.

### Added
- **Advance tax** (Finance, 571 tools). The tax due for the year, the instalment type,
  and what was actually paid by each of the four dates.
- **The percentages are cumulative, not four quarters.** `₹1,00,000` paid in one go on
  15 March still costs `₹4,050`: 1% × 3 months on the 15%, 45% and 75% shortfalls, and
  1% × 1 month on the March one — where four equal quarters would have shown nothing.
- **The proviso is 12% and 36%, and it does not reach December.** Paying 12% of the tax
  by 15 June and 36% by 15 September spares those two dates even though the instalments
  are 15% and 45%; December's 75% stands, so `₹74,999` paid by 15 December against a
  `₹1,00,000` tax still attracts `₹0.03`. Both halves are tests.
- **A presumptive assessee pays once, by 15 March** (s.44AD/44ADA) — the tool switches
  the schedule to a single instalment and says the June, September and December dates
  do not apply, instead of charging four shortfalls that were never due.
- **Below `₹10,000` there is no advance tax at all** (s.208), and the tool says so rather
  than printing four instalments of a liability that does not exist.
- **The 90% test for s.234B is computed, not asserted**: the advance tax paid for the
  year is shown as a share of the tax due, with the s.234B consequence stated when it is
  under 90%.
- **The figures paid are cumulative and are checked to be non-decreasing**, because a
  later field smaller than an earlier one is a reading error, not a payment schedule.
- Refusals name the field; a lakh-grouped figure (`1,00,000`) is read, not refused; the
  output states what it does not do (Rule 119A's ₹100 rounding, the s.207(2) senior
  citizen exemption, tax paid up to 31 March).

### Changed
- `570` → `571` in `README.md`, `BROWSER_SUPPORT.md`, `docs/index.html`,
  `manifest.json` and `PROJECT_METADATA.json` from one release; `ALL_TOOLS.md` moves its
  tool count, its "with dedicated inputs" count and the Finance row and heading.

### Tests
- 33 assertions on the tool, each one a case where the naive answer differs: the
  cumulative percentages, the 12%/36% provisos, December having no proviso, the
  presumptive single instalment, the `₹10,000` threshold, the s.234B share, and every
  refusal. Suite: 571/571 handlers resolve.

## 0.18.0 — House rent allowance (HRA)

One new tool in Finance (21 → 22). Section 10(13A) exempts the **least of three
amounts**, and two of the three are the ones people get wrong, so the tool prints all
three limbs and names the one that binds instead of only the answer.

### Added
- **House rent allowance (HRA)** (Finance, 570 tools). Monthly salary (Basic + DA),
  HRA received, rent paid, the city and the months involved. `₹50,000` salary,
  `₹25,000` HRA, `₹20,000` rent exempts `₹15,000` a month — limb 2, not limb 1.
- **The 10% is taken off the salary, not the rent or the HRA.** Same rent and a bigger
  salary exempts less: `₹30,000 − 10% of ₹50,000 = ₹25,000` becomes `₹22,000` at
  `₹80,000`.
- **50% applies in Delhi, Mumbai, Kolkata and Chennai only; everywhere else it is
  40%** — Bengaluru and Pune included. `₹40,000` salary with `₹30,000` HRA and
  `₹30,000` rent exempts `₹20,000` in a metro and `₹16,000` outside one.
- **A rent below 10% of salary exempts nothing**, and says so: the second limb floors
  at zero rather than going negative and quietly winning the `least of`.
- **A part year is per-month × months**, not an annual figure pro-rated, and the
  landlord-PAN threshold is computed from the rent actually paid over those months
  (`₹9,000 × 9 = ₹81,000` needs no PAN; over twelve months it does).
- No rent paid returns "nothing is exempt under s.10(13A)" rather than `₹0.00`, and
  the old-regime-only caveat is printed because s.115BAC is the default regime.

### Tests
- 34 assertions on the tool, each one a case where a naive implementation differs,
  and five mutations of the tool's own source are red: the metro percentage, the 10%
  taken off the HRA instead of the salary, the missing zero floor, the annualisation
  of the months, and the PAN threshold ignoring the months. Suite: 570/570 handlers
  resolve.

## 0.17.0 — Gratuity

One new tool in Finance (20 → 21). Gratuity is a share of the salary you last drew,
and the Act's own rounding is half the answer, so the tool states the rule it applied
instead of assuming it.

### Added
- **Gratuity** (Finance, 569 tools). Last drawn salary — Basic + DA, not gross — and
  a length of service; the answer is the statutory amount. `₹30,000 × 10 years` is
  `₹1,73,076.92` at the Act's 15/26 of a month's salary per year.
- **The rounding runs before the five-year test**, because it changes eligibility as
  well as the amount: `9 years 7 months` pays as ten years, `9 years 6 months` pays as
  nine (exactly six months is not *more than* six), and `4 years 7 months` is payable
  where `4 years 6 months` is not. Each case is a test, because a naive
  `Math.round(years)` gets all three wrong.
- **The covered and uncovered rules are separate answers, not a guess.** Covered by
  the Payment of Gratuity Act → 15/26 per year; not covered → 15/30, which is 15.4%
  less, and the output says which one it used and what to ask HR if the answer is
  unsure.
- **₹20,00,000 is reported as the s.10(10) exemption, not a ceiling on the payout** —
  an employer may pay more, and the part above it is taxable, so the tool prints the
  taxable portion (`₹3,07,692.31` on a ₹23,07,692.31 gratuity) rather than clamping
  the number.
- Refusals name the field: an empty salary or service length, a non-number, a salary
  of zero (*gratuity is a share of a salary that has to exist*), and negative years.
  A lakh-grouped salary (`1,20,000`) is read, not refused.

### Changed
- **`test.mjs` now asserts the Finance row and heading**, the way it already did for
  Calculators & Converters: a category that gains a tool publishes the same number in
  two places, and either one drifting now fails the suite. `twoPlus` moved 106 → 107
  on its own, which is the assertion doing its job.
- `568` → `569` in `README.md`, `BROWSER_SUPPORT.md`, `docs/index.html`,
  `manifest.json` and `PROJECT_METADATA.json` from one release.
- Six mutations — no rounding, `>=` six months, 15/25 for 15/26, the cap ignored, a
  zero salary allowed, and the uncovered rule using 15/26 — each turn the suite red.

### Not claimed
- The Act's death-or-disablement exception (payable before five years), and the
  240-day rule for a "year" of continuous service in a seasonal establishment. The
  tool says the exception exists rather than computing it.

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
