// TTB — code formatter: JavaScript, CSS, HTML, JSON.
//
// The formatter TTB shipped until v0.16 was three regexes (see CHANGELOG 0.17.0).
// A regex cannot tell a brace inside a string from a brace in code, so
//   const s = "}{";
// came back as
//   const s = "
//   }
//   {
//   ";
// — valid-looking output that no longer parses. This module tokenizes first and
// only ever rewrites whitespace *between* tokens, so a string, a comment, a
// template literal and a regex literal are copied through byte for byte.
//
// What it does not do, stated plainly because the README used to imply otherwise:
// it does not wrap long lines, it does not reorder or remove anything, and it does
// not infer types or trailing commas. It is an indenter and a spacer, not Prettier.

const KEYWORDS_BEFORE_REGEX = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void',
  'throw', 'case', 'do', 'else', 'yield', 'await',
]);
const CONTROL_KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'with']);
const WORD_KEYWORDS = new Set([...KEYWORDS_BEFORE_REGEX, ...CONTROL_KEYWORDS, 'function', 'class', 'try', 'finally', 'var', 'let', 'const', 'import', 'export', 'from', 'async', 'default', 'extends', 'static', 'get', 'set']);

const PUNCT = new Set(['(', ')', '[', ']', '{', '}', ';', ',', ':', '.', '?']);
const OPS = [
  '>>>=', '...', '===', '!==', '**=', '<<=', '>>=', '>>>', '&&=', '||=', '??=',
  '=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '++', '--', '+=', '-=',
  '*=', '/=', '%=', '&=', '|=', '^=', '**', '<<', '>>',
  '+', '-', '*', '/', '%', '=', '<', '>', '!', '~', '&', '|', '^', '?',
];

// ---------------------------------------------------------------- JS tokens

export function tokenizeJS(src) {
  const out = [];
  const n = src.length;
  let i = 0;
  let prev = null; // last significant token, for the regex-vs-division decision
  let nl = 0;
  const push = (t, v) => {
    const tok = { t, v, nl };
    nl = 0;
    out.push(tok);
    if (t !== 'cmt') prev = tok;
    return tok;
  };

  while (i < n) {
    const c = src[i];
    if (c === '\n') { nl++; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === '\v') { i++; continue; }
    if (c === '/' && src[i + 1] === '/') {
      let j = src.indexOf('\n', i);
      if (j < 0) j = n;
      push('cmt', src.slice(i, j).replace(/\s+$/, ''));
      i = j;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      let j = src.indexOf('*/', i + 2);
      j = j < 0 ? n : j + 2;
      push('cmt', src.slice(i, j));
      i = j;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n) {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === c) { j++; break; }
        if (src[j] === '\n') break; // unterminated: stop at the line, do not eat the file
        j++;
      }
      push('str', src.slice(i, j));
      i = j;
      continue;
    }
    if (c === '`') {
      let j = i + 1;
      let depth = 0;
      while (j < n) {
        const d = src[j];
        if (d === '\\') { j += 2; continue; }
        if (depth === 0 && d === '`') { j++; break; }
        if (d === '$' && src[j + 1] === '{') { depth++; j += 2; continue; }
        if (depth > 0 && d === '}') { depth--; j++; continue; }
        if (depth > 0 && (d === '"' || d === "'" || d === '`')) {
          // a nested string inside ${}: skip it whole so its braces do not count
          const q = d;
          j++;
          while (j < n) {
            if (src[j] === '\\') { j += 2; continue; }
            if (src[j] === q) { j++; break; }
            j++;
          }
          continue;
        }
        j++;
      }
      push('tmpl', src.slice(i, j));
      i = j;
      continue;
    }
    if (c === '/') {
      const allowRegex = !prev
        || prev.t === 'op'
        || (prev.t === 'punc' && !')]}'.includes(prev.v))
        || (prev.t === 'word' && KEYWORDS_BEFORE_REGEX.has(prev.v));
      if (allowRegex) {
        let j = i + 1;
        let inClass = false;
        let closed = false;
        while (j < n) {
          const d = src[j];
          if (d === '\\') { j += 2; continue; }
          if (d === '\n') break;
          if (d === '[') inClass = true;
          else if (d === ']') inClass = false;
          else if (d === '/' && !inClass) { j++; closed = true; break; }
          j++;
        }
        if (closed) {
          while (j < n && /[a-z]/i.test(src[j])) j++; // flags
          push('regex', src.slice(i, j));
          i = j;
          continue;
        }
      }
    }
    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < n && /[0-9a-fA-FxXoObBn_.]/.test(src[j])) {
        if ((src[j] === 'e' || src[j] === 'E') && (src[j + 1] === '+' || src[j + 1] === '-')) j++;
        j++;
      }
      push('num', src.slice(i, j));
      i = j;
      continue;
    }
    if (/[A-Za-z_$\u00c0-\uffff]/.test(c)) {
      let j = i;
      while (j < n && /[\w$\u00c0-\uffff]/.test(src[j])) j++;
      push('word', src.slice(i, j));
      i = j;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (op) { push('op', op); i += op.length; continue; }
    if (PUNCT.has(c)) { push('punc', c); i++; continue; }
    push('punc', c); // anything else, copied through
    i++;
  }
  return out;
}

