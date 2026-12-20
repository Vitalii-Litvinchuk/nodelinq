# Архітектурна Карта Проєкту: `nodelinq`

- **Згенеровано**: `2026-12-19T17:06:47.908Z`
- **Статус конформансу**: `Compliant`
- **Профіль (docs/specs)**: `Origin: Greenfield` · `InheritanceMode: StrictCanonical`
- **Компас (docs/direction)**: `Active` · Швів (Platform Seams): `7`

> [!NOTE]
> Архітектура відповідає обумовленим правилам (0 активних циклів, 0 забороненої транзитивності, 0 одиноких блоків).

## Навігація за Рівнями Деталізації
- [COMPOSITION_GRAPH.md](./COMPOSITION_GRAPH.md) — DI-композиція, Port-Adapter зв’язки, ООП, таблиці диспетчеризації, UI-композиція
- [DEPENDENCY_GRAPH.md](./DEPENDENCY_GRAPH.md) — Граф модулів (`runtime`, `type-only`, `re-export`, `dynamic`), цикли Tarjan SCC, Fan-In/Fan-Out
- [DRIFT_AND_VIOLATIONS.md](./DRIFT_AND_VIOLATIONS.md) — Циклічність, транзитивність логіки, одинокі блоки, порушення ролей та drift із `docs/`

### По-модульні діаграми (`modules/`)
- [`src/bridge`](./modules/src__bridge.md)
- [`src/config`](./modules/src__config.md)
- [`src/contracts`](./modules/src__contracts.md)
- [`src/core`](./modules/src__core.md)
- [`tests`](./modules/tests.md)

## Зведені Метрики Системи
| Метрика | Значення |
| :--- | ---: |
| Вузли (модулі та шви) | 26 |
| Усього ребер (6 шарів) | 73 |
| Підтверджено в коді й docs (`Merged`) | 0 |
| Цикли (Tarjan SCC) | 1 |
| Активні порушення (Conformance Gate) | 0 |
| Порушення транзитивності логіки | 0 |
| Одинокі блоки / непідключені модулі | 0 |
| Затверджені винятки (`.viz-exceptions.json`) | 13 |

## Макро-карта Підсистем та Швів (`Platform Seams`)
```mermaid
flowchart LR
    classDef normal fill:#1e293b,stroke:#38bdf8,stroke-width:2px,color:#f8fafc
    classDef seam fill:#064e3b,stroke:#10b981,stroke-width:2px,color:#ecfdf5
    classDef violation fill:#450a0a,stroke:#ef4444,stroke-width:3px,color:#fef2f2
    n_platform_seams["platform-seams"]:::seam
    n_src_bridge["src/bridge"]:::normal
    n_src_config["src/config"]:::normal
    n_src_contracts["src/contracts"]:::normal
    n_src_core["src/core"]:::normal
    n_tests["tests"]:::normal
    n_src_bridge -->|"2"| n_src_config
    n_src_bridge -->|"3"| n_src_contracts
    n_src_bridge -->|"3"| n_src_core
    n_src_contracts -->|"1"| n_src_bridge
    n_src_core -->|"11"| n_src_contracts
    n_src_core -->|"6"| n_src_config
    n_src_core -->|"1"| n_src_bridge
    n_tests -->|"3"| n_src_core
    n_tests -->|"2"| n_src_bridge
    n_tests -->|"1"| n_src_config
```

## Легенда Стрілок на Діаграмах
- `==>` — DI-композиція (`WiresAdapter`, `InjectsDependency`, `ImplementsPort`, `BarrelReExport`)
- `-->` — Runtime-залежність, ООП (`extends`/`implements`), виклик компонента або обробника
- `-.->` — Контракт (`import type`), читання `.json`/`env`, `Platform Seam`
- `--x` — Порушення обумовленої архітектури (цикл, транзитивність логіки, заборонений перехід ролі)
