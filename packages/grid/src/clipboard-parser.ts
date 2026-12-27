/**
 * Priority cascade Ctrl+V clipboard parser:
 * 1. JSON / NDJSON
 * 2. Google Sheets / Excel HTML tables via DOMParser (no script execution)
 * 3. RFC 4180 CSV / TSV FSM with BOM, sep=;, delimiter variance detection, multiline quotes
 * 4. Single value fallback
 */

import { GRID_DEFAULTS } from './config.ts';
import type { ClipboardPayloadInput, ParsedClipboardResult } from './contracts.ts';

export interface HtmlParserLike {
  parseFromString(
    html: string,
    type: 'text/html',
  ): {
    querySelector(selector: string): {
      querySelectorAll(selector: string): ArrayLike<{
        querySelectorAll(selector: string): ArrayLike<{
          textContent: string | null;
          getAttribute(name: string): string | null;
        }>;
      }>;
    } | null;
  };
}

function getDefaultHtmlParser(): HtmlParserLike | undefined {
  const g = globalThis as unknown as { readonly DOMParser?: new () => HtmlParserLike };
  return typeof g.DOMParser === 'function' ? new g.DOMParser() : undefined;
}

/** Auto-detect CSV/TSV delimiter across sample lines by lowest column-count variance. */
export function detectDelimiter(text: string): string {
  const candidates = ['\t', ',', ';', '|'];
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0).slice(0, GRID_DEFAULTS.clipboardHeaderSampleRows);
  if (lines.length === 0) return '\t';

  let bestDelim = '\t';
  let bestScore = -1;

  for (let c = 0; c < candidates.length; c++) {
    const delim = candidates[c]!;
    const counts: number[] = [];
    for (let i = 0; i < lines.length; i++) {
      let inQuotes = false;
      let count = 1;
      const line = lines[i]!;
      for (let j = 0; j < line.length; j++) {
        const ch = line[j]!;
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === delim && !inQuotes) count++;
      }
      counts.push(count);
    }
    const maxCount = Math.max(...counts);
    if (maxCount <= 1) continue;
    const mean = counts.reduce((a, b) => a + b, 0) / counts.length;
    const variance = counts.reduce((a, b) => a + (b - mean) * (b - mean), 0) / counts.length;
    const score = mean / (1 + variance);
    if (score > bestScore) {
      bestScore = score;
      bestDelim = delim;
    }
  }
  return bestDelim;
}

/** Zero-dependency RFC 4180 finite-state CSV/TSV parser supporting multiline quoted cells and BOM. */
export function parseDelimitedMatrix(rawText: string, explicitDelim?: string): {
  readonly delimiter: string;
  readonly matrix: string[][];
} {
  let text = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  let delimiter = explicitDelim;

  if (delimiter === undefined) {
    const sepMatch = /^sep=([^\r\n])\r?\n/i.exec(text);
    if (sepMatch !== null) {
      delimiter = sepMatch[1]!;
      text = text.slice(sepMatch[0].length);
    } else {
      delimiter = detectDelimiter(text);
    }
  }

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < text.length && text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (i + 1 < text.length && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  // Strip trailing empty line produced by trailing CRLF in Excel TSV.
  while (rows.length > 0) {
    const last = rows[rows.length - 1]!;
    if (last.length === 1 && last[0] === '') rows.pop();
    else break;
  }

  return { delimiter, matrix: rows };
}

function readSheetsValue(attr: string | null, fallbackText: string): string {
  if (!attr) return fallbackText;
  try {
    const parsed = JSON.parse(attr) as Record<string, unknown>;
    if (typeof parsed['2'] === 'string') return parsed['2'];
    if (typeof parsed['3'] === 'number') return String(parsed['3']);
    if (typeof parsed['4'] === 'number') return parsed['4'] === 1 ? 'true' : 'false';
  } catch {
    // Fall back to DOM textContent.
  }
  return fallbackText;
}

/** Extract a 2D matrix from Google Sheets / Excel HTML without running scripts. */
export function parseHtmlTable(
  html: string,
  parser: HtmlParserLike | undefined = getDefaultHtmlParser(),
): { readonly matrix: string[][]; readonly hasMergedCells: boolean; readonly isGoogleSheets: boolean } | null {
  if (parser === undefined) return null;
  const doc = parser.parseFromString(html, 'text/html');
  const table = doc.querySelector('table');
  if (table === null) return null;

  const isGoogleSheets = html.includes('data-sheets-value') || html.includes('google-sheets-html-origin');
  let hasMergedCells = false;
  const trs = table.querySelectorAll('tr');
  const matrix: string[][] = [];

  for (let r = 0; r < trs.length; r++) {
    const tr = trs[r]!;
    const tds = tr.querySelectorAll('td, th');
    const row: string[] = [];
    for (let c = 0; c < tds.length; c++) {
      const td = tds[c]!;
      const colspan = Number(td.getAttribute('colspan') ?? '1') || 1;
      const rowspan = Number(td.getAttribute('rowspan') ?? '1') || 1;
      if (colspan > 1 || rowspan > 1) hasMergedCells = true;
      const rawText = (td.textContent ?? '').replace(/\u00a0/g, ' ').trim();
      const val = isGoogleSheets ? readSheetsValue(td.getAttribute('data-sheets-value'), rawText) : rawText;
      row.push(val);
      for (let k = 1; k < colspan; k++) row.push('');
    }
    if (row.length > 0) matrix.push(row);
  }
  return matrix.length > 0 ? { matrix, hasMergedCells, isGoogleSheets } : null;
}

function tryParseJson(text: string): ParsedClipboardResult | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('[') && !trimmed.startsWith('{')) {
    return null;
  }
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    const records = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { data?: unknown }).data)
        ? ((parsed as { data: unknown[] }).data)
        : typeof parsed === 'object' && parsed !== null
          ? [parsed]
          : null;
    if (records !== null && records.length > 0 && typeof records[0] === 'object' && records[0] !== null) {
      return objectsToMatrix(records as Record<string, unknown>[], 'json');
    }
  } catch {
    // Try NDJSON line-by-line
    const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
    if (lines.length > 1) {
      const objects: Record<string, unknown>[] = [];
      for (let i = 0; i < lines.length; i++) {
        try {
          const item = JSON.parse(lines[i]!) as unknown;
          if (typeof item !== 'object' || item === null || Array.isArray(item)) return null;
          objects.push(item as Record<string, unknown>);
        } catch {
          return null;
        }
      }
      return objectsToMatrix(objects, 'ndjson');
    }
  }
  return null;
}

