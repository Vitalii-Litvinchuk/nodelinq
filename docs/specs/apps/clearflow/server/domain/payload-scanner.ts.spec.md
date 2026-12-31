# Специфікація `apps/clearflow/server/domain/payload-scanner.ts`

- **Role**: `Adapter`

### `PayloadScanResult`
Результат бінарного та текстового сканування.

### `PayloadScanner`
Інтерфейс сканера `Uint8Array` і рядкових полів.

### `createPayloadScanner`
Ініціалізує `createSimdByteSearchValues`, `createByteSearchValues`, `createCharSearchValues` і `createStringSearchValues`.
