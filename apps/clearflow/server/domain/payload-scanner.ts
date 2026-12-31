/**
 * Perimeter binary & text threat scanner combining Wasm SIMD v128 byte search
 * (@nodelinq/parallel/search-simd) with bitset/Aho-Corasick (@nodelinq/core/search/values).
 */

import {
  createByteSearchValues,
  createCharSearchValues,
  createStringSearchValues,
} from '@nodelinq/core/search/values';
import { createSimdByteSearchValues } from '@nodelinq/parallel/search-simd';
import {
  BLOCKED_NOTE_TERMS,
  ScanVerdict,
  SimdStatus,
  TOXIC_BYTE_MARKERS,
  type ScanVerdictKind,
  type SimdStatusKind,
} from '../../shared/config.ts';

export interface PayloadScanResult {
  readonly verdict: ScanVerdictKind;
  readonly flags: readonly string[];
  readonly simdStatus: SimdStatusKind;
}

export interface PayloadScanner {
  readonly simdStatus: SimdStatusKind;
  scanRawBytes(bytes: Uint8Array): PayloadScanResult;
  scanTextFields(customerName: string, note: string): readonly string[];
}

/** Build reusable pre-indexed scanners for raw HTTP chunks and decoded text fields. */
export async function createPayloadScanner(): Promise<PayloadScanner> {
  const simdToxicBytes = await createSimdByteSearchValues(new Uint8Array(TOXIC_BYTE_MARKERS), {
    simdThresholdBytes: 512,
  });
  const scalarToxicBytes = createByteSearchValues(new Uint8Array(TOXIC_BYTE_MARKERS));
  const controlChars = createCharSearchValues('\u0000\u0001\u0002\u0003\u0007\u0008\u000b\u000c\u001b\u007f');
  const blockedPhrases = createStringSearchValues(BLOCKED_NOTE_TERMS, {
    comparison: 'ordinalIgnoreCase',
  });
  const simdStatus: SimdStatusKind = simdToxicBytes.simdActive ? SimdStatus.Active : SimdStatus.ScalarFallback;

  return {
    simdStatus,
    scanRawBytes(bytes: Uint8Array): PayloadScanResult {
      const flags: string[] = [];
      const simdHit = simdToxicBytes.indexOfAny(bytes);
      if (simdHit !== -1) {
        flags.push('toxic-byte-simd');
      } else if (bytes.length < 512 && scalarToxicBytes.indexOfAny(bytes) !== -1) {
        flags.push('toxic-byte');
      }
      return {
        verdict: flags.length > 0 ? ScanVerdict.Blocked : ScanVerdict.Clean,
        flags,
        simdStatus,
      };
    },
    scanTextFields(customerName: string, note: string): readonly string[] {
      const flags: string[] = [];
      if (controlChars.indexOfAny(customerName) !== -1 || controlChars.indexOfAny(note) !== -1) {
        flags.push('control-chars');
      }
      if (blockedPhrases.indexOfAny(note) !== -1) {
        flags.push('blocked-term');
      }
      return flags;
    },
  };
}
