import { css, detectLanguage, js, scss } from './languages.js';

// Stands in for a removed comment until the lines are cleaned up at the end.
const MARK = '\0';
const markFor = (comment) => (comment.includes('\n') ? `${MARK}\n${MARK}` : MARK);

const WORD = /\w+/y;
const REGEX = /\/(?![*/])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\[\n])+\/[a-z]*/y;
const REGEX_AFTER = new Set(('return typeof case in of delete void throw new else do instanceof ' +
  'yield await if unless while until and or not when then').split(' '));
const URL_SCHEME = /\b(?:https?|wss?|ftps?|file|git|ssh):$/i;
const DOCSTRING = /[rRuU]?("""|''')(?:\\[\s\S]|(?!\1)[^\\])*\1(?=[ \t]*(?:#.*)?(?:\n|$))/y;

function matchAt(pattern, src, pos) {
  pattern.lastIndex = pos;
  return pattern.exec(src);
}

function scan(src, lang) {
  const { comments = [], nested, strings = [], literals = [], heredoc, word = WORD } = lang;
  const failed = new Set();

  /** Reads a string that opened just before `start`; null if it never closes. */
  function readString(rule, match, start) {
    const close = typeof rule.close === 'function' ? rule.close(match) : rule.close;
    let pos = start;
    let out = match[0];
    while (pos < src.length) {
      if (rule.interp && src.startsWith(rule.interp[0], pos)) {
        const [open, end] = rule.interp;
        // In C#, {{ is a literal brace.
        if (open === '{' && src[pos + 1] === '{') {
          out += '{{';
          pos += 2;
          continue;
        }
        const inner = readCode(pos + open.length, end);
        if (inner) {
          out += open + inner.out;
          pos = inner.end;
          continue;
        }
      }
      if (src.startsWith(close, pos)) {
        if (rule.double && src.startsWith(close, pos + close.length)) {
          out += close + close;
          pos += 2 * close.length;
          continue;
        }
        if (rule.greedy && src[pos + close.length] === close[0]) {
          out += src[pos++];
          continue;
        }
        return { out: out + close, end: pos + close.length };
      }
      const ch = src[pos];
      if (ch === rule.esc) {
        out += src.slice(pos, pos + 2);
        pos += 2;
        continue;
      }
      if (ch === '\n' && !rule.multi) return null;
      out += ch;
      pos++;
    }
    return null;
  }

  function readNested(start) {
    const [open, close] = nested;
    let depth = 1;
    let pos = start + open.length;
    while (pos < src.length) {
      if (src.startsWith(close, pos)) {
        pos += close.length;
        if (--depth === 0) return src.slice(start, pos);
      } else if (src.startsWith(open, pos)) {
        depth++;
        pos += open.length;
      } else pos++;
    }
    return null;
  }

  /** Can a / after the code at `last` start a regex, or is it a division? */
  function regexAllowed(last, lastWasLiteral) {
    if (last < 0) return true;
    if (lastWasLiteral) return false;
    const ch = src[last];
    if (/[\w$]/.test(ch)) {
      const before = /(^|[^\w$])([\w$]+)$/.exec(src.slice(Math.max(0, last - 20), last + 1));
      return !!before && before[1] !== '.' && REGEX_AFTER.has(before[2]);
    }
    if (')]}<'.includes(ch)) return false;
    return !((ch === '+' || ch === '-') && src[last - 1] === ch);
  }

  /** A docstring that is the only thing in its block becomes `...`. */
  function docstringReplacement(start, end, last) {
    const lineStart = src.lastIndexOf('\n', start - 1) + 1;
    const next = /^(?:[ \t]*(?:#.*)?\n)*([ \t]*)[^\s#]/.exec(src.slice(end).replace(/^.*\n?/, ''));
    const bodyContinues = next && next[1].length >= start - lineStart;
    return src[last] === ':' && !bodyContinues ? '...' : '';
  }

  /** Reads code up to `closer`, or to the end of the file without one. */
  function readCode(start, closer) {
    const key = `${closer}:${start}`;
    if (closer && failed.has(key)) return null;
    const opener = { '}': '{', ')': '(' }[closer];
    let pos = start;
    let out = '';
    let depth = 0;
    let brackets = 0;
    let last = -1;
    let lastWasLiteral = false;
    let pending = [];

    const copy = (text, end, literal) => {
      out += text;
      pos = end;
      last = end - 1;
      lastWasLiteral = literal;
    };

    next: while (pos < src.length) {
      const ch = src[pos];

      if (closer && depth === 0 && src.startsWith(closer, pos)) {
        return { out: out + closer, end: pos + closer.length };
      }

      if (lang.docstrings && brackets === 0 && /[rRuU"']/.test(ch)) {
        const lineStart = src.lastIndexOf('\n', pos - 1) + 1;
        const doc = !src.slice(lineStart, pos).trim() && src[last] !== '\\' && matchAt(DOCSTRING, src, pos);
        if (doc) {
          const end = pos + doc[0].length;
          out += MARK + docstringReplacement(pos, end, last);
          pos = end;
          continue;
        }
      }

      if (lang.regex && ch === '/' && regexAllowed(last, lastWasLiteral)) {
        const regex = matchAt(REGEX, src, pos);
        if (regex) {
          copy(regex[0], pos + regex[0].length, true);
          continue;
        }
      }
      // Ruby and CoffeeScript: `split /,/`
      if (lang.regex && ch === '/' && /[\w] $/.test(src.slice(Math.max(0, pos - 2), pos)) &&
          comments[0].source.startsWith('#') && /\S/.test(src[pos + 1] ?? ' ')) {
        const regex = matchAt(REGEX, src, pos);
        if (regex) {
          copy(regex[0], pos + regex[0].length, true);
          continue;
        }
      }

      for (const literal of literals) {
        const match = matchAt(literal, src, pos);
        if (match?.[0]) {
          copy(match[0], pos + match[0].length, true);
          continue next;
        }
      }

      if (!lang.wordStart || pos === 0 || /[\s;&|()]/.test(src[pos - 1])) {
        if (nested && src.startsWith(nested[0], pos)) {
          const comment = readNested(pos);
          if (comment) {
            out += markFor(comment);
            pos += comment.length;
            continue;
          }
        }
        for (const pattern of comments) {
          const match = matchAt(pattern, src, pos);
          if (!match?.[0]) continue;
          // An unquoted address, such as https://example.com in JSX text.
          if (match[0].startsWith('//') && URL_SCHEME.test(src.slice(Math.max(0, pos - 6), pos))) {
            copy('//', pos + 2, false);
          } else {
            out += markFor(match[0]);
            pos += match[0].length;
          }
          continue next;
        }
      }

      if (heredoc) {
        const match = matchAt(heredoc.open, src, pos);
        if (match) {
          pending.push(heredoc.end(match));
          copy(match[0], pos + match[0].length, true);
          continue;
        }
      }

      for (const rule of strings) {
        const match = matchAt(rule.open, src, pos);
        if (!match) continue;
        const string = readString(rule, match, pos + match[0].length);
        if (string) {
          copy(string.out, string.end, true);
          continue next;
        }
      }

      const wordMatch = matchAt(word, src, pos);
      if (wordMatch) {
        copy(wordMatch[0], pos + wordMatch[0].length, false);
        continue;
      }

      if (ch === '\n') {
        out += ch;
        pos++;
        for (const end of pending) {
          const match = end.exec(src.slice(pos));
          if (!match) break;
          const stop = pos + match.index + match[0].length;
          out += src.slice(pos, stop);
          pos = stop;
        }
        pending = [];
        continue;
      }

      if (ch === opener) depth++;
      else if (ch === closer) depth--;
      if ('([{'.includes(ch)) brackets++;
      else if (')]}'.includes(ch)) brackets--;
      out += ch;
      if (/\S/.test(ch)) {
        last = pos;
        lastWasLiteral = false;
      }
      pos++;
    }
    if (!closer) return { out, end: pos };
    failed.add(key);
    return null;
  }

  return { all: () => readCode(0).out, until: (start, closer) => readCode(start, closer) };
}

function stripYaml(src) {
  let quote = null;
  let blockIndent = -1;
  return src.split('\n').map((line) => {
    const indent = /^ */.exec(line)[0].length;
    if (blockIndent >= 0) {
      // The text of a | or > block is content, even where it has a #.
      if (!line.trim() || indent > blockIndent) return line;
      blockIndent = -1;
    }
    let out = line;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quote) {
        if (quote === '"' && ch === '\\') i++;
        else if (ch === quote) quote = null;
      } else if ((ch === '"' || ch === "'") && /(?:^|[:\-[{,!?]|![^\s]*)\s*$/.test(line.slice(0, i))) {
        quote = ch;
      } else if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
        out = line.slice(0, i) + MARK;
        break;
      }
    }
    if (!quote && /(?:^|[:\-]|\s)\s*(?:[!&]\S+\s+)*[|>][+\-\d]*\s*\0?$/.test(out) && /[:\-]\s/.test(out)) {
      const dashes = /^ *(?:- +)*/.exec(out)[0];
      const isKey = /:\s/.test(out.slice(dashes.length));
      blockIndent = isKey ? dashes.length : dashes.lastIndexOf('-');
    }
    return out;
  }).join('\n');
}

const HTML = /<!--[\s\S]*?-->|<%--[\s\S]*?--%>|<%#[\s\S]*?%>|\{\{!--[\s\S]*?--\}\}|\{\{--[\s\S]*?--\}\}|\{\{![^{}]*\}\}|\{#(?!if|each|await|key|snippet)[^\n]*?#\}|@\*[\s\S]*?\*@|(<(script|style)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>)([\s\S]*?)(<\/\2\s*>)/gi;

function stripHtml(src) {
  return src.replace(HTML, (all, open, tag, attributes, body, close) => {
    if (!open) return markFor(all);
    if (tag.toLowerCase() === 'style') {
      return open + scan(body, /\blang=/.test(attributes) ? scss : css).all() + close;
    }
    const type = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attributes)?.[1] ?? 'module';
    return /script|module|json|babel|importmap/i.test(type) ? open + scan(body, js).all() + close : all;
  });
}

function stripPhp(src, lang) {
  const scanner = scan(src, lang);
  const open = /<\?(?:php\b|=|(?!xml))/gi;
  let out = '';
  let pos = 0;
  for (let match; (match = open.exec(src)); open.lastIndex = pos) {
    out += stripHtml(src.slice(pos, match.index)) + match[0];
    const start = open.lastIndex;
    const code = scanner.until(start, '?>') ?? { out: scan(src.slice(start), lang).all(), end: src.length };
    out += code.out;
    pos = code.end;
  }
  return out + stripHtml(src.slice(pos));
}

function stripByType(src, lang, fileName) {
  switch (lang.type) {
    case 'yaml': return stripYaml(src);
    case 'xml': return src.replace(/<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->/g, (m) => (m.startsWith('<!--') ? markFor(m) : m));
    case 'php': return stripPhp(src, lang);
    case 'html': {
      const frontmatter = /\.astro$/i.test(fileName) && /^\s*---\n([\s\S]*?\n)---/.exec(src);
      if (!frontmatter) return stripHtml(src);
      return `---\n${scan(frontmatter[1], js).all()}---${stripHtml(src.slice(frontmatter[0].length))}`;
    }
    default: return scan(src, lang).all();
  }
}

/** Drops lines that held only a comment, and the marks everywhere else. */
function cleanUp(text) {
  return text.split('\n').flatMap((line) => {
    if (!line.includes(MARK)) return [line];
    if (!line.replaceAll(MARK, '').trim()) return [];
    return [line.replace(/\0+( ?)/g, (match, space, at) => {
      const before = line[at - 1] ?? ' ';
      const after = line[at + match.length] ?? ' ';
      // `a /* x */ b` had two spaces; one is enough.
      if (space) return /\s/.test(before) ? '' : ' ';
      // Keep `int/**/x` two words.
      return /[\s([{]/.test(before) || /[\s)\]},;]/.test(after) ? '' : ' ';
    }).trimEnd()];
  }).join('\n');
}

/**
 * Removes comments from `src`, which must use \n line ends.
 * `known` is false if the language is not supported and the text is unchanged.
 */
export function stripComments(src, fileName) {
  const lang = detectLanguage(fileName, src);
  if (lang === 'none') return { text: src, known: true };
  if (!lang || src.includes(MARK)) return { text: src, known: false };
  const shebang = /^#!(?!\[).*\n?/.exec(src)?.[0] ?? '';
  try {
    return { text: shebang + cleanUp(stripByType(src.slice(shebang.length), lang, fileName)), known: true };
  } catch (error) {
    if (error instanceof RangeError) return { text: src, known: false }; // nested too deeply
    throw error;
  }
}
