# Специфікація `src/bridge/bridge-installer.ts`

- **Role**: `Adapter`

## Символи
### `installBridge`
Атомарно встановлює `asEnumerable` і `$` (або `linq`) на 6 прототипах із rollback при строгому конфлікті та setter-shadowing.
### `uninstallBridge`
Видаляє встановлені мостом дескриптори.
### `InstalledRecord`
Внутрішній запис `{ proto, name }` для відкату та видалення.
### `BridgeState`
Стан інстальованого моста під `Symbol.for('nodelinq.bridge')`.
### `getMarkerSymbol`
Повертає глобальний символ-маркер версії моста.
### `getGlobalRegistry`
Типізований доступ до реєстру символів на `globalThis`.
### `resolveDefaultTargets`
Список 6 стандартних прототипів (`Array`, `TypedArray`, `String`, `Set`, `Map`, `Iterator`).
### `resolveConflictPolicy`
Визначає `'warn'` або `'throw'` (із урахуванням `NODELINQ_STRICT=1`).
### `installNamedProperty`
Безпечно додає одну неперелічувану іменовану властивість без перезапису нативних.
