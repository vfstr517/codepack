# codepack

Pack a whole project's code into one text file, ready to paste into an AI.

Run one command in your project. codepack collects the code, leaves out what an AI doesn't need, saves it as `codepack.txt` and copies it to your clipboard.

- Works with any type of project
- Follows your `.gitignore`, and has its own rules if there isn't one
- Leaves out `.env` and other files that usually hold secrets
- Removes blank lines, and comments too if you want (`-nocom`)
- Shows roughly how many tokens the result uses, and which files are the biggest

## Install

You need [Node.js](https://nodejs.org) 20 or newer.

```
git clone https://github.com/vfstr517/codepack.git
cd codepack
npm install
npm install -g .
```

Keep the folder: the installed command runs from it. To uninstall, run `npm uninstall -g codepack`.

**Windows:** if PowerShell says running scripts is disabled, use `npm.cmd` and `codepack.cmd` instead of `npm` and `codepack`.

**Linux:** copying to the clipboard needs `wl-clipboard`, `xclip` or `xsel`. Without one, the file is still saved. If the last install step gives a permission error, see [npm's guide](https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally).

## Use

```
codepack                      # pack the current folder
codepack src                  # pack one folder
codepack --only js,ts         # pack only some file types
codepack -nocom               # remove all comments
```

The result looks like this:

```
//folder structure
src/
  utils/
    math.js
  index.js
//src/utils/math.js
export const add = (a, b) => a + b;
//src/index.js
import { add } from './utils/math.js';
console.log(add(1, 2));
```

### Options

| Option | What it does |
| --- | --- |
| `-o`, `--output <file>` | Save to another file (default: `codepack.txt`) |
| `--only <list>` | Pack only these file types or names, e.g. `js,ts,Dockerfile` |
| `--max-size <KB>` | Skip files larger than this (default: 200) |
| `-nocom`, `--nocom` | Remove all comments |
| `--keep-blank-lines` | Keep blank lines |
| `--no-tree` | Leave out the folder structure at the top |
| `--no-copy` | Don't copy to the clipboard |
| `-h`, `--help` | Show help |
| `-v`, `--version` | Show the version |

## What gets skipped

- Everything in your `.gitignore`. Without one, a default list is used.
- `node_modules`, build output (`dist`, `build`, `out` and similar) and lock files
- Images and other binary files, and files over 200 KB
- Files that usually hold secrets, such as `.env` and `*.key`

> [!WARNING]
> Secret files are recognized by name only. Keys or passwords written inside your code are **not** detected, so check the result before you share it.

To change what gets packed, add a `.codepackignore` file to your project. It works like `.gitignore`, and can also bring back something that is skipped:

```
docs/
!build/
```

Secret files stay out, whatever it says.

You may want to add `codepack.txt` to your project's `.gitignore`.

## Removing comments

`-nocom` supports about 50 languages and formats, including JavaScript, TypeScript, Python, Java, Kotlin, C, C++, C#, Go, Rust, Swift, PHP, Ruby, shell, SQL, HTML, CSS and YAML. Text inside strings, such as `"http://..."` or `"# not a comment"`, is kept. Your own files are never changed.

- Python docstrings are removed too.
- So are comments that tools act on, such as `// @ts-ignore`.
- In Perl, only full-line comments are removed.
- Markdown and plain text are left alone.
- Unknown file types are packed unchanged, and listed when it finishes.

## Good to know

- Blank lines are also removed inside multi-line strings. Use `--keep-blank-lines` if that matters.
- Markdown keeps one blank line between paragraphs.
- The token count is an estimate: one token for every four characters.

## Development

```
npm test
```

| File | What it holds |
| --- | --- |
| `src/cli.js` | The command and its options |
| `src/pack.js` | Finding, filtering and joining files |
| `src/rules.js` | Default ignore rules and secret file names |
| `src/comments.js` | Removing comments |
| `src/languages.js` | How each language writes comments and strings |
| `src/clipboard.js` | Copying to the clipboard |

## License

[MIT](LICENSE)
