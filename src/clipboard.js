import { spawnSync } from 'node:child_process';

/** Copies a UTF-8 text file to the clipboard. Returns true on success. */
export function copyFile(file, text) {
  if (process.platform === 'win32') {
    // clip.exe garbles non-English characters, so let PowerShell read the file.
    const command =
      '$ErrorActionPreference = "Stop"; Set-Clipboard -Value ' +
      '([IO.File]::ReadAllText($env:CODEPACK_FILE, [Text.Encoding]::UTF8))';
    const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
      env: { ...process.env, CODEPACK_FILE: file },
      stdio: 'ignore',
      windowsHide: true,
    });
    return result.status === 0;
  }
  const tools = process.platform === 'darwin'
    ? [['pbcopy']]
    : [['wl-copy'], ['xclip', '-selection', 'clipboard'], ['xsel', '--clipboard', '--input']];
  return tools.some(([command, ...args]) =>
    spawnSync(command, args, { input: text, stdio: ['pipe', 'ignore', 'ignore'] }).status === 0);
}
