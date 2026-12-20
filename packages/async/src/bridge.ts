import type {} from './bridge-globals.d.ts';
import type {} from './register-types.d.ts';
import {
  installAsyncBridge,
  registerAsyncExtension,
  uninstallAsyncBridge,
  unregisterAsyncExtension,
} from './index.ts';

registerAsyncExtension();

/** Installation report produced when @nodelinq/async/bridge loaded. */
export const asyncBridgeReport = installAsyncBridge();

export {
  installAsyncBridge,
  registerAsyncExtension,
  uninstallAsyncBridge,
  unregisterAsyncExtension,
};
