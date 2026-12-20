/**
 * Side-effect entry point installing `.asEnumerable()` and `.$` onto built-in
 * collection prototypes. Applications should import this once at startup;
 * reusable libraries should import from `@nodelinq/core` instead.
 */

import type {} from './bridge-globals.d.ts';
import { createSequence } from '../core/sequence.ts';
import { installBridge, uninstallBridge } from './bridge-installer.ts';

/** Installation report produced when this module loaded. */
export const bridgeReport = installBridge({ lift: createSequence });

export { installBridge, uninstallBridge };