// ------------------------------------------------------------- JS emission

export function formatJS(src, unit = '  ') {
  const toks = tokenizeJS(src);
  const lines = [];
  let cur = '';
  let depth = 0;
  let paren = 0;
  const braceKinds = []; // 'block' | 'object'
  const at = (tok, i) => (i + 1 < toks.length ? toks[i + 1] : null);
  const ind = () => unit.repeat(Math.max(0, depth));
  const flush = () => { lines.push(cur.replace(/\s+$/, '')); cur = ''; };
  const write = (s) => { if (!cur) cur = ind(); cur += s; };
  const blank = () => { if (lines.length && lines[lines.length - 1] !== '') lines.push(''); };

  const endStatement = () => { flush(); };

  const spaceBefore = (prev, tok) => {
    if (!prev) return false;
    if (!cur) return false; // nothing on this line yet
    if (cur.endsWith(' ')) return false; // the previous token already spaced
    const p = prev.v;
    const t = tok.v;
    if (tok.t === 'cmt') return true;
    if (tok.t === 'punc') {
      if (t === '(') return prev.t === 'word' && CONTROL_KEYWORDS.has(p);
      if (t === '[') return prev.t === 'word' && (p === 'return' || p === 'typeof');
      if (t === ')' || t === ']' || t === '}' || t === ',' || t === ';' || t === '.') return false;
      if (t === ':') return false;
      if (t === '?') return true;
      if (t === '{') return true;
      return false;
    }
    if (prev.t === 'punc') {
      if (p === '(' || p === '[' || p === '.' || p === '{') return false;
      if (p === '?') return true;
      if (p === ':') return true;
      if (p === ',') return true;
      if (p === ';') return true;
      if (p === ')') return tok.t === 'word' || tok.t === 'num' || tok.t === 'str' || tok.t === 'tmpl';
      if (p === ']') return tok.t === 'word' || tok.t === 'num' || tok.t === 'str' || tok.t === 'tmpl';
      if (p === '}') return tok.t === 'word' || tok.t === 'num' || tok.t === 'str' || tok.t === 'tmpl' || tok.t === 'regex';
      return true;
    }
    if (tok.t === 'op') {
      if (t === '!') return true;
      if (t === '++' || t === '--') return false;
      if (t === '.' || t === '?.') return false;
      return true;
    }
    if (prev.t === 'op') {
      if (p === '!' || p === '~') return false;
      if (p === '.' || p === '?.') return false;
      if (p === '++' || p === '--') return false;
      if (p === '...') return false;
      return true;
    }
    // word / num / str / tmpl / regex next to each other
    return true;
  };

  let prev = null;
  for (let i = 0; i < toks.length; i++) {
    const tok = toks[i];
    if (tok.t === 'cmt') {
      if (tok.nl >= 2 && !cur) blank();
      write(' ');
      write(tok.v);
      if (tok.v.startsWith('//') || tok.nl > 0 || !cur) flush();
      continue;
    }
    if (tok.nl >= 2 && !cur) blank();

    if (tok.v === '{') {
      const next = at(tok, i);
      const isBlock = !prev
        || (prev.t === 'punc' && (prev.v === ')' || prev.v === ';' || prev.v === '}' || prev.v === '{'))
        || (prev.t === 'op' && prev.v === '=>')
        || (prev.t === 'word' && (prev.v === 'else' || prev.v === 'do' || prev.v === 'try' || prev.v === 'finally'))
        || (prev.t === 'punc' && prev.v === ':');
      braceKinds.push(isBlock ? 'block' : 'object');
      if (next && next.v === '}' && next.t === 'punc') {
        // empty body: { } stays together
        if (cur && spaceBefore(prev, tok)) write(' ');
        write('{}');
        i++; // consume the '}'
        prev = next;
        if (paren === 0) endStatement();
        continue;
      }
      if (cur && spaceBefore(prev, tok)) write(' ');
      write('{');
      depth++;
      endStatement();
      prev = tok;
      continue;
    }
    if (tok.v === '}') {
      braceKinds.pop();
      depth = Math.max(0, depth - 1);
      if (cur) flush();
      write('}');
      const next = at(tok, i);
      if (next && (next.v === 'else' || next.v === 'catch' || next.v === 'finally' || next.v === 'while')) {
        write(' ');
      } else if (next && (next.v === ';' || next.v === ',' || next.v === ')' || next.v === ']' || next.v === '.')) {
        // continue on the same line
      } else {
        endStatement();
      }
      prev = tok;
      continue;
    }
    if (tok.v === ';') {
      write(';');
      if (paren > 0) write(' ');
      else endStatement();
      prev = tok;
      continue;
    }
    if (tok.v === '(' || tok.v === '[') {
      if (spaceBefore(prev, tok)) write(' ');
      write(tok.v);
      paren++;
      prev = tok;
      continue;
    }
    if (tok.v === ')' || tok.v === ']') {
      write(tok.v);
      paren = Math.max(0, paren - 1);
      prev = tok;
      continue;
    }
    if (tok.v === ',') {
      write(',');
      write(paren > 0 ? ' ' : ' ');
      prev = tok;
      continue;
    }
    if (tok.v === '.') {
      write('.');
      prev = tok;
      continue;
    }
    if (tok.v === '?' || tok.v === '?.') {
      if (spaceBefore(prev, tok)) write(' ');
      write(tok.v);
      if (tok.v === '?') write(' ');
      prev = tok;
      continue;
    }
    if (tok.v === ':') {
      write(': ');
      prev = tok;
      continue;
    }
    // words, literals, operators
    if (spaceBefore(prev, tok)) write(' ');
    write(tok.v);
    if (tok.t === 'op' && tok.v !== '!' && tok.v !== '~' && tok.v !== '++' && tok.v !== '--' && tok.v !== '...') write(' ');
    prev = tok;
  }
  if (cur) flush();
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n') + (lines.length ? '\n' : '');
}

