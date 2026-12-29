// How each language writes comments, strings and other text that can look like
// a comment. All patterns are sticky (y): they must match at the current position.
//
// comments    whole comments
// nested      [open, close] of block comments that can contain each other
// strings     { open, close, esc, multi, double, greedy, interp }
//               esc     escape character
//               multi   may span lines
//               double  a doubled closing quote is a literal quote
//               greedy  a longer run of quotes ends at the last one
//               interp  [open, close] of code embedded in the string
// literals    anything else to copy as is
// heredoc     { open, end }, for text blocks that start on the next line
// wordStart   a comment marker only counts at the start of a word
// regex       has /regex/ literals
// docstrings  has Python docstrings

const SLASH = /\/\/.*/y;
const BLOCK = /\/\*[\s\S]*?\*\//y;
const HASH = /#.*/y;
const DASH = /--.*/y;
const HASH_LINE = /^[ \t]*#.*/my;

const CHAR = /'(?:\\[^\n']+|\\'|[^\\'\n])'/uy;
const DQ = { open: /"/y, close: '"', esc: '\\' };
const SQ = { open: /'/y, close: "'", esc: '\\' };
const DQ_MULTI = { ...DQ, multi: true };
const SQ_MULTI = { ...SQ, multi: true };
const TRIPLE_DQ = { open: /"""/y, close: '"""', esc: '\\', multi: true, greedy: true };
const TRIPLE_SQ = { open: /'''/y, close: "'''", esc: '\\', multi: true, greedy: true };
const TRIPLE_RAW = { ...TRIPLE_DQ, esc: null };
const BACKTICK_RAW = { open: /`/y, close: '`', multi: true };
const withInterp = (string, open, close) => ({ ...string, interp: [open, close] });

const c = {
  comments: [/\/\/(?:\\\n|.)*/y, BLOCK],
  strings: [
    { open: /(?:u8|[uUL])?R"([^()\\\s]{0,16})\(/y, close: (m) => `)${m[1]}"`, multi: true },
    DQ,
  ],
  literals: [CHAR],
};
const js = {
  comments: [SLASH, BLOCK],
  strings: [withInterp({ ...BACKTICK_RAW, esc: '\\' }, '${', '}'), DQ, SQ],
  regex: true,
};
const css = { comments: [BLOCK], strings: [DQ, SQ], literals: [/url\(\s*[^"'\s)][^)]*\)/iy] };
const scss = { ...css, comments: [SLASH, BLOCK] };
const shell = {
  comments: [HASH],
  wordStart: true,
  literals: [/\\[\s\S]/y, /\$\{[^}\n]*\}/y],
  strings: [
    { open: /\$'/y, close: "'", esc: '\\', multi: true },
    { open: /'/y, close: "'", multi: true },
    withInterp(DQ_MULTI, '$(', ')'),
  ],
  heredoc: {
    open: /(?<!<)<<-?[ \t]*(["'\\]?)([A-Za-z_]\w*)\1/y,
    end: (m) => new RegExp(`^\\t*${m[2]}$`, 'm'),
  },
};
const python = {
  comments: [HASH],
  strings: [TRIPLE_DQ, TRIPLE_SQ, DQ, SQ].map((s) => ({ ...s, greedy: false })),
  docstrings: true,
};
const ruby = {
  comments: [HASH, /^=begin\b[\s\S]*?^=end\b.*/my],
  strings: [withInterp(DQ_MULTI, '#{', '}'), SQ_MULTI, withInterp({ ...BACKTICK_RAW, esc: '\\' }, '#{', '}')],
  literals: [
    /\?["'#`](?!\w)/y,
    /%[qQwWiIrxs]?(?:\((?:\\.|[^\\)])*\)|\[(?:\\.|[^\\\]])*\]|\{(?:\\.|#\{[^}]*\}|[^\\}])*\})/y,
    /%[qQwWiIrx]([|!\/])(?:\\.|(?!\1)[^\\])*\1/y,
    /^__END__$[\s\S]*/my,
  ],
  heredoc: {
    open: /<<[~-]?(["'`]?)([A-Z_][A-Z0-9_]*)\1/y,
    end: (m) => new RegExp(`^[ \\t]*${m[2]}$`, 'm'),
  },
  regex: true,
};
const php = {
  comments: [/(?:\/\/|#(?!\[))(?:(?!\?>).)*/y, BLOCK],
  strings: [DQ_MULTI, SQ_MULTI, { ...BACKTICK_RAW, esc: '\\' }],
  heredoc: {
    open: /<<<[ \t]*(["']?)([A-Za-z_]\w*)\1/y,
    end: (m) => new RegExp(`^[ \\t]*${m[2]}\\b`, 'm'),
  },
};
const lisp = {
  comments: [/;.*/y, /#\|[\s\S]*?\|#/y],
  strings: [DQ_MULTI],
  literals: [/\\[\s\S]/y, /\?\\?[;"]/y],
};
const hashLines = { comments: [HASH_LINE] };
const iniLines = { comments: [/^[ \t]*[#;].*/my] };
const html = { type: 'html' };
const yaml = { type: 'yaml' };

const LANGUAGES = [
  ['c h cc cpp cxx c++ hh hpp hxx ino m mm glsl vert frag geom comp hlsl shader gdshader inl wgsl metal pch cu cuh', c],
  ['js jsx mjs cjs ts tsx mts cts es6 qml hx', js],
  ['json jsonc json5 webmanifest asmdef arb xcstrings', { comments: [SLASH, BLOCK], strings: [DQ, SQ] }],
  ['css', css],
  ['scss less sass styl', scss],
  ['py pyi pyw pyx pxd', python],
  ['java', { comments: [SLASH, BLOCK], strings: [TRIPLE_DQ, DQ], literals: [CHAR] }],
  ['kt kts', {
    comments: [SLASH], nested: ['/*', '*/'], literals: [CHAR],
    strings: [withInterp(TRIPLE_RAW, '${', '}'), withInterp(DQ, '${', '}')],
  }],
  ['scala sc', {
    comments: [SLASH], nested: ['/*', '*/'], literals: [CHAR],
    strings: [withInterp(TRIPLE_RAW, '${', '}'), withInterp(DQ, '${', '}')],
  }],
  ['groovy gradle Jenkinsfile', {
    comments: [SLASH, BLOCK], strings: [TRIPLE_DQ, TRIPLE_SQ, withInterp(DQ, '${', '}'), SQ], regex: true,
  }],
  ['rs', {
    comments: [SLASH], nested: ['/*', '*/'], literals: [CHAR],
    strings: [{ open: /(?:b|c)?r(#*)"/y, close: (m) => '"' + m[1], multi: true }, DQ_MULTI],
  }],
  ['go', { comments: [SLASH, BLOCK], strings: [BACKTICK_RAW, DQ], literals: [CHAR] }],
  ['mod', { comments: [SLASH] }],
  ['cs csx', {
    comments: [SLASH, BLOCK], literals: [CHAR],
    strings: [
      { open: /\$*("{3,})/y, close: (m) => m[1], multi: true, greedy: true },
      { open: /(?:\$@|@\$?)"/y, close: '"', double: true, multi: true },
      { ...withInterp(DQ, '{', '}'), open: /\$"/y },
      DQ,
    ],
  }],
  ['swift', {
    comments: [SLASH], nested: ['/*', '*/'],
    strings: [
      { open: /(#+)"""/y, close: (m) => '"""' + m[1], multi: true },
      { open: /(#+)"/y, close: (m) => '"' + m[1] },
      withInterp(TRIPLE_DQ, '\\(', ')'), withInterp(DQ, '\\(', ')'),
    ],
  }],
  ['dart', {
    comments: [SLASH], nested: ['/*', '*/'],
    strings: [
      { open: /r("""|'''|"|')/y, close: (m) => m[1], multi: true },
      ...[TRIPLE_DQ, TRIPLE_SQ, DQ, SQ].map((s) => withInterp(s, '${', '}')),
    ],
  }],
  ['sol proto prisma thrift jsonnet sv v svh vh d', { comments: [SLASH, BLOCK], strings: [DQ, SQ] }],
  ['pas dpr dpk pp', {
    // {$...} is a compiler setting, not a comment.
    comments: [SLASH, /\{(?!\$)[\s\S]*?\}/y, /\(\*(?!\$)[\s\S]*?\*\)/y],
    strings: [{ open: /'/y, close: "'", double: true }],
  }],
  ['gd', { comments: [HASH], strings: [TRIPLE_DQ, TRIPLE_SQ, DQ, SQ] }],
  ['tscn tres', { comments: [/^[ \t]*;.*/my], strings: [DQ_MULTI] }],
  ['aidl', { comments: [SLASH, BLOCK], strings: [DQ] }],
  ['strings', { comments: [SLASH, BLOCK], strings: [DQ_MULTI] }],
  ['xcconfig modulemap', { comments: [SLASH] }],
  ['zig', { comments: [SLASH], strings: [DQ], literals: [/\\\\.*/y, CHAR] }],
  ['php phtml', { ...php, type: 'php' }],
  ['rb rake gemspec ru cr podspec Gemfile Rakefile Podfile Fastfile Vagrantfile Brewfile', ruby],
  ['sh bash zsh ksh fish bats', shell],
  // Perl is too irregular to scan safely, so only full-line comments and POD.
  ['pl pm t', {
    comments: [HASH_LINE, /^=[a-z]\w*[\s\S]*?(?:^=cut\b.*|(?![\s\S]))/my],
    heredoc: {
      open: /<<~?(["']?)([A-Za-z_]\w*)\1/y,
      end: (m) => new RegExp(`^[ \\t]*${m[2]}$`, 'm'),
    },
  }],
  ['ps1 psm1 psd1', {
    comments: [/<#[\s\S]*?#>/y, HASH], wordStart: true, literals: [/`[\s\S]/y],
    strings: [
      { open: /@"[ \t]*(?=\n)/y, close: '\n"@', multi: true },
      { open: /@'[ \t]*(?=\n)/y, close: "\n'@", multi: true },
      { ...withInterp(DQ_MULTI, '$(', ')'), esc: '`', double: true },
      { ...SQ_MULTI, esc: null, double: true },
    ],
  }],
  ['bat cmd', { comments: [/^[ \t]*(?:::|@?rem\b).*/imy] }],
  ['sql psql mysql pgsql', {
    // Optimizer hints and MySQL version comments are executed, so they stay.
    comments: [DASH, /\/\*(?![!+])[\s\S]*?\*\//y],
    strings: ["'", '"', '`'].map((q) => ({ open: new RegExp(q, 'y'), close: q, double: true, multi: true })),
  }],
  ['lua luau', {
    comments: [/--\[(=*)\[[\s\S]*?\]\1\]/y, DASH],
    strings: [DQ, SQ], literals: [/\[(=*)\[[\s\S]*?\]\1\]/y],
  }],
  ['hs elm purs', {
    comments: [/--+(?![-!#$%&*+./<=>?@\\^|~:]).*/y], nested: ['{-', '-}'],
    strings: [DQ_MULTI], literals: [/\{-#[\s\S]*?#-\}/y, CHAR], word: /[\w']+/y,
  }],
  ['ml mli', { nested: ['(*', '*)'], strings: [DQ_MULTI], literals: [/\(\*\)/y, CHAR] }],
  ['fs fsi fsx', {
    comments: [SLASH], nested: ['(*', '*)'], literals: [/\(\*\)/y, CHAR],
    strings: [TRIPLE_RAW, { open: /@"/y, close: '"', double: true, multi: true }, DQ_MULTI],
  }],
  ['ex exs', {
    comments: [HASH],
    strings: [withInterp(TRIPLE_DQ, '#{', '}'), TRIPLE_SQ, withInterp(DQ_MULTI, '#{', '}'), SQ_MULTI],
    literals: [
      /\?\\?["'#]/y,
      /~[a-zA-Z]+(?:\/(?:\\.|[^\\/])*\/|\|(?:\\.|[^\\|])*\||\((?:\\.|[^\\)])*\)|\[(?:\\.|[^\\\]])*\]|\{(?:\\.|[^\\}])*\})/y,
    ],
  }],
  ['erl hrl', { comments: [/%.*/y], strings: [DQ_MULTI, SQ], literals: [/\$\\?./y] }],
  ['jl', { comments: [HASH], nested: ['#=', '=#'], strings: [TRIPLE_DQ, DQ_MULTI], literals: [CHAR] }],
  ['r', { comments: [HASH], strings: [DQ_MULTI, SQ_MULTI, BACKTICK_RAW] }],
  ['nim nims', { comments: [HASH], nested: ['#[', ']#'], strings: [TRIPLE_RAW, DQ], literals: [CHAR] }],
  ['coffee', { comments: [/###(?!#)[\s\S]*?###/y, HASH], strings: [TRIPLE_DQ, TRIPLE_SQ, DQ_MULTI, SQ_MULTI], regex: true }],
  ['clj cljs cljc edn lisp lsp scm rkt el', lisp],
  ['tf tfvars hcl', {
    comments: [HASH, SLASH, BLOCK], strings: [withInterp(DQ, '${', '}')],
    heredoc: { open: /<<-?([A-Za-z_]\w*)()/y, end: (m) => new RegExp(`^[ \\t]*${m[1]}$`, 'm') },
  }],
  ['nix', { comments: [HASH, BLOCK], strings: [DQ_MULTI], literals: [/''[\s\S]*?''(?![$'\\])/y] }],
  ['vb vbs bas', { comments: [/'.*/y], strings: [{ open: /"/y, close: '"', double: true }] }],
  ['adb ads vhd vhdl', { comments: [DASH], strings: [DQ], literals: [CHAR] }],
  ['tex sty bib', { comments: [/%.*/y], literals: [/\\[\s\S]/y] }],
  ['toml', { comments: [HASH], strings: [TRIPLE_DQ, { ...TRIPLE_SQ, esc: null }, DQ, { ...SQ, esc: null }] }],
  ['graphql gql', { comments: [HASH], strings: [TRIPLE_DQ, DQ] }],
  ['cmake CMakeLists.txt', { comments: [/#\[(=*)\[[\s\S]*?\]\1\]/y, HASH], strings: [DQ_MULTI], literals: [/\\./y] }],
  ['mk mak Makefile GNUmakefile', { comments: [HASH], wordStart: true, literals: [/\\./y], strings: [DQ, SQ] }],
  ['dockerfile Containerfile', { ...hashLines, heredoc: shell.heredoc }],
  ['ini cfg conf properties editorconfig service spec', iniLines],
  ['env example sample template gitignore dockerignore npmignore requirements.txt robots.txt Procfile pro pri kv', hashLines],
  ['yml yaml', yaml],
  ['html htm xhtml vue svelte astro ejs erb hbs handlebars mustache njk jinja jinja2 j2 twig cshtml razor jsp', html],
  ['xml xsl xslt xsd svg xaml csproj fsproj vbproj props targets plist resx storyboard xib entitlements stringsdict xcprivacy', { type: 'xml' }],
];

const BY_NAME = new Map(LANGUAGES.flatMap(([names, lang]) =>
  names.toLowerCase().split(' ').map((name) => [name, lang])));

// Plain documents and data: nothing to strip, and nothing to warn about.
const NO_COMMENTS = new Set(['md', 'mdx', 'markdown', 'rst', 'adoc', 'txt', 'csv', 'tsv', 'ipynb', 'license']);

const SHEBANGS = [
  [/\b(?:ba|z|k|da|fi)?sh\b/, shell], [/\bpython/, python], [/\b(?:node|deno|bun)\b/, js],
  [/\bruby\b/, ruby], [/\bphp\b/, { ...php, type: 'php' }], [/\bperl\b/, hashLines],
];

/** Returns a language, 'none' for plain documents, or null if unknown. */
export function detectLanguage(fileName, src) {
  const name = fileName.toLowerCase();
  const ext = name.slice(name.lastIndexOf('.') + 1);
  if (BY_NAME.has(name)) return BY_NAME.get(name);
  if (/^(dockerfile|containerfile)\./.test(name)) return BY_NAME.get('dockerfile');
  if (BY_NAME.has(ext)) return BY_NAME.get(ext);
  if (NO_COMMENTS.has(ext)) return 'none';
  const shebang = /^#!.*/.exec(src)?.[0];
  return (shebang && SHEBANGS.find(([pattern]) => pattern.test(shebang))?.[1]) ?? null;
}

export { css, js, scss };
