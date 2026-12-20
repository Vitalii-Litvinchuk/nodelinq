# Специфікація `scripts/build-packages.mjs`

- **Role**: `CompositionRoot`

## Символи
### `ROOT_DIR`
Абсолютний шлях до кореня монорепозиторію.
### `TSC_CLI`
Шлях до бінарника `tsc` у `node_modules`.
### `PACKAGES`
Топологічний порядок збірки пакетів (`core`, `eslint-plugin`, `async`, `parallel`).
### `copyAmbientDeclarations`
Рекурсивно копіює ambient `*.d.ts` із `src/` у `dist/`.
### `buildPackage`
Очищує `dist/`, запускає `tsc` для `tsconfig.build.json`, копіює ambient `.d.ts` і синхронізує `LICENSE`.
### `main`
Точка входу скрипта збірки монорепозиторію.