// ------------------------------------------------------------ CSS tokens

function tokenizeCSS(src) {
  const out = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === '\f') { i++; continue; }
    if (c === '/' && src[i + 1] === '*') {
      let j = src.indexOf('*/', i + 2);
      j = j < 0 ? n : j + 2;
      out.push({ t: 'cmt', v: src.slice(i, j) });
      i = j;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n) {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === c) { j++; break; }
        j++;
      }
      out.push({ t: 'str', v: src.slice(i, j) });
      i = j;
      continue;
    }
    if (c === '{' || c === '}' || c === ';' || c === ':') {
      out.push({ t: 'p', v: c });
      i++;
      continue;
    }
    let j = i;
    let buf = '';
    while (j < n && !'{};:'.includes(src[j]) && !(src[j] === '/' && src[j + 1] === '*') && src[j] !== '"' && src[j] !== "'") {
      buf += src[j];
      j++;
    }
    if (buf.trim()) out.push({ t: 'w', v: buf.trim().replace(/\s+/g, ' ') });
    else if (j === i) { out.push({ t: 'w', v: src[i] }); j++; }
    i = j;
  }
  return out;
}

export function formatCSS(src, unit = '  ') {
  const toks = tokenizeCSS(src);
  const lines = [];
  const ind = () => unit.repeat(Math.max(0, stack.length - 1));
  const stack = ['rules']; // 'rules' = a list of selectors/at-rules, 'decls' = declarations
  const push = (s) => lines.push(s);
  const CONDITIONAL = /^@(media|supports|layer|container|document|scope|starting-style)\b/i;
  let head = '';
  let prop = '';
  let val = '';

  const emitDecl = () => {
    const p = prop.trim();
    const v = val.trim();
    if (p) push(ind() + (v ? p + ': ' + v : p) + ';');
    prop = '';
    val = '';
  };

  for (const tok of toks) {
    const ctx = stack[stack.length - 1];
    if (tok.t === 'cmt') {
      if (ctx === 'decls' && (prop || val)) emitDecl();
      push(ind() + tok.v);
      continue;
    }
    if (tok.v === '{') {
      const h = head.trim().replace(/\s+/g, ' ');
      push(ind() + (h ? h + ' ' : '') + '{');
      head = '';
      stack.push(h.startsWith('@') && CONDITIONAL.test(h) ? 'rules' : 'decls');
      continue;
    }
    if (tok.v === '}') {
      if (ctx === 'decls') emitDecl();
      if (stack.length > 1) stack.pop();
      push(ind() + '}');
      continue;
    }
    if (tok.v === ';') {
      if (ctx === 'decls') emitDecl();
      else if (head.trim()) { push(ind() + head.trim() + ';'); head = ''; }
      continue;
    }
    if (ctx === 'rules') {
      if (tok.v === ':') { head = head.replace(/\s+$/, '') + ':'; continue; }
      head += (head && !/[:\s]$/.test(head) && tok.t === 'w' ? ' ' : '') + tok.v;
      continue;
    }
    // declaration context
    if (tok.v === ':') { prop = prop.trim(); continue; }
    if (!prop) prop += tok.v;
    else val += (val && !val.endsWith(' ') && tok.t !== 'str' ? ' ' : '') + tok.v;
  }
  if (prop || val) emitDecl();
  return lines.join('\n') + (lines.length ? '\n' : '');
}

