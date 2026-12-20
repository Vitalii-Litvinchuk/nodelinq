/**
 * Side-effect entry point registering `.asParallel(options?)` onto @nodelinq/core
 * sequences without mutating any built-in JavaScript prototypes.
 */

import type {} from './register-types.d.ts';
import { registerParallelExtension, unregisterParallelExtension } from './index.ts';

registerParallelExtension();

export { registerParallelExtension, unregisterParallelExtension };
