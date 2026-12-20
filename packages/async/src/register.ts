/**
 * Side-effect entry point registering `.asAsync(batchSize?)` onto @nodelinq/core
 * sequences without mutating any built-in JavaScript prototypes.
 */

import type {} from './register-types.d.ts';
import { registerAsyncExtension, unregisterAsyncExtension } from './index.ts';

registerAsyncExtension();

export { registerAsyncExtension, unregisterAsyncExtension };
