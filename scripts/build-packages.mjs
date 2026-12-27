import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TSC_CLI = join(ROOT_DIR, 'node_modules', 'typescript', 'bin', 'tsc');

/** Topological build order ensuring @nodelinq/core builds before dependents. */
export const PACKAGES = ['core', 'eslint-plugin', 'async', 'parallel', 'live', 'queryable', 'grid'];

/** Recursively copy hand-authored ambient `.d.ts` files from `src/` into `dist/`. */
export function copyAmbientDeclarations(srcDir, distDir) {
  if (!existsSync(srcDir)) {
    return;
  }
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = join(srcDir, entry.name);
    const dstPath = join(distDir, entry.name);
    if (entry.isDirectory()) {
      copyAmbientDeclarations(srcPath, dstPath);
    } else if (entry.isFile() && entry.name.endsWith('.d.ts')) {
      mkdirSync(dirname(dstPath), { recursive: true });
      copyFileSync(srcPath, dstPath);
    }
  }
}

/** Clean, compile, and copy ambient declarations + LICENSE for one workspace package. */
export function buildPackage(pkgName) {
  const pkgDir = join(ROOT_DIR, 'packages', pkgName);
  const distDir = join(pkgDir, 'dist');
  rmSync(distDir, { recursive: true, force: true });
  execFileSync(process.execPath, [TSC_CLI, '-p', join(pkgDir, 'tsconfig.build.json')], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });
  copyAmbientDeclarations(join(pkgDir, 'src'), distDir);
  const rootLicense = join(ROOT_DIR, 'LICENSE');
  if (existsSync(rootLicense)) {
    copyFileSync(rootLicense, join(pkgDir, 'LICENSE'));
  }
}

/** Build all workspace packages in topological order. */
export function main() {
  for (const pkg of PACKAGES) {
    buildPackage(pkg);
  }
}

main();
