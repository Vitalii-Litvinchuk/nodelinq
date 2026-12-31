# Модуль `apps/clearflow/server/pipeline`

[MEMORY & RUNTIME SPEC]
- **Середовище**: Node.js `>= 22.0.0` (CompositionRoot-и конвеєра)
- **Потік**: `Channels` → `Dataflow Mesh` (`JoinBlock` 2PC) → `WorkerTransformBlock` → `BroadcastBlock` → `DB` / `LiveCollection`

## Контракти та DI-топологія
- `clearing-mesh.ts`, `live-triage-hub.ts`, `decision-committer.ts`.
