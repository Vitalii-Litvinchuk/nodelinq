# Специфікація `scripts/verify-tarballs.mjs`

- **Role**: `CompositionRoot`

## Символи
### `verifyArchiveAndManifest`
Перевіряє, що кожен зібраний `.tgz` не містить заборонених каталогів (`docs/`, `src/`, `tests/`, `type-tests/`, `samples/`, `scripts/`, `*.tsbuildinfo`), не має мертвих `"scripts"` (або `postinstall`), має `types` першим у кожному `exports`.
### `main`
Пакує всі 4 пакети через `npm pack --workspaces` у чистий `os.tmpdir()`, встановлює їх як зовнішній споживач (`npm install --ignore-scripts`), імпортує всі публічні entry points на Node 24, проганяє регресійні перевірки (`range`/`repeat`/`NaN`/`strictFloat`) і споживацький `tsc --noEmit`.
