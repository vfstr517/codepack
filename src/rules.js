// Never packed, and cannot be turned back on.
const SECRET_PATTERNS = [
  /^\.env(rc|\..+)?$/,
  /\.(pem|key|p12|pfx|jks|keystore|kdbx|ppk|p8|mobileprovision|tfstate|tfvars)$/,
  /\.tfstate\.backup$/,
  /^id_(rsa|dsa|ecdsa|ed25519)$/,
  /^\.(npmrc|netrc|pypirc|pgpass|htpasswd|git-credentials)$/,
  /^(credentials|secrets?)(\.(json|ya?ml|toml))?$/,
  /^service[-_]?account.*\.json$/,
  // Android and iOS: Firebase keys, app signing and local settings
  /^google-services\.json$/,
  /^googleservice-info.*\.plist$/,
  /^(local|key|keystore|signing)\.properties$/,
];
const SAFE_ENV = /^\.env\.(example|sample|template)$/;

export function isSecret(name) {
  const lower = name.toLowerCase();
  return !SAFE_ENV.test(lower) && SECRET_PATTERNS.some((p) => p.test(lower));
}

// Skipped with or without a .gitignore. A .codepackignore can re-include these.
export const ALWAYS_IGNORE = [
  // dependencies
  'node_modules/', 'bower_components/', '.venv/', '__pycache__/',
  // build output and caches
  'dist/', 'build/', 'out/', '.next/', '.nuxt/', '.svelte-kit/', '.turbo/',
  '.cache/', '.parcel-cache/', '.gradle/', 'coverage/',
  '*.min.js', '*.min.css', '*.map', '*.tsbuildinfo',
  // lock files
  '*.lock', '*.lockb', 'package-lock.json', 'npm-shrinkwrap.json',
  'pnpm-lock.yaml', 'go.sum',
  // editor, version control and OS clutter
  '.svn/', '.hg/', '.idea/', '.vs/', '.DS_Store', 'Thumbs.db',
  '.gitignore', '.gitattributes', '.codepackignore', 'codepack.txt',
  // SVG is text, but it is still just an image. Other binaries are detected by content.
  '*.svg',
];

// Added only when the project has no .gitignore.
export const FALLBACK_IGNORE = [
  'venv/', 'env/', 'vendor/', 'target/', 'obj/', 'tmp/', 'temp/', 'logs/',
  '.vscode/', '.pytest_cache/', '.mypy_cache/', '.tox/', '.terraform/',
  '*.log', '*.pyc', '*.class', '*.swp', '*.bak',
  '*.sqlite', '*.sqlite3', '*.db',
];
