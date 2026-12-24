/**
 * Workspace consistency guard (run by `.githooks/pre-commit`, `.githooks/pre-push`, CI, and `npm run check:workspace`).
 *
 * Enforces two invariants:
 * 1. Uniform version parity across root `package.json`, all `packages/*\/package.json`,
 *    internal `@nodelinq/*` dependencies, runtime version constants, `README.md`, and `SECURITY.md`.
 * 2. Complete root/monorepo registration whenever a new workspace package is added under `packages/*`,
 *    plus tarball hygiene (`no postinstall`, no dev `scripts`, `types` first in `exports`, clean `"files"`).
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGES_DIR = join(ROOT_DIR, 'packages');
const FORBIDDEN_FILES = new Set(['docs', 'src', 'tests', 'type-tests', 'samples', 'scripts']);
const DEP_SECTIONS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];
const VERSION_CONSTANTS = [
  'packages/core/src/config/linq.config.ts',
  'packages/async/src/config.ts',
  'packages/eslint-plugin/src/index.ts',
];

function readText(relPath) {
  return readFileSync(join(ROOT_DIR, relPath), 'utf8');
}

function readJson(relPath) {
  return JSON.parse(readText(relPath));
}

function discoverPackages() {
  return readdirSync(PACKAGES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(PACKAGES_DIR, entry.name, 'package.json')))
    .map((entry) => {
      const dir = entry.name;
      const manifest = readJson(`packages/${dir}/package.json`);
      return { dir, name: manifest.name, manifest };
    })
    .sort((a, b) => a.dir.localeCompare(b.dir));
}

function checkVersionParity(rootVersion, packages, errors) {
  const internalNames = new Set(packages.map((p) => p.name));
  const majorMinorMatch = /^(\d+\.\d+)\./.exec(rootVersion);
  const expectedBranch = majorMinorMatch ? `${majorMinorMatch[1]}.x` : rootVersion;

  for (const pkg of packages) {
    if (pkg.manifest.version !== rootVersion) {
      errors.push(
        `Version mismatch in packages/${pkg.dir}/package.json: expected "${rootVersion}" (matching root package.json), found "${String(pkg.manifest.version)}".`,
      );
    }
    for (const section of DEP_SECTIONS) {
      const deps = pkg.manifest[section];
      if (typeof deps !== 'object' || deps === null) {
        continue;
      }
      for (const [depName, depVersion] of Object.entries(deps)) {
        if (internalNames.has(depName) && depVersion !== rootVersion) {
          errors.push(
            `Internal dependency mismatch in packages/${pkg.dir}/package.json (${section}.${depName}): expected "${rootVersion}", found "${String(depVersion)}".`,
          );
        }
      }
    }
  }

  for (const relPath of VERSION_CONSTANTS) {
    if (!existsSync(join(ROOT_DIR, relPath))) {
      continue;
    }
    const content = readText(relPath);
    const match = /\bversion:\s*['"]([^'"]+)['"]/.exec(content);
    if (!match) {
      errors.push(`Could not find runtime version constant in ${relPath}.`);
    } else if (match[1] !== rootVersion) {
      errors.push(
        `Runtime version constant mismatch in ${relPath}: expected "${rootVersion}", found "${match[1]}".`,
      );
    }
  }

  const readme = readText('README.md');
  for (const pkg of packages) {
    const rowPattern = new RegExp(`\\[\\\`${pkg.name.replace('/', '\\/')}\\\`\\]\\(\\.\\/packages\\/${pkg.dir}\\)\\s*\\|\\s*\\\`([^\\\`]+)\\\``);
    const rowMatch = rowPattern.exec(readme);
    if (!rowMatch) {
      errors.push(`README.md package table is missing a version row for ${pkg.name} (./packages/${pkg.dir}).`);
    } else if (rowMatch[1] !== rootVersion) {
      errors.push(
        `README.md version mismatch for ${pkg.name}: expected "${rootVersion}", found "${rowMatch[1]}".`,
      );
    }
  }

  const security = readText('SECURITY.md');
  if (!security.includes(`\`${expectedBranch}\``)) {
    errors.push(`SECURITY.md Supported Versions table must include \`${expectedBranch}\`.`);
  }
}

function checkPackageRegistration(rootPkg, packages, errors) {
  const buildScript = readText('scripts/build-packages.mjs');
  const verifyScript = readText('scripts/verify-tarballs.mjs');
  const releaseWorkflow = readText('.github/workflows/release.yml');
  const readme = readText('README.md');
  const llmsTxt = readText('llms.txt');
  const agentsMd = readText('AGENTS.md');
  const context7 = readJson('context7.json');
  const context7Folders = new Set(Array.isArray(context7.folders) ? context7.folders : []);

  const typecheckCmd = rootPkg.scripts?.typecheck ?? '';
  const testCmd = rootPkg.scripts?.test ?? '';

  const countMatch = /packs\.length,\s*(\d+)/.exec(verifyScript);
  if (!countMatch) {
    errors.push('scripts/verify-tarballs.mjs is missing the `assert.equal(packs.length, <N>, ...)` check.');
  } else if (Number(countMatch[1]) !== packages.length) {
    errors.push(
      `scripts/verify-tarballs.mjs expects ${countMatch[1]} packages, but packages/* contains ${String(packages.length)}.`,
    );
  }

  const tscProfiles = typecheckCmd.match(/\btsc\s+-p\b/g)?.length ?? 0;
  const agentsCountMatch = /Type-check all (\d+) `tsconfig` profiles/.exec(agentsMd);
  if (!agentsCountMatch) {
    errors.push('AGENTS.md is missing the `Type-check all <N> \\`tsconfig\\` profiles` line.');
  } else if (Number(agentsCountMatch[1]) !== tscProfiles) {
    errors.push(
      `AGENTS.md documents ${agentsCountMatch[1]} tsconfig profiles, but package.json scripts.typecheck runs ${String(tscProfiles)}.`,
    );
  }

  for (const pkg of packages) {
    const dirToken = `packages/${pkg.dir}`;
    if (!new RegExp(`['"]${pkg.dir}['"]`).test(buildScript)) {
      errors.push(`scripts/build-packages.mjs PACKAGES array is missing "${pkg.dir}".`);
    }
    if (!verifyScript.includes(pkg.name)) {
      errors.push(`scripts/verify-tarballs.mjs smoke test does not reference "${pkg.name}".`);
    }
    if (!new RegExp(`\\bpackages/${pkg.dir}\\b`).test(releaseWorkflow)) {
      errors.push(`.github/workflows/release.yml publish loop is missing "${dirToken}".`);
    }
    if (!typecheckCmd.includes(`${dirToken}/tsconfig.json`)) {
      errors.push(`package.json scripts.typecheck is missing "${dirToken}/tsconfig.json".`);
    }
    if (existsSync(join(PACKAGES_DIR, pkg.dir, 'tests')) && !testCmd.includes(`${dirToken}/tests/`)) {
      errors.push(`package.json scripts.test is missing tests from "${dirToken}/tests/".`);
    }
    if (!readme.includes(pkg.name) || !readme.includes(`./${dirToken}`)) {
      errors.push(`README.md must list "${pkg.name}" linking to "./${dirToken}".`);
    }
    if (!context7Folders.has(dirToken)) {
      errors.push(`context7.json "folders" is missing "${dirToken}".`);
    }
    if (!llmsTxt.includes(pkg.name) || !llmsTxt.includes(`./${dirToken}/README.md`)) {
      errors.push(`llms.txt must list "${pkg.name}" linking to "./${dirToken}/README.md".`);
    }
  }
}

function checkHygiene(rootPkg, packages, errors) {
  if (rootPkg.scripts?.postinstall) {
    errors.push('Root package.json must not define a "postinstall" script.');
  }
  for (const pkg of packages) {
    const m = pkg.manifest;
    if (m.scripts && Object.keys(m.scripts).length > 0) {
      errors.push(
        `packages/${pkg.dir}/package.json must not ship dev scripts (${Object.keys(m.scripts).join(', ')}). Move them to root package.json.`,
      );
    }
    if (Array.isArray(m.files)) {
      for (const entry of m.files) {
        const top = String(entry).replaceAll('\\', '/').replace(/^\.\//, '').split('/')[0];
        if (FORBIDDEN_FILES.has(top)) {
          errors.push(`packages/${pkg.dir}/package.json "files" must not include "${String(entry)}".`);
        }
      }
    }
    for (const [subpath, condition] of Object.entries(m.exports ?? {})) {
      if (typeof condition === 'object' && condition !== null && 'types' in condition) {
        if (Object.keys(condition)[0] !== 'types') {
          errors.push(
            `packages/${pkg.dir}/package.json exports["${subpath}"] must list "types" as the first condition.`,
          );
        }
      }
    }
  }
}

function main() {
  const rootPkg = readJson('package.json');
  const rootVersion = rootPkg.version;
  const packages = discoverPackages();
  const errors = [];

  if (typeof rootVersion !== 'string' || rootVersion.length === 0) {
    errors.push('Root package.json must define a non-empty "version".');
  } else {
    checkVersionParity(rootVersion, packages, errors);
  }
  checkPackageRegistration(rootPkg, packages, errors);
  checkHygiene(rootPkg, packages, errors);

  if (errors.length > 0) {
    console.error(`[FAIL] Workspace consistency check failed (${String(errors.length)} issue(s)):`);
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    console.error('');
    console.error('Fix the items above and re-run `npm run check:workspace`.');
    process.exit(1);
  }

  console.log(
    `[PASS] Workspace consistency OK (${String(packages.length)} packages @ ${rootVersion}, all root files & versions synced).`,
  );
}

main();
