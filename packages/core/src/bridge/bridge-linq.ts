/**
 * Fallback side-effect entry point installing `.asEnumerable()` and `.linq`
 * for environments where another dependency already declares `.$` on Array.
 */

import type {} from './bridge-linq-globals.d.ts';
import { BRIDGE_CONFIG } from '../config/linq.config.ts';
import { createSequence } from '../core/sequence.ts';
import { installBridge, uninstallBridge } from './bridge-installer.ts';

/** Installation report produced when this fallback module loaded. */
export const bridgeReport = installBridge({
  operatorName: BRIDGE_CONFIG.fallbackOperatorName,
  lift: createSequence,
});

export { installBridge, uninstallBridge };
