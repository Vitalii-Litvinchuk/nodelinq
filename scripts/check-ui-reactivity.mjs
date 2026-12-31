#!/usr/bin/env node
/**
 * Project-local Solid 2.0 & UI reactivity/safety guard for NodeLINQ apps & samples.
 * Runs via `npm run check:ui`, `.githooks/pre-commit`, and `.githooks/pre-push`.
 *
 * Checks:
 * 1. solid-cleanup-in-forbidden-scope — onCleanup() inside onSettled() / createTrackedEffect()
 * 2. solid-effect-cleanup-leak — fetch / EventSource / WebSocket / addEventListener in onSettled() without returned cleanup
 * 3. solid-unkeyed-for-dynamic-list — dynamic <For each={...}> without `keyed`
 * 4. solid-uncommitted-input-value — controlled <input>/<textarea> without onInput or <select> without onChange
 * 5. solid-missing-error-boundary — App.tsx / App.jsx missing <Errored> / <ErrorBoundary>
 * 6. solid-unsafe-dom-sink — innerHTML/outerHTML/insertAdjacentHTML/dangerouslySetInnerHTML/setHTMLUnsafe outside literals
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_SCAN_ROOTS = ['apps/clearflow/web/src', 'apps/clearflow/server', 'apps/clearflow/cli', 'samples/studio/src'];

function isCodeFileForUiSensors(filePath) {
  const lower = filePath.toLowerCase();
  if (!/\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(lower)) return false;
  if (lower.endsWith('.d.ts') || lower.includes('.test.') || lower.includes('.spec.')) return false;
  return true;
}

function isSolidSource(content) {
  return /from\s+['"](?:solid-js|@solidjs\/web|@solidjs\/signals)['"]/.test(content);
}

function isRegexStartContext(stripped) {
  const trimmed = stripped.trimEnd();
  if (trimmed === '') return true;
  const last = trimmed[trimmed.length - 1] ?? '';
  if ('(,;:!?=&|{[+-*%~^'.includes(last)) return true;
  return /(?:^|[^\w$])(?:return|throw|case|yield|await|typeof|void|delete|in|of|new)$/.test(trimmed);
}

function skipQuotedLiteral(src, start, quote) {
  let idx = start + 1;
  while (idx < src.length) {
    const ch = src[idx];
    if (ch === '\\') {
      idx += 2;
      continue;
    }
    if (ch === quote) return idx + 1;
    idx += 1;
  }
  return src.length;
}

function skipRegexLiteral(src, start) {
  let idx = start + 1;
  let inClass = false;
  while (idx < src.length) {
    const ch = src[idx];
    if (ch === '\\') {
      idx += 2;
      continue;
    }
    if (ch === '[') inClass = true;
    else if (ch === ']') inClass = false;
    else if (ch === '/' && !inClass) return idx + 1;
    else if (ch === '\n') return start + 1;
    idx += 1;
  }
  return src.length;
}

function stripCommentsAndLiterals(src) {
  let out = '';
  let idx = 0;
  while (idx < src.length) {
    const ch = src[idx] ?? '';
    const next = src[idx + 1] ?? '';
    if (ch === '/' && next === '/') {
      const nl = src.indexOf('\n', idx + 2);
      idx = nl === -1 ? src.length : nl;
      out += '\n';
    } else if (ch === '/' && next === '*') {
      const end = src.indexOf('*/', idx + 2);
      idx = end === -1 ? src.length : end + 2;
      out += ' ';
    } else if (ch === "'" || ch === '"' || ch === '`') {
      idx = skipQuotedLiteral(src, idx, ch);
      out += ' ';
    } else if (ch === '/' && next !== '>' && next !== ' ' && next !== '\t' && isRegexStartContext(out)) {
      idx = skipRegexLiteral(src, idx);
      out += ' ';
    } else {
      out += ch;
      idx += 1;
    }
  }
  return out;
}

function extractBraceBlock(src, openIdx) {
  let depth = 0;
  for (let i = openIdx; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return src.slice(openIdx, i + 1);
    }
  }
  return src.slice(openIdx);
}

function extractCallBodies(sanitized, fnPattern) {
  const bodies = [];
  const matcher = new RegExp(fnPattern.source, 'g');
  let match = matcher.exec(sanitized);
  while (match !== null) {
    const braceIdx = sanitized.indexOf('{', match.index + match[0].length);
    const semiIdx = sanitized.indexOf(';', match.index + match[0].length);
    if (braceIdx !== -1 && (semiIdx === -1 || braceIdx < semiIdx)) {
      bodies.push(extractBraceBlock(sanitized, braceIdx));
    }
    match = matcher.exec(sanitized);
  }
  return bodies;
}

function extractJsxOpeningTags(src, tagName) {
  const tags = [];
  const re = new RegExp(`<${tagName}(?=[\\s/>])`, 'g');
  let match = re.exec(src);
  while (match !== null) {
    let braceDepth = 0;
    let i = match.index + tagName.length + 1;
    while (i < src.length) {
      const ch = src[i] ?? '';
      if (ch === "'" || ch === '"' || ch === '`') {
        i = skipQuotedLiteral(src, i, ch);
        continue;
      }
      if (ch === '{') braceDepth += 1;
      else if (ch === '}' && braceDepth > 0) braceDepth -= 1;
      else if (ch === '>' && braceDepth === 0) {
        tags.push(src.slice(match.index, i + 1));
        break;
      }
      i += 1;
    }
    match = re.exec(src);
  }
  return tags;
}

