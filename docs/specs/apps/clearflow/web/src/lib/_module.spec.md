# Модуль `apps/clearflow/web/src/lib`

Спільні чисті хелпери відображення ClearFlow UI без I/O та реактивних залежностей.

## [MEMORY & RUNTIME SPEC]
- **Складність**: $O(1)$ форматування через кешовані `Intl.NumberFormat` екземпляри.
- **Пам'ять**: без зайвих алокацій `Intl.NumberFormat` на кожен рядок таблиці.
