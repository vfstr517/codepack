#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { copyFile } from './clipboard.js';
import { estimateTokens, pack } from './pack.js';

const HELP = `codepack - pack a project's code into one text file for an AI

Usage: codepack [folder] [options]

  -o, --output <file>    output file (default: codepack.txt)
      --only <list>      only these file types or names, e.g. --only js,ts,Dockerfile
      --max-size <KB>    skip files larger than this (default: 200)
  -nocom, --nocom        remove all comments
      --keep-blank-lines keep blank lines
      --no-tree          leave out the folder structure at the top
      --no-copy          do not copy the result to the clipboard
  -h, --help             show this help
  -v, --version          show the version

Add a .codepackignore file (same format as .gitignore) for extra rules.
Use !name in it to include something that is normally skipped.`;

const LARGE_OUTPUT_TOKENS = 128_000;
const CLIPBOARD_HINT = process.platform === 'linux'
  ? '\n(on Linux, copying needs wl-clipboard, xclip or xsel)' : '';
const fmt = (n) => n.toLocaleString('en-US');

function printList(title, items) {
  if (!items.length) return;
  console.log(`\n${title}`);
  for (const item of items.slice(0, 10)) console.log(`  ${item}`);
  if (items.length > 10) console.log(`  ...and ${items.length - 10} more`);
}

function main() {
  const { values, positionals } = parseArgs({
    // Without this, -nocom would be read as the separate flags -n -o com.
    args: process.argv.slice(2).map((arg) => (arg === '-nocom' ? '--nocom' : arg)),
    allowPositionals: true,
    options: {
      output: { type: 'string', short: 'o', default: 'codepack.txt' },
      only: { type: 'string', default: '' },
      'max-size': { type: 'string', default: '200' },
      nocom: { type: 'boolean' },
      'keep-blank-lines': { type: 'boolean' },
      'no-tree': { type: 'boolean' },
      'no-copy': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
  if (values.help) return console.log(HELP);
  if (values.version) {
    const pkg = fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8');
    return console.log(JSON.parse(pkg).version);
  }

  if (positionals.length > 1) {
    throw new Error('Give one folder only. Separate --only types with commas and no spaces, e.g. --only js,ts');
  }
  const target = path.resolve(positionals[0] ?? '.');
  if (!fs.statSync(target, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`Not a folder: ${target}`);
  }
  const maxKB = Number(values['max-size']);
  if (!(maxKB > 0)) throw new Error('--max-size must be a number above 0');

  const output = path.resolve(values.output);
  const { text, files, skipped, commentsKept, hasGitignore } = pack({
    target,
    output,
    // PowerShell turns `js,ts` into `js ts` when it runs npm's launcher script.
    only: values.only.split(/[\s,]+/),
    maxBytes: maxKB * 1024,
    noComments: values.nocom,
    keepBlankLines: values['keep-blank-lines'],
    tree: !values['no-tree'],
  });

  if (files.length) {
    fs.writeFileSync(output, text);
    const tokens = estimateTokens(text);
    console.log(`Packed ${fmt(files.length)} files, about ${fmt(tokens)} tokens`);
    console.log(`Saved to ${output}`);
    if (!values['no-copy']) {
      console.log(copyFile(output, text)
        ? 'Copied to clipboard'
        : `Could not copy to the clipboard; open the file instead${CLIPBOARD_HINT}`);
    }
    if (tokens > LARGE_OUTPUT_TOKENS) {
      console.log('\nThis may be too big for some AI models. Try one folder, --only, or a .codepackignore.');
    }
    if (!hasGitignore) console.log('No .gitignore found, so the default ignore rules were used');
    const biggest = [...files].sort((a, b) => b.text.length - a.text.length).slice(0, 5);
    printList('Biggest files (tokens):', biggest.map((f) =>
      `${fmt(estimateTokens(f.text)).padStart(8)}  ${f.path}`));
  }

  printList('Comments not removed, unknown file type:', commentsKept);
  printList('Skipped, may contain secrets:', skipped.secrets);
  printList(`Skipped, larger than ${maxKB} KB:`, skipped.tooLarge.map((f) =>
    `${f.path} (${fmt(Math.ceil(f.size / 1024))} KB)`));
  printList('Skipped by built-in rules:', skipped.builtIn);
  printList('Skipped, could not be read:', skipped.unreadable);
  if (skipped.binary) console.log(`\nSkipped ${fmt(skipped.binary)} binary files`);
  if (!files.length) throw new Error('No files to pack');
}

try {
  main();
} catch (error) {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
}
