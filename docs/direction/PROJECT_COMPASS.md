# Компас проєкту (`PROJECT_COMPASS.md`)

- **Project**: `nodelinq`
- **CompassStatus**: `Active`
- **PrimaryUserAndWorkflow**: `JS/TS Node.js developers writing readable, lazy, shape-preserving LINQ pipelines over built-in collections via core $() or opt-in .$ / asEnumerable() bridge`

## 1. Мета та Задумка Проєкту (North Star)
Open-source zero-dependency бібліотека `@nodelinq/core` для Node.js 24+, що надає канонічний LINQ-фасад зі збереженням форми колекції (Constrained Shape-Preserving LINQ): перший `.$` піднімає колекцію в лінивий `Seq<T, S>`, оператори виконуються в одному злитому push-циклі, другий `.$` повертає результат у вихідну форму без `toArray()`. Код, JSDoc, помилки та `README.md` ведуться англійською мовою для відкритого доступу.

## 2. Наскрізні Політики Адаптивності та Контролю Користувача
- **Недеструктивність**: вихідна колекція ніколи не мутується; другий `.$` завжди повертає новий екземпляр (для незмінних рядків — еквівалентний рядок).
- **Явність змін**: форма не деградує неявно (зміна тільки через `.as()` / `.to()`); одиниця обходу рядка за замовчуванням `code-point`, змінюється через `asEnumerable({ unit })`.
- **Безпека глобального скоупу**: core не чіпає прототипи; міст (`./bridge`, `./bridge-linq`) вмикається явно кінцевим застосунком і ніколи не перезаписує нативні властивості.
- **Прозорість втрати точності**: цілочисельні форми зберігають нативну семантику, але сигналізують через dev-попередження `NODELINQ_LOSSY_INTEGER`, hover-JSDoc і підтримують явну політику `.numeric(...)`.

## 3. Спільні Опорні Механізми та Шви Перевикористання (Platform Seams)
| Seam | Canonical Path / Contract | Consumers | Safe Default |
| :--- | :--- | :--- | :--- |
| Contracts & Shapes | `src/contracts/linq.types.ts` (`ShapeDescriptor`, `PipelineStage`, `Seq`) | Усі `Atom` і `CompositionRoot` | `erasableSyntaxOnly: true` |
| Config & Messages | `src/config/linq.config.ts` (`MESSAGES`, `NUMERIC_RANGES`, `BRIDGE_CONFIG`) | `Atom`s, `bridge-installer`, `sequence-sinks` | Англійські повідомлення, zero magic literals |
| Source Dispatch | `src/core/source-dispatcher.ts` (`detectShape`, `createSourceReader`) | `sequence.ts`, `index.ts` | Live view для Array, single-use guard для Iterator |
| Pipeline Engine | `src/core/stage-optimizer.ts`, `src/core/pipeline-runner.ts` | `sequence.ts` | Злитий push-цикл `forEachWhile` + lazy pull |
| Materialization Sinks | `src/core/sequence-sinks.ts` (`lowerToShape`) | `sequence.ts` | PACKED `[]`+`push`, dev-only lossy warning |
| Opt-in Bridge | `src/bridge/bridge-installer.ts` (`installBridge`, `uninstallBridge`) | `bridge.ts`, `bridge-linq.ts` | `onConflict: 'warn'`, setter shadowing |

## 4. Заборонені Компроміси (Анти-мусорні Червоні Лінії)
- Не змінювати прототипи в `@nodelinq/core` (тільки в `./bridge` / `./bridge-linq`).
- Не торкатися індексних властивостей, `Symbol.iterator`, `constructor`, `Symbol.species` та не наслідувати `class extends Array`.
- Не використовувати `new Array(n)` для динамічних `Array`-результатів (пастка `HOLEY_ELEMENTS`).
- Не допускати неперевіреної втрати `Domain` або мовчазного повторного обходу спожитого `Iterator`.
- Не використовувати синтаксис поза `erasableSyntaxOnly: true` (жодних `enum`, parameter properties, runtime `namespace`).

## 5. Журнал Ключових Напрямкових Рішень та Змін Курсу
- **2026-12-19**: Затверджено план v2.1: Constrained shape-preserving `.$`, `Set -> Set`, лінивий `Iterator`, `code-point` за замовчуванням, нативна семантика цілочисельних форм із 4-рівневим попередженням та англомовним open-source кодом/README.
