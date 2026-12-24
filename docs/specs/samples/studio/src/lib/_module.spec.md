# Модуль `samples/studio/src/lib`

Тонкі браузерні утиліти: `useLiveView` для `@nodelinq/live` і hash-навігація для GitHub Pages.

## [MEMORY & RUNTIME SPEC]
- Lifecycle: `onCleanup` гарантує детермінований `unsub()` + `view.dispose()`
- File roles: `Adapter` (`use-live-view.ts`, `hash-tab.ts`)
