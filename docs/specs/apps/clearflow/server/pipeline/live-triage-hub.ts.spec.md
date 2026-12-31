# Специфікація `apps/clearflow/server/pipeline/live-triage-hub.ts`

- **Role**: `CompositionRoot`

### `LiveTriageHub`
Інкерементальний хаб на `@nodelinq/live`: B-Tree Top-50, `LiveParam`, `countBy(status)`, `aggregateBy(country)`, `fromChannelReader`.

### `createLiveTriageHub`
З'єднує `ChannelReader<ClearedOrderRecord>` із `LiveCollection` і надає `subscribe` / `changes(signal)`.