// ----------------------------------------------------------- HTML tokens

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr', '!doctype']);
const RAW_TAGS = new Set(['script', 'style', 'pre', 'textarea']);
const INLINE_TAGS = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'cite', 'code', 'data', 'dfn', 'em', 'i', 'kbd', 'mark', 'q', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'button', 'label', 'option']);

function tokenizeHTML(src) {
  const out = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    if (src.startsWith('<!--', i)) {
      const j = src.indexOf('-->', i + 4);
      const end = j < 0 ? n : j + 3;
      out.push({ t: 'cmt', v: src.slice(i, end) });
      i = end;
      continue;
    }
    if (src[i] === '<') {
      let j = i + 1;
      let quote = null;
      while (j < n) {
        const d = src[j];
        if (quote) { if (d === quote) quote = null; j++; continue; }
        if (d === '"' || d === "'") { quote = d; j++; continue; }
        if (d === '>') { j++; break; }
        j++;
      }
      const raw = src.slice(i, j);
      const m = raw.match(/^<\s*(\/?)\s*([a-zA-Z][\w:-]*|![^>]*)/);
      const name = m ? (m[2] || '').toLowerCase() : '';
      const closing = Boolean(m && m[1] === '/');
      const selfClose = /\/>$/.test(raw) || VOID_TAGS.has(name) || name.startsWith('!');
      out.push({ t: 'tag', v: raw, name, closing, selfClose });
      i = j;
      if (!closing && !selfClose && RAW_TAGS.has(name)) {
        const close = src.toLowerCase().indexOf('</' + name, i);
        const end = close < 0 ? n : close;
        if (end > i) out.push({ t: 'raw', v: src.slice(i, end) });
        i = end;
      }
      continue;
    }
    let j = src.indexOf('<', i);
    if (j < 0) j = n;
    out.push({ t: 'text', v: src.slice(i, j) });
    i = j;
  }
  return out;
}

