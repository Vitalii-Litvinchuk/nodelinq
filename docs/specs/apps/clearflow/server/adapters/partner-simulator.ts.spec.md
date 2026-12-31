# Специфікація `apps/clearflow/server/adapters/partner-simulator.ts`

- **Role**: `Adapter`

### `PartnerSimulator`
Керований локальний HTTP-сервер зовнішнього платіжного/FX/BIN-шлюзу.

### `startPartnerSimulator`
Запускає loopback `node:http` сервер із режимами `healthy`, `slow`, `flaky-503`, `rate-limited-429`.