function objectsToMatrix(objects: readonly Record<string, unknown>[], format: 'json' | 'ndjson'): ParsedClipboardResult {
  const keySet = new Set<string>();
  for (let i = 0; i < objects.length; i++) {
    for (const k of Object.keys(objects[i]!)) keySet.add(k);
  }
  const headers = Array.from(keySet);
  const matrix: string[][] = [headers];
  for (let i = 0; i < objects.length; i++) {
    const obj = objects[i]!;
    matrix.push(headers.map((h) => (obj[h] === undefined || obj[h] === null ? '' : String(obj[h]))));
  }
  return {
    format,
    delimiter: null,
    matrix,
    hasMergedCells: false,
    hasExplicitHeaderGuess: true,
  };
}

/** Parse ClipboardEvent payloads through the deterministic priority cascade. */
export function parseClipboardPayload(
  payload: ClipboardPayloadInput,
  htmlParser?: HtmlParserLike,
): ParsedClipboardResult {
  const text = payload.text ?? '';
  const html = payload.html ?? '';

  const jsonResult = tryParseJson(text);
  if (jsonResult !== null) return jsonResult;

  if (html.includes('<table')) {
    const parsedHtml = parseHtmlTable(html, htmlParser);
    if (parsedHtml !== null) {
      // Fast-path plain Excel tables with no merged cells directly to TSV when plain text is present.
      if (!parsedHtml.isGoogleSheets && !parsedHtml.hasMergedCells && text.includes('\t')) {
        const tsv = parseDelimitedMatrix(text, '\t');
        return {
          format: 'tsv',
          delimiter: '\t',
          matrix: tsv.matrix,
          hasMergedCells: false,
          hasExplicitHeaderGuess: tsv.matrix.length > 1,
        };
      }
      return {
        format: parsedHtml.isGoogleSheets ? 'google-sheets-html' : 'excel-html',
        delimiter: null,
        matrix: parsedHtml.matrix,
        hasMergedCells: parsedHtml.hasMergedCells,
        hasExplicitHeaderGuess: parsedHtml.matrix.length > 1,
      };
    }
  }

  const trimmed = text.trim();
  const hasLineBreak = /[\r\n]/.test(trimmed);
  const hasDelimChar = /[\t,;|]/.test(trimmed);
  if (!hasLineBreak && !hasDelimChar) {
    return {
      format: 'single',
      delimiter: null,
      matrix: [[text]],
      hasMergedCells: false,
      hasExplicitHeaderGuess: false,
    };
  }

  const parsed = parseDelimitedMatrix(text);
  if (parsed.matrix.length === 1 && parsed.matrix[0]!.length === 1) {
    return {
      format: 'single',
      delimiter: null,
      matrix: parsed.matrix,
      hasMergedCells: false,
      hasExplicitHeaderGuess: false,
    };
  }

  return {
    format: parsed.delimiter === '\t' ? 'tsv' : 'csv',
    delimiter: parsed.delimiter,
    matrix: parsed.matrix,
    hasMergedCells: false,
    hasExplicitHeaderGuess: parsed.matrix.length > 1,
  };
}