export function formatHTML(src, unit = '  ') {
  const toks = tokenizeHTML(src);
  const lines = [];
  let depth = 0;
  const ind = () => unit.repeat(Math.max(0, depth));
  const push = (s) => lines.push(s);
  const norm = (tag) => tag.replace(/\s+/g, ' ').replace(/\s*=\s*/g, '=').replace(/\s+>/g, '>');

  for (let i = 0; i < toks.length; i++) {
    const tok = toks[i];
    if (tok.t === 'cmt') { push(ind() + tok.v); continue; }
    if (tok.t === 'raw') {
      const body = tok.v.replace(/^\n+|\n+$/g, '');
      if (!body.trim()) continue;
      const ls = body.split('\n').map((l) => l.replace(/[ \t]+$/, ''));
      while (ls.length && !ls[0].trim()) ls.shift();
      while (ls.length && !ls[ls.length - 1].trim()) ls.pop();
      const widths = ls.filter((l) => l.trim()).map((l) => (l.match(/^[ \t]*/) || [''])[0].length);
      const common = widths.length ? Math.min(...widths) : 0;
      push(ls.map((l) => (l.trim() ? ind() + l.slice(common) : '')).join('\n'));
      continue;
    }
    if (tok.t === 'text') {
      const text = tok.v.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      push(ind() + text);
      continue;
    }
    // tag
    if (tok.closing) {
      depth = Math.max(0, depth - 1);
      push(ind() + norm(tok.v));
      continue;
    }
    if (tok.selfClose) {
      push(ind() + norm(tok.v));
      continue;
    }
    // inline element whose only content is text stays on one line
    const next = toks[i + 1];
    const after = toks[i + 2];
    const inlineText = next && next.t === 'text' ? next.v.replace(/\s+/g, ' ').trim() : '';
    if (next && next.t === 'tag' && next.closing && next.name === tok.name) {
      push(ind() + norm(tok.v) + norm(next.v)); // no children at all
      i += 1;
      continue;
    }
    if (next && next.t === 'text' && !inlineText && after && after.t === 'tag' && after.closing && after.name === tok.name) {
      push(ind() + norm(tok.v) + norm(after.v)); // empty element: keep both tags on one line
      i += 2;
      continue;
    }
    if (inlineText && after && after.t === 'tag' && after.closing
        && after.name === tok.name && inlineText.length <= 80) {
      push(ind() + norm(tok.v) + inlineText + norm(after.v));
      i += 2;
      continue;
    }
    push(ind() + norm(tok.v));
    depth++;
  }
  return lines.join('\n') + (lines.length ? '\n' : '');
}

// ------------------------------------------------------------------ entry

export function formatCode(lang, src) {
  const text = String(src ?? '');
  if (!text.trim()) throw Error('Paste some code to format.');
  const l = String(lang || 'JavaScript').toLowerCase();
  if (l.startsWith('json')) {
    let parsed;
    try { parsed = JSON.parse(text); } catch (e) { throw Error(`Not valid JSON: ${e.message}`); }
    return JSON.stringify(parsed, null, 2) + '\n';
  }
  if (l.startsWith('css')) return formatCSS(text);
  if (l.startsWith('html') || l.startsWith('xml') || l.startsWith('svg')) return formatHTML(text);
  return formatJS(text);
}
