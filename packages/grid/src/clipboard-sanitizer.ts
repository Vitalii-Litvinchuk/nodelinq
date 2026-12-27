/**
 * Smart Ctrl+V sanitization, OWASP CWE-1236 formula injection audit, locale-aware numeric
 * parsing, header auto-mapping, and Standard Schema v1 validation.
 */

import { DANGEROUS_FORMULA_PREFIXES, GRID_MESSAGES } from './config.ts';
import type {
  ClipboardColumnMapping,
  ClipboardSanitizeIssue,
  ColumnDef,
  ColumnId,
  LocaleNumberMode,
  StandardSchemaV1,
  ValidatedClipboardImport,
} from './contracts.ts';

const SIGNED_NUMBER_REGEX = /^[-+]?\s*(?:[$€£₴]\s*)?\d+(?:[.,\s]\d{3})*(?:[.,]\d+)?$/;

/** Detect OWASP CWE-1236 formula prefixes on text values without flagging negative currency/numbers. */
export function detectFormulaInjection(rawValue: string): string | null {
  if (rawValue.length === 0) return null;
  const first = rawValue[0]!;
  if (!DANGEROUS_FORMULA_PREFIXES.has(first)) {
    return null;
  }
  // Allow valid signed numeric strings such as "-149.90" or "-$45.00".
  if ((first === '-' || first === '+') && SIGNED_NUMBER_REGEX.test(rawValue.trim())) {
    return null;
  }
  return first;
}

/** Neutralize dangerous formula prefixes when exporting text cells back to CSV/XLSX. */
export function neutralizeFormulaCell(rawValue: string): string {
  return detectFormulaInjection(rawValue) !== null ? `'${rawValue}` : rawValue;
}

/** Infer US vs EU/UA decimal separator convention from a column sample. */
export function inferColumnNumberLocale(samples: readonly string[]): 'us' | 'eu' {
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i]!.trim();
    const lastDot = s.lastIndexOf('.');
    const lastComma = s.lastIndexOf(',');
    if (lastDot !== -1 && lastComma !== -1) {
      return lastComma > lastDot ? 'eu' : 'us';
    }
    if (lastComma !== -1 && lastDot === -1) {
      const fractionalDigits = s.length - lastComma - 1;
      if (fractionalDigits >= 1 && fractionalDigits <= 2) {
        return 'eu';
      }
    }
  }
  return 'us';
}

/** Parse a localized number string without silently returning NaN. */
export function parseLocaleNumber(
  rawValue: string,
  locale: 'us' | 'eu',
): { readonly ok: true; readonly value: number } | { readonly ok: false; readonly message: string } {
  const cleaned = rawValue.trim().replace(/[$€£₴%\s\u00A0]/g, '');
  if (cleaned.length === 0) {
    return { ok: false, message: GRID_MESSAGES.invalidNumberValue(rawValue) };
  }
  const normalized =
    locale === 'eu'
      ? cleaned.replaceAll('.', '').replace(',', '.')
      : cleaned.replaceAll(',', '');
  if (!/^[-+]?\d+(?:\.\d+)?$/.test(normalized)) {
    return { ok: false, message: GRID_MESSAGES.invalidNumberValue(rawValue) };
  }
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) {
    return { ok: false, message: GRID_MESSAGES.invalidNumberValue(rawValue) };
  }
  return { ok: true, value: parsed };
}

