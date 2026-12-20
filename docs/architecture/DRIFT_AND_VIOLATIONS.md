# Звіт Відповідності Архітектурі та Дрейфу (`DRIFT_AND_VIOLATIONS.md`)

Повернутися до [README.md](./README.md).

- **Вердикт**: `Compliant`
- **Підсумок**: Архітектура відповідає обумовленим правилам (0 активних циклів, 0 забороненої транзитивності, 0 одиноких блоків).

## 1. Активні Порушення (Вимагають Рішення Користувача)
- Порушень не виявлено.

## 2. Затверджені Архітектурні Винятки (`.viz-exceptions.json`)
| ID | Тип | Критичність | Джерело | Ціль | Опис | Рекомендація |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `v_cyc_1` | `CompositionCycle` | `Critical` | `src/contracts/linq.types.ts` | `src/bridge/bridge-linq.d.ts` | Виявлено циклічну залежність (src/contracts/linq.types.ts -> src/bridge/bridge-linq.d.ts -> src/contracts/linq.types.ts). | Розірвіть цикл через інверсію залежностей (Contract-порт) або плоске збирання у CompositionRoot. |
| `v_barrel_2` | `TransitiveLayerLeakage` | `Warning` | `src/core/index.ts` | `src/config/linq.config.ts` | Міжмодульний barrel re-export (src/core/index.ts -> src/config/linq.config.ts) транзитивно відкриває внутрішні деталі 'src/config'. | Замініть barrel re-export на явний контракт або прямий DI-порт у CompositionRoot. |
| `v_barrel_3` | `TransitiveLayerLeakage` | `Warning` | `src/core/index.ts` | `src/contracts/linq.types.ts` | Міжмодульний barrel re-export (src/core/index.ts -> src/contracts/linq.types.ts) транзитивно відкриває внутрішні деталі 'src/contracts'. | Замініть barrel re-export на явний контракт або прямий DI-порт у CompositionRoot. |
| `v_unwired_1` | `UnusedContract` | `Critical` | `src/bridge/bridge.d.ts` | `src/bridge/bridge.d.ts` | Непідключений вузол 'src/bridge/bridge.d.ts' (Contract): недосяжний із жодного CompositionRoot. | Зв’яжіть модуль через DI у CompositionRoot або зафіксуйте виняток. |
| `v_unwired_2` | `LoneLogicBlock` | `Critical` | `tests/bench.ts` | `tests/bench.ts` | Непідключений вузол 'tests/bench.ts' (Atom): недосяжний із жодного CompositionRoot. | Зв’яжіть модуль через DI у CompositionRoot або зафіксуйте виняток. |
| `v_unanch_3` | `UnanchoredModule` | `Warning` | `tests/bench.ts` | `docs/specs` | Модуль 'tests/bench.ts' відсутній у специфікаціях docs/specs/ або Subsystem Atlas. | Задокументуйте модуль у _module.spec.md та дзеркальному .spec.md. |
| `v_role_4` | `RoleBoundaryViolation` | `Critical` | `src/core/pipeline-runner.ts` | `src/config/linq.config.ts` | Порушення матриці ролей: Atom ('src/core/pipeline-runner.ts') не може напряму залежати від Config ('src/config/linq.config.ts'). | Інвертуйте залежність через Contract і зберіть у CompositionRoot. |
| `v_role_5` | `RoleBoundaryViolation` | `Critical` | `src/core/sequence-sinks.ts` | `src/config/linq.config.ts` | Порушення матриці ролей: Atom ('src/core/sequence-sinks.ts') не може напряму залежати від Config ('src/config/linq.config.ts'). | Інвертуйте залежність через Contract і зберіть у CompositionRoot. |
| `v_role_6` | `RoleBoundaryViolation` | `Critical` | `src/core/sequence-sinks.ts` | `src/core/errors.ts` | Порушення матриці ролей: Atom ('src/core/sequence-sinks.ts') не може напряму залежати від Config ('src/core/errors.ts'). | Інвертуйте залежність через Contract і зберіть у CompositionRoot. |
| `v_role_7` | `RoleBoundaryViolation` | `Critical` | `src/core/source-dispatcher.ts` | `src/config/linq.config.ts` | Порушення матриці ролей: Atom ('src/core/source-dispatcher.ts') не може напряму залежати від Config ('src/config/linq.config.ts'). | Інвертуйте залежність через Contract і зберіть у CompositionRoot. |
| `v_role_8` | `RoleBoundaryViolation` | `Critical` | `src/core/source-dispatcher.ts` | `src/core/errors.ts` | Порушення матриці ролей: Atom ('src/core/source-dispatcher.ts') не може напряму залежати від Config ('src/core/errors.ts'). | Інвертуйте залежність через Contract і зберіть у CompositionRoot. |
| `v_role_9` | `RoleBoundaryViolation` | `Critical` | `src/core/stage-optimizer.ts` | `src/config/linq.config.ts` | Порушення матриці ролей: Atom ('src/core/stage-optimizer.ts') не може напряму залежати від Config ('src/config/linq.config.ts'). | Інвертуйте залежність через Contract і зберіть у CompositionRoot. |
| `v_role_10` | `RoleBoundaryViolation` | `Critical` | `tests/bench.ts` | `src/core/index.ts` | Порушення матриці ролей: Atom ('tests/bench.ts') не може напряму залежати від CompositionRoot ('src/core/index.ts'). | Інвертуйте залежність через Contract і зберіть у CompositionRoot. |

## 3. Протокол Дій при `RequiresUserApproval`
1. **Рефакторинг (`[RETHINK]` / `[REFACTOR]`)**: усунути цикл, ланцюгову транзитивність (`Atom -> Atom`), pass-through або одинокий блок.
2. **Прийняти як свідомий виняток**: зафіксувати запис у `docs/architecture/.viz-exceptions.json` із полем `justification`.
3. **Оновити обумовлену архітектуру**: актуалізувати `docs/direction/PROJECT_COMPASS.md` та `docs/specs/PROJECT_PROFILE.spec.md`.
