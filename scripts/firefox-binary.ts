import { accessSync, constants, statSync } from 'node:fs';
import { delimiter, isAbsolute, join } from 'node:path';

function isExecutable(file: string): boolean {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

export function findFirefoxBinary(): string | undefined {
  const override = process.env.OPENTABS_FIREFOX_BINARY;
  if (override) return override;

  const pathDirs = (process.env.PATH ?? '').split(delimiter).filter(isAbsolute);
  if (process.platform === 'linux') {
    return ['zen-browser', 'zen', 'firefox']
      .flatMap((name) => pathDirs.map((dir) => join(dir, name)))
      .find(isExecutable);
  }

  if (process.platform === 'win32') {
    const installDirs = [
      process.env.LOCALAPPDATA,
      process.env.ProgramW6432,
      process.env.ProgramFiles,
      process.env['ProgramFiles(x86)'],
    ].filter((dir): dir is string => Boolean(dir && isAbsolute(dir)));

    return [
      ...pathDirs.map((dir) => join(dir, 'zen.exe')),
      ...installDirs.map((dir) => join(dir, 'Zen Browser', 'zen.exe')),
      ...pathDirs.map((dir) => join(dir, 'firefox.exe')),
      ...installDirs.map((dir) => join(dir, 'Mozilla Firefox', 'firefox.exe')),
    ].find(isExecutable);
  }

  // Let web-ext apply its own platform lookup when no explicit binary is found.
  return undefined;
}