function normalizeHeaderToken(text: string): string {
  return text.trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/** Match pasted matrix columns against grid ColumnDefs using exact, normalized, or synonym matches. */
export function detectHeaderAndMapColumns<TRow extends object>(
  matrix: readonly (readonly string[])[],
  columns: readonly ColumnDef<TRow>[],
): { readonly hasHeader: boolean; readonly mappings: readonly ClipboardColumnMapping[]; readonly dataRows: readonly (readonly string[])[] } {
  if (matrix.length === 0) {
    return { hasHeader: false, mappings: [], dataRows: [] };
  }
  const firstRow = matrix[0]!;
  const lookup = new Map<string, ColumnId>();
  for (let i = 0; i < columns.length; i++) {
    const col = columns[i]!;
    lookup.set(normalizeHeaderToken(col.id), col.id);
    lookup.set(normalizeHeaderToken(col.label), col.id);
    if (col.synonyms !== undefined) {
      for (let j = 0; j < col.synonyms.length; j++) {
        lookup.set(normalizeHeaderToken(col.synonyms[j]!), col.id);
      }
    }
  }

  let matchedCount = 0;
  const headerMappings: ClipboardColumnMapping[] = firstRow.map((cell, idx) => {
    const target = lookup.get(normalizeHeaderToken(cell)) ?? null;
    if (target !== null) matchedCount++;
    return { sourceIndex: idx, sourceHeader: cell, targetColumnId: target };
  });

  const hasHeader = matchedCount > 0 && matrix.length > 1;
  if (hasHeader) {
    return { hasHeader: true, mappings: headerMappings, dataRows: matrix.slice(1) };
  }

  const positional: ClipboardColumnMapping[] = firstRow.map((_, idx) => ({
    sourceIndex: idx,
    sourceHeader: `Col ${String(idx + 1)}`,
    targetColumnId: columns[idx]?.id ?? null,
  }));
  return { hasHeader: false, mappings: positional, dataRows: matrix };
}

/** Coerce 2D string rows into typed row objects and collect CWE-1236 and parse issues. */
export function prepareClipboardRows<TRow extends object>(
  dataRows: readonly (readonly string[])[],
  mappings: readonly ClipboardColumnMapping[],
  columns: readonly ColumnDef<TRow>[],
  localeMode: LocaleNumberMode,
  nextId: (index: number) => string | number,
): { readonly rows: TRow[]; readonly issues: ClipboardSanitizeIssue[] } {
  const colById = new Map<ColumnId, ColumnDef<TRow>>();
  for (let i = 0; i < columns.length; i++) {
    colById.set(columns[i]!.id, columns[i]!);
  }

  const resolvedLocaleByCol = new Map<ColumnId, 'us' | 'eu'>();
  for (let m = 0; m < mappings.length; m++) {
    const map = mappings[m]!;
    if (map.targetColumnId === null) continue;
    const col = colById.get(map.targetColumnId);
    if (col?.type !== 'number') continue;
    if (localeMode === 'us' || localeMode === 'eu') {
      resolvedLocaleByCol.set(col.id, localeMode);
    } else {
      const colSamples = dataRows.slice(0, 20).map((r) => r[map.sourceIndex] ?? '');
      resolvedLocaleByCol.set(col.id, inferColumnNumberLocale(colSamples));
    }
  }

  const rows: TRow[] = [];
  const issues: ClipboardSanitizeIssue[] = [];

  for (let rIdx = 0; rIdx < dataRows.length; rIdx++) {
    const rawRow = dataRows[rIdx]!;
    const out: Record<string, unknown> = { id: nextId(rIdx) };

    for (let m = 0; m < mappings.length; m++) {
      const map = mappings[m]!;
      if (map.targetColumnId === null) continue;
      const col = colById.get(map.targetColumnId);
      if (col === undefined) continue;
      const raw = rawRow[map.sourceIndex] ?? '';

      if (col.type === 'number') {
        const locale = resolvedLocaleByCol.get(col.id) ?? 'us';
        const parsed = parseLocaleNumber(raw, locale);
        if (!parsed.ok) {
          issues.push({ rowIndex: rIdx, columnId: col.id, severity: 'error', message: parsed.message });
          out[col.id] = 0;
        } else {
          out[col.id] = parsed.value;
        }
      } else if (col.type === 'boolean') {
        const low = raw.trim().toLowerCase();
        if (low === 'true' || low === '1' || low === 'yes') out[col.id] = true;
        else if (low === 'false' || low === '0' || low === 'no') out[col.id] = false;
        else {
          issues.push({
            rowIndex: rIdx,
            columnId: col.id,
            severity: 'error',
            message: GRID_MESSAGES.invalidBooleanValue(raw),
          });
          out[col.id] = false;
        }
      } else {
        const prefix = detectFormulaInjection(raw);
        if (prefix !== null) {
          issues.push({
            rowIndex: rIdx,
            columnId: col.id,
            severity: 'cwe-1236',
            message: GRID_MESSAGES.cwe1236Warning(prefix),
          });
        }
        out[col.id] = raw;
      }
    }
    rows.push(out as TRow);
  }

  return { rows, issues };
}

/** Run full sanitization + optional Standard Schema v1 validation across clipboard rows. */
export async function validateClipboardRows<TRow extends object>(
  dataRows: readonly (readonly string[])[],
  mappings: readonly ClipboardColumnMapping[],
  columns: readonly ColumnDef<TRow>[],
  options: {
    readonly localeMode?: LocaleNumberMode;
    readonly nextId?: (index: number) => string | number;
    readonly schema?: StandardSchemaV1<TRow>;
  } = {},
): Promise<ValidatedClipboardImport<TRow>> {
  const localeMode = options.localeMode ?? 'auto';
  const nextId = options.nextId ?? ((i: number) => `paste-${String(Date.now())}-${String(i)}`);
  const { rows, issues } = prepareClipboardRows(dataRows, mappings, columns, localeMode, nextId);

  if (options.schema !== undefined) {
    const std = options.schema['~standard'];
    for (let i = 0; i < rows.length; i++) {
      const result = await std.validate(rows[i]!);
      if (result.issues !== undefined) {
        for (let j = 0; j < result.issues.length; j++) {
          const issue = result.issues[j]!;
          const colId = issue.path && issue.path.length > 0 ? String(issue.path[0]) : (columns[0]?.id ?? 'id');
          issues.push({
            rowIndex: i,
            columnId: colId,
            severity: 'error',
            message: issue.message,
          });
        }
      }
    }
  }

  return { rows, mappings, issues, localeMode };
}
