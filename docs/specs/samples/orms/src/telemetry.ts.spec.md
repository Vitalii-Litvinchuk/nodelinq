# Специфікація `samples/orms/src/telemetry.ts`

- **Role**: `CompositionRoot`

## Символи
### `measureAllocations`
Прохід B двопрохідного протоколу: `HeapProfiler.startSampling` (`includeObjectsCollectedByMinorGC/MajorGC: true`), `PerformanceObserver(['gc'])`, `v8.getHeapStatistics()`, `process.memoryUsage()` і топ call-frames.
### `indexProfileNodes`
Будує карту `nodeId -> callFrame` із дерева `profile.head`.
### `yieldToEventLoop`
Віддає керування event loop перед `HeapProfiler.stopSampling`.
### `ProfileNode`
Внутрішній тип вузла дерева профілю V8 (`SamplingHeapProfile.head`).
### `SamplingHeapProfile`
Внутрішній контракт відповіді `HeapProfiler.stopSampling`.
