# Специфікація `packages/eslint-plugin/src/lossy-float-conversion.ts`

- **Role**: `CompositionRoot`

## Символи
### `lossyFloatConversionRule`
ESLint v9+ / Oxlint JS правило `lossy-float-conversion`: попереджає про виклики `.to(Float16Array | Float32Array)` без явного `{ strictFloat: 'ignore' | 'warn' }`, пропонуючи неінвазивні suggestions (нуль автофіксів, нуль зміни даних).
### `hasStrictFloatOption`
Перевіряє, чи передано явну властивість `strictFloat: 'warn' | 'ignore'` у другому аргументі `.to(Target, options)`.
