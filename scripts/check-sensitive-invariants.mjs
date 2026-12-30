#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Linter } from 'eslint';
import * as tsParser from '@typescript-eslint/parser';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function stripCommentsAndStrings(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\r\n]*/g, ' ')
    .replace(/(['"`])(?:\\.|(?!\1)[^\\\r\n])*\1/g, '""');
}

function collectSourceFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectSourceFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      out.push(full);
    }
  }
  return out;
}

// @decision DR-001 @decision DR-002
function checkPrototypeAndSyntaxInvariants() {
  const failures = [];
  const BRIDGE_CAPABLE_PACKAGES = new Set(['core', 'async', 'parallel']);
  const packagesDir = path.join(ROOT_DIR, 'packages');
  for (const pkgName of fs.readdirSync(packagesDir)) {
    const srcDir = path.join(packagesDir, pkgName, 'src');
    for (const file of collectSourceFiles(srcDir)) {
      const rel = path.relative(ROOT_DIR, file).replaceAll('\\', '/');
      const raw = fs.readFileSync(file, 'utf8');
      const cleaned = stripCommentsAndStrings(raw);
      const isBridgeFile = /(?:^|\/)(?:bridge[^/]*|register)\.ts$/i.test(rel);
      const allowsBridge = BRIDGE_CAPABLE_PACKAGES.has(pkgName);

      if (isBridgeFile && !allowsBridge) {
        failures.push(`${rel}: @nodelinq/${pkgName} must stay 100% bridge-free (no bridge/register files allowed)`);
      }

      if (!isBridgeFile) {
        if (/\b(?:Array|String|Object|Map|Set|Uint8Array|Int32Array|Float64Array)\.prototype\s*(?:\[|\.)/.test(cleaned)) {
          failures.push(`${rel}: built-in prototype access/mutation is forbidden outside ./bridge* or ./register`);
        }
        if (/defineProperty\s*\(\s*(?:Array|String|Object|Map|Set)\.prototype/.test(cleaned)) {
          failures.push(`${rel}: Object.defineProperty on built-in prototype is forbidden outside ./bridge*`);
        }
      } else {
        if (/Symbol\.(?:iterator|species)|\.prototype\.constructor\b/.test(cleaned)) {
          failures.push(`${rel}: V8 protector hazard (must never redefine Symbol.iterator, Symbol.species, or constructor)`);
        }
      }

      if (/^\s*(?:export\s+)?(?:const\s+)?enum\s+[A-Za-z_]/m.test(cleaned)) {
        failures.push(`${rel}: TypeScript enum violates erasableSyntaxOnly`);
      }
      if (/^\s*(?:export\s+)?namespace\s+[A-Za-z_]/m.test(cleaned)) {
        failures.push(`${rel}: TypeScript namespace violates erasableSyntaxOnly`);
      }
      const withoutProxyNullTarget = cleaned.replace(/\bnew\s+Proxy\s*\(\s*Object\.create\s*\(\s*null\s*\)/g, 'new Proxy({}');
      if (/\bObject\.create\s*\(\s*null\s*\)|__proto__\s*:/.test(withoutProxyNullTarget)) {
        failures.push(`${rel}: null-prototype dictionaries are forbidden on hot paths (preserve V8 Hidden Classes)`);
      }
      if (/^\s*(?:await\s+)?using\s+[A-Za-z_$[{]/m.test(cleaned)) {
        failures.push(`${rel}: explicit "using" syntax is forbidden in package sources (keep zero __addDisposableResource downlevel emit)`);
      }
    }
  }

  for (const file of collectSourceFiles(path.join(ROOT_DIR, 'samples', 'studio', 'src'))) {
    const rel = path.relative(ROOT_DIR, file).replaceAll('\\', '/');
    const cleaned = stripCommentsAndStrings(fs.readFileSync(file, 'utf8'));
    if (/^\s*(?:export\s+)?(?:const\s+)?enum\s+[A-Za-z_]/m.test(cleaned)) {
      failures.push(`${rel}: TypeScript enum violates erasableSyntaxOnly`);
    }
    if (/innerHTML|outerHTML|insertAdjacentHTML|setHTMLUnsafe/.test(cleaned)) {
      failures.push(`${rel}: unsafe HTML sink detected in UI source`);
    }
  }

  return failures;
}

function checkPackageIsolation() {
  const failures = [];
  const packagesDir = path.join(ROOT_DIR, 'packages');
  for (const pkgName of fs.readdirSync(packagesDir)) {
    const pkgPath = path.join(packagesDir, pkgName, 'package.json');
    if (!fs.existsSync(pkgPath)) continue;
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const rel = path.relative(ROOT_DIR, pkgPath).replaceAll('\\', '/');
    const deps = Object.keys(pkg.dependencies ?? {});

    if ((pkgName === 'core' || pkgName === 'eslint-plugin') && deps.length > 0) {
      failures.push(`${rel}: @nodelinq/${pkgName} must have 0 runtime dependencies (found: ${deps.join(', ')})`);
    }
    if (pkgName === 'grid') {
      if (deps.some((d) => d !== '@nodelinq/core')) {
        failures.push(`${rel}: @nodelinq/grid must remain framework-agnostic (only @nodelinq/core allowed; found: ${deps.join(', ')})`);
      }
      const exportKeys = Object.keys(pkg.exports ?? {});
      if (exportKeys.some((k) => /bridge|register/i.test(k))) {
        failures.push(`${rel}: @nodelinq/grid must remain bridge-free (no ./bridge or ./register exports allowed)`);
      }
    }
    if (pkg.scripts && Object.keys(pkg.scripts).length > 0) {
      failures.push(`${rel}: publishable package.json must not contain dead dev scripts`);
    }
    const forbiddenFiles = ['src', 'src/', 'tests', 'tests/', 'type-tests', 'type-tests/', 'docs', 'docs/'];
    const files = Array.isArray(pkg.files) ? pkg.files : [];
    for (const f of files) {
      if (forbiddenFiles.includes(f)) {
        failures.push(`${rel}: package "files" must not include "${f}"`);
      }
    }
  }
  return failures;
}

async function checkGridEslintDogfood() {
  const failures = [];
  const distPlugin = path.join(ROOT_DIR, 'packages', 'eslint-plugin', 'dist', 'index.js');
  if (!fs.existsSync(distPlugin)) {
    return ['packages/eslint-plugin/dist/index.js not built; run npm run build first.'];
  }
  const mod = await import(pathToFileURL(distPlugin).href);
  const plugin = mod.default;
  const linter = new Linter();

  const targets = [
    ...collectSourceFiles(path.join(ROOT_DIR, 'packages', 'grid', 'src')),
    ...collectSourceFiles(path.join(ROOT_DIR, 'samples', 'studio', 'src', 'grid')),
    path.join(ROOT_DIR, 'samples', 'studio', 'src', 'tabs', 'GridTab.tsx'),
    path.join(ROOT_DIR, 'samples', 'studio', 'src', 'tabs', 'LiveTab.tsx'),
  ].filter((f) => fs.existsSync(f));

  const gridConfig = plugin.configs.grid;
  const flatConfigs = [
    ...(Array.isArray(gridConfig) ? gridConfig : [gridConfig]),
    {
      files: ['**/*.ts', '**/*.tsx'],
      languageOptions: {
        parser: tsParser,
        parserOptions: {
          ecmaVersion: 'latest',
          sourceType: 'module',
          ecmaFeatures: { jsx: true },
        },
      },
    },
  ];

  for (const file of targets) {
    const code = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT_DIR, file).replaceAll('\\', '/');
    const msgs = linter.verify(code, flatConfigs, file);
    for (const m of msgs) {
      if (m.severity === 2) {
        failures.push(`${rel}:${String(m.line)}:${String(m.column)} [${m.ruleId ?? 'eslint'}] ${m.message}`);
      }
    }
  }

  return failures;
}

async function main() {
  const failures = [
    ...checkPrototypeAndSyntaxInvariants(),
    ...checkPackageIsolation(),
    ...(await checkGridEslintDogfood()),
  ];

  if (failures.length > 0) {
    console.error('[FAIL] Sensitive invariant check failed:');
    for (const err of failures) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log('[PASS] Sensitive invariants OK (0 prototype/V8 leaks, erasableSyntaxOnly clean, package deps isolated, @nodelinq/eslint-plugin grid rules clean).');
}

await main();
