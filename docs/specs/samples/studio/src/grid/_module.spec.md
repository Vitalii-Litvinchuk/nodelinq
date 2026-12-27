# Модульна специфікація `samples/studio/src/grid/` (`_module.spec.md`)

- **Origin**: `PreExisting`
- **InheritanceMode**: `LocalConsistent`
- **BoundedContext**: Solid 2.0 Adaptive Data Grid UI (`@nodelinq/grid` DI container, `@tanstack/virtual-core`, `@floating-ui/dom`)

## [MEMORY & RUNTIME SPEC]
- **Віртуалізація**: `@tanstack/virtual-core` з динамічними `lanes` (`laneAssignmentMode: 'measured'`), `rangeExtractor` для утримання `activeDragIndex` і `ghost` рядка в DOM без втрати DnD/фокусу.
- **Проєкція рендеру**: `createProjection` над `FrozenGridSnapshot` (`DeepReadonly`, `DEV` proxy trap) гарантує display-only `<For ... keyed>` рендеринг без мутації даних у UI.
- **Кнопка-free CRUD**: інлайн-редагування (`Enter`/`Tab`/`Escape`), Ghost-рядок створення, tombstone-видалення + `Restore`, пакетний коміт через `createOptimisticStore` + `action(function* ...)`.
- **Чистка**: `onCleanup`/`onSettled` звільняють `GridDIContainer`, таймери `HoverPreview`, слухачі `autoUpdate` та `rAF` autoscroll.
