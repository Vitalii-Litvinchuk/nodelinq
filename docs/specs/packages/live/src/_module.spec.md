# Специфікація модуля `packages/live/src`

- **Package**: `@nodelinq/live`
- **Architecture**: Flat-Star DAG (Contract → Config → Atoms → CompositionRoot)

## `[MEMORY & RUNTIME SPEC]`
- **Memory**: нуль `Proxy`-обгорток на колекції; PACKED V8-масиви у вузлах `BTreeIndex` (`fanout = 64`).
- **Complexity**: `O(log N)` вставка/видалення/пошук у відсортованому індексі; `O(1)` кешований `snapshot()`; `0` сповіщень при мутації поза вікном `[skip, skip + take)`.
- **Lifecycle**: детерміноване очищення через `using` (`[Symbol.dispose]()`) та `dispose()`.
