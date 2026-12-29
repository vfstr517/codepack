import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { stripComments } from '../src/comments.js';

// Each case: file name, source, expected result.
const R = String.raw;
const cases = {
  'JavaScript': ['a.js', R`// top
const u = "http://x.com"; // end
/* block
   two */
const t = ${'`'}// no ${'$'}{ f('}') /* yes */ } /* no */${'`'};
const re = /[/*]\/\/"/g; // re
const d = a / b; // it's / fine
const n = i++ / 2; // half
if (/'/.test(s)) return /\/*x/; // q`, R`const u = "http://x.com";
const t = ${'`'}// no ${'$'}{ f('}') } /* no */${'`'};
const re = /[/*]\/\/"/g;
const d = a / b;
const n = i++ / 2;
if (/'/.test(s)) return /\/*x/;`],
  'JSX': ['a.jsx', `<p>Don't see https://x.com/a // b</p>\n<b />{/* gone */}\n<i>x</i> // c`,
    `<p>Don't see https://x.com/a\n<b />{}\n<i>x</i>`],
  'inline comments keep words apart': ['a.c', 'int/**/x = f(/* a */1);\na /* 1\n2 */ b', 'int x = f(1);\na\nb'],
  'C and C++': ['a.cpp', `auto s = R"x(// no " )" )x"; // yes\nchar q = '"'; int n = 1'000'000; // n\n// a \\\n still\nint z;`,
    `auto s = R"x(// no " )" )x";\nchar q = '"'; int n = 1'000'000;\nint z;`],
  'Java': ['A.java', `/** doc */\nclass A { char c = '\\''; String s = """\n  // no\n  """; } // yes`,
    `class A { char c = '\\''; String s = """\n  // no\n  """; }`],
  'Kotlin': ['a.kt', 'val a = "${m["//x"]}" // y\n/* a /* b */ c */\nval b = """/* no */"""', 'val a = "${m["//x"]}"\nval b = """/* no */"""'],
  'C#': ['a.cs', `var p = @"C:\\"; // a\nvar q = $"{d["//"]} {{"; // b\nvar r = """ // no """;`,
    `var p = @"C:\\";\nvar q = $"{d["//"]} {{";\nvar r = """ // no """;`],
  'Rust': ['a.rs', `/// doc\nfn f<'a>(x: &'a str) -> char { '"' } // c\nlet r = r#"// " no"#; /* a /* b */ c */ let y = 1;`,
    `fn f<'a>(x: &'a str) -> char { '"' }\nlet r = r#"// " no"#; let y = 1;`],
  'Go': ['a.go', "var a = `// no \\` // yes\nvar r = '\"' // x", "var a = `// no \\`\nvar r = '\"'"],
  'Swift': ['a.swift', 'let a = "\\(f("//"))" // y\nlet b = #"// " no"#', 'let a = "\\(f("//"))"\nlet b = #"// " no"#'],
  'Dart': ['a.dart', `var a = r'\\'; // y\nvar b = '\${m['//']}'; // z`, `var a = r'\\';\nvar b = '\${m['//']}';`],
  'Python': ['a.py', `"""Module doc."""
import re  # why
def f(x):
    """Doc
    # more"""
    return "# no" + r"\\"  # yes
def g():
    '''Only doc'''
class A: pass
x = """# data"""
call(
    """argument""",
    """last"""
)`, `import re
def f(x):
    return "# no" + r"\\"
def g():
    ...
class A: pass
x = """# data"""
call(
    """argument""",
    """last"""
)`],
  'Ruby': ['a.rb', `=begin
gone
=end
a = "#{b "# no"} #x" # yes
c = s.split /#/ # y
d = %w[# no] # y
e = <<~EOS # y
  # no
EOS
f = 1`, `a = "#{b "# no"} #x"
c = s.split /#/
d = %w[# no]
e = <<~EOS
  # no
EOS
f = 1`],
  'PHP': ['a.php', `<!-- a -->\n<p># no // no</p>\n<?php // c ?>\n<b>it's</b>\n<?php\n#[Attr]\n$a = '# no'; # yes\n$b = <<<EOT\n// no\nEOT; // yes`,
    `<p># no // no</p>\n<?php ?>\n<b>it's</b>\n<?php\n#[Attr]\n$a = '# no';\n$b = <<<EOT\n// no\nEOT;`],
  'Shell': ['a.sh', `#!/bin/bash
# gone
echo "$#" \${a#b} "$(echo "x # no")" # yes
echo a#b \\# no
cat <<'EOF' # yes
# no
it's
EOF
echo done # yes`, `#!/bin/bash
echo "$#" \${a#b} "$(echo "x # no")"
echo a#b \\# no
cat <<'EOF'
# no
it's
EOF
echo done`],
  'PowerShell': ['a.ps1', "<# a\nb #>\n$a = \"`\"# no\" # yes\n$b = @'\n# no\n'@\n$c = 'C:\\' # y", "$a = \"`\"# no\"\n$b = @'\n# no\n'@\n$c = 'C:\\'"],
  'SQL': ['a.sql', `-- a\nSELECT '--no', 'it''s' /* x */ FROM t; -- b\n/*!40101 SET x */;`, `SELECT '--no', 'it''s' FROM t;\n/*!40101 SET x */;`],
  'Lua': ['a.lua', '--[[ a\nb ]]\nlocal s = [[-- no]] -- yes\n--[==[ ]] ]==]', 'local s = [[-- no]]'],
  'Haskell': ['a.hs', `{-# LANGUAGE X #-}\n{- a {- b -} -}\nf' x = x --> y -- c\ng = '"' -- d`, `{-# LANGUAGE X #-}\nf' x = x --> y\ng = '"'`],
  'Elixir': ['a.ex', 'a = "#{b} # no" # yes\nc = ~r/#/ # y', 'a = "#{b} # no"\nc = ~r/#/'],
  'CSS': ['a.css', `/* a */\na { background: url(//x.com/a.png); content: "/* no */"; } /* b */`, `a { background: url(//x.com/a.png); content: "/* no */"; }`],
  'SCSS': ['a.scss', `a { b: url(http://x/y); } // c`, `a { b: url(http://x/y); }`],
  'HTML': ['a.html', `<!-- a\nb -->\n<a href="//x">it's</a>\n<style>/* c */ a{}</style>\n<script>\n// d\nf("<!-- no")\n</script>`,
    `<a href="//x">it's</a>\n<style> a{}</style>\n<script>\nf("<!-- no")\n</script>`],
  'Vue': ['a.vue', `<template><!-- x --><p/></template>\n<script setup lang="ts">\nconst a = 1; // b\n</script>`,
    `<template> <p/></template>\n<script setup lang="ts">\nconst a = 1;\n</script>`],
  'XML': ['a.xml', `<a><![CDATA[<!-- no -->]]></a><!-- yes -->`, `<a><![CDATA[<!-- no -->]]></a>`],
  'YAML': ['a.yml', `# a
msg: don't # b
url: "x # no" # c
steps:
  - run: | # d
      # no
      echo 1
    shell: bash # e
  - x#y`, `msg: don't
url: "x # no"
steps:
  - run: |
      # no
      echo 1
    shell: bash
  - x#y`],
  'TOML': ['a.toml', `a = 'C:\\' # b\n# c\nd = "# no"`, `a = 'C:\\'\nd = "# no"`],
  'Dockerfile': ['Dockerfile', `# a\nRUN echo "# no" \\\n  # b\n  && ls`, `RUN echo "# no" \\\n  && ls`],
  'JSON with comments': ['tsconfig.json', `{ // a\n "u": "http://x" /* b */ }`, `{\n "u": "http://x" }`],
  'Terraform': ['a.tf', 'a = "${f("#")}" # b\n// c\nd = <<EOF\n# no\nEOF', 'a = "${f("#")}"\nd = <<EOF\n# no\nEOF'],
  'Xcode settings': ['a.xcconfig', '// a\nURL = x // b', 'URL = x'],
  'iOS strings': ['a.strings', '/* a */\n"k" = "http://x /* no */"; // b', '"k" = "http://x /* no */";'],
  'Pascal': ['a.pas', "{$MODE x}\n{ a }\ns := '{no}'; // b\n(* c *)", "{$MODE x}\ns := '{no}';"],
  'GDScript': ['a.gd', 'var a = "# no" # yes\n# b', 'var a = "# no"'],
  'QML': ['a.qml', 'Item { // a\n  url: "http://x"\n}', 'Item {\n  url: "http://x"\n}'],
  'ProGuard': ['proguard-rules.pro', '# a\n-keep class a.** { *; }', '-keep class a.** { *; }'],
  'script found by its first line': ['run', `#!/usr/bin/env python3\nx = 1 # a`, `#!/usr/bin/env python3\nx = 1`],
  'unclosed comment or string is left alone': ['a.js', '`oops // a\nb /* c', '`oops\nb /* c'],
};

for (const [name, [file, source, expected]] of Object.entries(cases)) {
  test(`removes comments: ${name}`, () => {
    assert.deepEqual(stripComments(source, file), { text: expected, known: true });
  });
}

test('unknown file types are unchanged and reported', () => {
  assert.deepEqual(stripComments('# a', 'a.zzz'), { text: '# a', known: false });
  assert.deepEqual(stripComments('# Title', 'README.md'), { text: '# Title', known: true });
});

test('command line: -nocom and --nocom', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codepack-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'a.py'), 'x = 1  # one\r\n\r\n# two\r\ny = 2\r\n');
  const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
  for (const flag of ['-nocom', '--nocom']) {
    const result = spawnSync(process.execPath, [cli, flag, '--no-tree', '--no-copy'], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.readFileSync(path.join(dir, 'codepack.txt'), 'utf8'), '//a.py\nx = 1\ny = 2\n');
  }
});