function isDynamicForEachExpr(expr) {
  const trimmed = expr.trim();
  if (/^[A-Z0-9_]+$/.test(trimmed)) return false;
  return /Object\.(?:entries|keys|values)\s*\(|\.(?:map|filter|slice|flatMap)\s*\(|\(\s*\)|\bprops\./.test(trimmed);
}

function checkControlledControlTag(relPath, tag, isSelect) {
  if (!/\bvalue\s*=/.test(tag) || /\bdefaultValue\s*=/.test(tag)) return null;
  if (/\b(?:disabled|readOnly|readonly)\b/.test(tag)) return null;
  if (!isSelect && /type\s*=\s*['"]hidden['"]/i.test(tag)) return null;
  const handlerRe = isSelect ? /\bon[Cc]hange\s*=/ : /\bon[Ii]nput\s*=/;
  if (handlerRe.test(tag)) return null;
  return {
    rule: 'solid-uncommitted-input-value',
    file: relPath,
    message: isSelect
      ? 'Controlled <select value={...}> lacks onChange handler'
      : 'Controlled <input>/<textarea> value={...} lacks synchronous onInput handler (user input overwritten)',
  };
}

export function scanFileContent(relPath, content) {
  if (!isCodeFileForUiSensors(relPath)) return [];
  const sanitized = stripCommentsAndLiterals(content);
  const findings = [];

  if (/\.(?:innerHTML|outerHTML)\s*=|\binsertAdjacentHTML\s*\(|\bdangerouslySetInnerHTML\b|\bsetHTMLUnsafe\s*\(/.test(sanitized)) {
    findings.push({
      rule: 'solid-unsafe-dom-sink',
      file: relPath,
      message: 'Unsafe DOM HTML injection sink detected outside comments/literals',
    });
  }

  if (!isSolidSource(content)) return findings;

  for (const body of extractCallBodies(sanitized, /\b(?:onSettled|createTrackedEffect)\s*\(/)) {
    if (/\bonCleanup\s*\(/.test(body)) {
      findings.push({
        rule: 'solid-cleanup-in-forbidden-scope',
        file: relPath,
        message: 'onCleanup() called inside onSettled() or createTrackedEffect() (halts Solid 2.0 reactivity)',
      });
    }
  }

  const resourcePattern = /\b(?:fetch|fetch\w*Api)\s*\(|\bnew\s+(?:EventSource|WebSocket)\s*\(|\baddEventListener\s*\(/;
  for (const body of extractCallBodies(sanitized, /\bonSettled\s*\(/)) {
    if (resourcePattern.test(body) && !/\breturn\b/.test(body)) {
      findings.push({
        rule: 'solid-effect-cleanup-leak',
        file: relPath,
        message: 'onSettled() opens an async/event resource without returning a cleanup function',
      });
    }
  }

  for (const tag of extractJsxOpeningTags(content, 'For')) {
    if (/\bkeyed\b/.test(tag)) continue;
    const eachStart = tag.indexOf('each={');
    if (eachStart === -1) continue;
    const exprBlock = extractBraceBlock(tag, eachStart + 5);
    if (isDynamicForEachExpr(exprBlock.slice(1, -1))) {
      findings.push({
        rule: 'solid-unkeyed-for-dynamic-list',
        file: relPath,
        message: 'Dynamic <For> list lacks a `keyed` identity selector (causes row DOM/focus teardown on updates)',
      });
    }
  }

  for (const tag of [...extractJsxOpeningTags(content, 'input'), ...extractJsxOpeningTags(content, 'textarea')]) {
    const hit = checkControlledControlTag(relPath, tag, false);
    if (hit !== null) findings.push(hit);
  }
  for (const tag of extractJsxOpeningTags(content, 'select')) {
    const hit = checkControlledControlTag(relPath, tag, true);
    if (hit !== null) findings.push(hit);
  }

  const norm = relPath.replaceAll('\\', '/');
  if (/(?:^|\/)App\.(?:tsx|jsx)$/i.test(norm) && !/<(?:Errored|ErrorBoundary)\b/.test(content)) {
    findings.push({
      rule: 'solid-missing-error-boundary',
      file: relPath,
      message: 'Root App component lacks an <Errored> / <ErrorBoundary> recovery boundary',
    });
  }

  return findings;
}

function collectFiles(targetPath, out = []) {
  if (!fs.existsSync(targetPath)) return out;
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) {
    out.push(targetPath);
    return out;
  }
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'web/dist' || entry.name.startsWith('.')) {
      continue;
    }
    collectFiles(path.join(targetPath, entry.name), out);
  }
  return out;
}

function runCli() {
  const args = process.argv.slice(2);
  const targets = args.length > 0 ? args : DEFAULT_SCAN_ROOTS;
  const files = [];
  for (const t of targets) {
    collectFiles(path.resolve(ROOT_DIR, t), files);
  }

  const allFindings = [];
  for (const abs of files) {
    const rel = path.relative(ROOT_DIR, abs).replaceAll('\\', '/');
    if (!isCodeFileForUiSensors(rel)) continue;
    allFindings.push(...scanFileContent(rel, fs.readFileSync(abs, 'utf8')));
  }

  if (allFindings.length > 0) {
    console.error(`[check:ui] FAILED (${allFindings.length} issue(s) found):`);
    for (const f of allFindings) {
      console.error(`  - ${f.file} [${f.rule}]: ${f.message}`);
    }
    process.exit(1);
  }

  console.log(`[check:ui] PASS (${files.filter((f) => isCodeFileForUiSensors(f)).length} files scanned, 0 issues)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli();
}
