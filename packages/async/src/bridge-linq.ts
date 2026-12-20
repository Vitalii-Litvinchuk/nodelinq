import type {} from './bridge-linq-globals.d.ts';
import type {} from './register-types.d.ts';
import { ASYNC_CONFIG } from './config.ts';
import {
  installAsyncBridge,
  registerAsyncExtension,
  uninstallAsyncBridge,
  unregisterAsyncExtension,
} from './index.ts';

registerAsyncExtension();

/** Installation report produced when @nodelinq/async/bridge-linq loaded. */
export const asyncBridgeReport = installAsyncBridge({
  operatorName: ASYNC_CONFIG.fallbackOperatorName,
});

export {
  installAsyncBridge,
  registerAsyncExtension,
  uninstallAsyncBridge,
  unregisterAsyncExtension,
};
