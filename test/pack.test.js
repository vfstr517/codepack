import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pack, squeeze } from '../src/pack.js';

function project(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepack-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  return dir;
}
const run = (dir, options = {}) => pack({ target: '.', cwd: dir, ...options });
const names = (result) => result.files.map((f) => f.path).sort();

test('output format', (t) => {
  const dir = project(t, { 'src/a.js': 'one\n\n\ntwo  \n', 'b.js': 'three' });
  assert.equal(run(dir).text,
    '//folder structure\nsrc/\n  a.js\nb.js\n//src/a.js\none\ntwo\n//b.js\nthree\n');
  assert.equal(run(dir, { tree: false }).text, '//src/a.js\none\ntwo\n//b.js\nthree\n');
});

test('squeeze keeps indentation and Markdown paragraphs', () => {
  assert.equal(squeeze('def f():\r\n\r\n    return 1\r\n', 'a.py'), 'def f():\n    return 1');
  assert.equal(squeeze('\n  indented\n', 'a.py'), '  indented');
  assert.equal(squeeze('a\n\n\n\nb', 'a.md'), 'a\n\nb');
  assert.equal(squeeze('a\n\nb', 'a.js', true), 'a\n\nb');
});

test('follows .gitignore, including nested and negated rules', (t) => {
  const dir = project(t, {
    '.gitignore': 'private/\n*.gen.js\n!keep.gen.js\n',
    'a.js': '1', 'x.gen.js': '1', 'keep.gen.js': '1', 'private/p.js': '1',
    'sub/.gitignore': '/local.js\n', 'sub/local.js': '1', 'sub/deep/local.js': '1',
    'target/t.js': '1', 'node_modules/m/i.js': '1', 'package-lock.json': '{}',
  });
  assert.deepEqual(names(run(dir)), ['a.js', 'keep.gen.js', 'sub/deep/local.js', 'target/t.js']);
});

test('uses the default rules without a .gitignore', (t) => {
  const dir = project(t, { 'a.js': '1', 'target/t.js': '1', 'x.log': '1', 'dist/d.js': '1' });
  const result = run(dir);
  assert.deepEqual(names(result), ['a.js']);
  assert.deepEqual(result.skipped.builtIn, ['dist/', 'target/']);
});

test('.codepackignore adds rules and re-includes folders', (t) => {
  const dir = project(t, {
    '.gitignore': 'gen/\n', '.codepackignore': '!build/\n!gen/\ndocs/\n',
    'build/b.js': '1', 'build/deep/c.js': '1', 'gen/g.js': '1', 'docs/d.md': '1',
  });
  assert.deepEqual(names(run(dir)), ['build/b.js', 'build/deep/c.js', 'gen/g.js']);
});

test('secrets are never packed, even when re-included', (t) => {
  const dir = project(t, {
    '.codepackignore': '!.env\n', '.env': 'K=1', '.env.local': 'K=1', '.env.example': 'K=',
    'server.key': 'x', 'environment.js': '1',
  });
  const result = run(dir, { only: ['env', 'key', 'example', 'js'] });
  assert.deepEqual(names(result), ['.env.example', 'environment.js']);
  assert.deepEqual(result.skipped.secrets.sort(), ['.env', '.env.local', 'server.key']);
});

test('a subfolder keeps its full path and the rules from above', (t) => {
  const dir = project(t, { '.gitignore': '*.tmp.js\n', 'src/a.js': '1', 'src/b.tmp.js': '1', 'c.js': '1' });
  assert.deepEqual(names(run(dir, { target: 'src' })), ['src/a.js']);
});

test('an ignored folder can be packed by naming it', (t) => {
  const dir = project(t, { '.gitignore': 'gen/\n', 'gen/a.js': '1' });
  assert.deepEqual(names(run(dir, { target: 'gen' })), ['gen/a.js']);
});

test('--only, size limit, binaries, encodings and the output file', (t) => {
  const dir = project(t, {
    'a.js': 'x', 'b.ts': 'x', 'c.css': 'x', Dockerfile: 'FROM x', 'big.js': 'x'.repeat(2000),
    'img.js': Buffer.from([1, 0, 2]), 'utf16.js': Buffer.from('\uFEFFhéllo', 'utf16le'), 'out.js': 'old',
  });
  const result = run(dir, { only: ['.js', '*.ts', 'dockerfile'], maxBytes: 1000, output: 'out.js' });
  assert.deepEqual(names(result), ['Dockerfile', 'a.js', 'b.ts', 'utf16.js']);
  assert.equal(result.files.find((f) => f.path === 'utf16.js').text, 'héllo');
  assert.deepEqual(result.skipped.tooLarge.map((f) => f.path), ['big.js']);
  assert.equal(result.skipped.binary, 1);
});
