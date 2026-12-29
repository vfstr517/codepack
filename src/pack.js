import fs from 'node:fs';
import path from 'node:path';
import ignore from 'ignore';
import { stripComments } from './comments.js';
import { platformRules } from './platforms.js';
import { ALWAYS_IGNORE, FALLBACK_IGNORE, isSecret } from './rules.js';

const toPosix = (p) => p.split(path.sep).join('/');

function isInside(parent, child) {
  const rel = path.relative(parent, child);
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}

function findRepoRoot(dir) {
  for (;;) {
    if (fs.existsSync(path.join(dir, '.git'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function readLayer(dir, fileName) {
  const file = path.join(dir, fileName);
  if (!fs.existsSync(file)) return [];
  // Git matches case-insensitively on Windows and macOS.
  const matcher = ignore({ ignorecase: process.platform !== 'linux' });
  return [{ dir, source: fileName, matcher: matcher.add(fs.readFileSync(file, 'utf8')) }];
}

/** Layers are ordered strongest first; the first one with an opinion wins. */
function findIgnoringLayer(layers, fullPath, isDir) {
  for (const layer of layers) {
    const rel = toPosix(path.relative(layer.dir, fullPath));
    const result = layer.matcher.test(isDir ? rel + '/' : rel);
    if (result.unignored) return null;
    if (!result.ignored) continue;
    // We only get here if the parent folder was allowed. If this layer ignores
    // that parent, it was overruled, so its verdict on the contents is void too.
    const parent = path.posix.dirname(rel);
    if (parent !== '.' && layer.matcher.test(parent + '/').ignored) continue;
    return layer;
  }
  return null;
}

/** Returns the file's text, or null if it is binary. */
export function decode(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return buffer.toString('utf16le').slice(1);
  if (buffer.subarray(0, 8000).includes(0)) return null;
  return buffer.toString('utf8').replace(/^\uFEFF/, '');
}

const normalizeLines = (text) => text.replace(/\r\n?/g, '\n');

export function squeeze(text, fileName, keepBlankLines = false) {
  text = normalizeLines(text).replace(/[ \t]+$/gm, '');
  if (!keepBlankLines) {
    // Blank lines separate paragraphs in Markdown, so keep one there.
    const isMarkdown = /\.(md|mdx|markdown)$/i.test(fileName);
    text = text.replace(/\n{2,}/g, isMarkdown ? '\n\n' : '\n');
  }
  return text.replace(/^\n+|\n+$/g, '');
}

export function renderTree(paths) {
  const root = new Map();
  for (const p of paths) {
    let node = root;
    for (const part of p.split('/')) {
      if (!node.has(part)) node.set(part, new Map());
      node = node.get(part);
    }
  }
  const lines = [];
  const visit = (node, depth) => {
    for (const [name, children] of node) {
      lines.push('  '.repeat(depth) + name + (children.size ? '/' : ''));
      visit(children, depth + 1);
    }
  };
  visit(root, 0);
  return lines.join('\n');
}

export const estimateTokens = (text) => Math.ceil(text.length / 4);

function matchesOnly(name, only) {
  if (!only.length) return true;
  const lower = name.toLowerCase();
  return only.some((o) => lower === o || lower.endsWith('.' + o));
}

export function pack({
  target, cwd = process.cwd(), output, only = [],
  maxBytes = 200 * 1024, keepBlankLines = false, tree = true, noComments = false,
  platforms = [],
}) {
  target = path.resolve(cwd, target);
  const displayRoot = isInside(cwd, target) ? cwd : target;
  const base = findRepoRoot(target) ?? displayRoot;
  const onlyList = only.map((o) => o.trim().toLowerCase().replace(/^\*?\./, '')).filter(Boolean);
  const platform = platformRules(platforms);
  const outputPath = output && path.resolve(cwd, output);

  const files = [];
  const commentsKept = [];
  const skipped = { secrets: [], tooLarge: [], builtIn: [], unreadable: [], binary: 0 };
  const display = (full) => toPosix(path.relative(displayRoot, full));

  // Ignore files in the folders above the target apply to it as well.
  let custom = [];
  let git = [];
  let dir = base;
  const between = path.relative(base, target).split(path.sep).filter(Boolean);
  for (const part of between) {
    custom = [...readLayer(dir, '.codepackignore'), ...custom];
    git = [...readLayer(dir, '.gitignore'), ...git];
    dir = path.join(dir, part);
  }
  const hasGitignore = git.length > 0 || fs.existsSync(path.join(target, '.gitignore'));
  const builtIn = {
    dir: base,
    source: 'built-in',
    matcher: ignore().add(ALWAYS_IGNORE).add(hasGitignore ? [] : FALLBACK_IGNORE)
      .add(platform?.ignore ?? []),
  };

  const walk = (folder, customAbove, gitAbove) => {
    let entries;
    try {
      entries = fs.readdirSync(folder, { withFileTypes: true });
    } catch {
      skipped.unreadable.push(display(folder) + '/');
      return;
    }
    const customHere = [...readLayer(folder, '.codepackignore'), ...customAbove];
    const gitHere = [...readLayer(folder, '.gitignore'), ...gitAbove];
    const layers = [...customHere, ...gitHere, builtIn];
    entries.sort((a, b) => b.isDirectory() - a.isDirectory() || a.name.localeCompare(b.name));
    const names = new Set(entries.map((entry) => entry.name));

    for (const entry of entries) {
      const full = path.join(folder, entry.name);
      const isDir = entry.isDirectory();
      // Links are not followed: they can loop or lead outside the project.
      if (entry.name === '.git' || full === outputPath || (!isDir && !entry.isFile())) continue;

      const layer = findIgnoringLayer(layers, full, isDir);
      if (layer) {
        if (layer === builtIn && isDir && entry.name !== 'node_modules') {
          skipped.builtIn.push(display(full) + '/');
        }
        continue;
      }
      if (isDir) {
        if (platform?.isOtherPlatform(entry.name, names)) {
          skipped.builtIn.push(display(full) + '/');
          continue;
        }
        walk(full, customHere, gitHere);
        continue;
      }
      if (isSecret(entry.name)) {
        skipped.secrets.push(display(full));
        continue;
      }
      if (!matchesOnly(entry.name, onlyList)) continue;
      if (platform && !matchesOnly(entry.name, platform.only)) continue;
      try {
        const { size } = fs.statSync(full);
        const tooLarge = size > maxBytes;
        // For large files, a small sample is enough to tell binary from text.
        const text = decode(tooLarge ? readStart(full) : fs.readFileSync(full));
        if (text === null) skipped.binary++;
        else if (tooLarge) skipped.tooLarge.push({ path: display(full), size });
        else {
          let content = text;
          if (noComments) {
            const stripped = stripComments(normalizeLines(text), entry.name);
            content = stripped.text;
            if (!stripped.known) commentsKept.push(display(full));
          }
          files.push({ path: display(full), text: squeeze(content, entry.name, keepBlankLines) });
        }
      } catch {
        skipped.unreadable.push(display(full));
      }
    }
  };
  walk(target, custom, git);

  const sections = files.map((f) => `//${f.path}\n${f.text}`);
  if (tree && files.length) {
    sections.unshift(`//folder structure\n${renderTree(files.map((f) => f.path))}`);
  }
  return { text: sections.join('\n') + '\n', files, skipped, commentsKept, hasGitignore };
}

function readStart(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const buffer = Buffer.alloc(8000);
    return buffer.subarray(0, fs.readSync(fd, buffer, 0, buffer.length, 0));
  } finally {
    fs.closeSync(fd);
  }
}
