# RC FIELD v0.19 — пауза по просьбе Александра

Отдельный исправленный выпуск 0.18.1 готов в ../RC_FIELD-hotfix-0181, hotfix/0.18.1, SHA dfb183104c27dbfe138a8c97600274ab4096e5ed от e7b5b1a. Уже интегрирован в main через merge. Для публикации фикса использовать только SHA ветки hotfix, не main. Публикация не выполнялась.

В main сохранены новый пресет ultra с адаптивным разрешением, атлас материалов, проработка стекла, крыш, самолёта и залов. TMPDIR="$PWD" node browser-test.cjs --graphics-only --save-sheet прошёл 5 сцен × 4 пресета и reload. Снимки comparisons/v018-high.jpg и v019-*.jpg. Финальная версия интерфейса пока 0.18.1.
Оптимизация ultra, вода и свет проверены --graphics-only --save-sheet, включая fallback. Город 223 мс вместо 251 в SwiftShader с чтением кадра. Исправления всех пяти каскадов интегрированы, три ракурса в comparisons/great-wall*.jpg.
Далее обновить листы после переноса каскадов через TMPDIR="$PWD" node browser-test.cjs --graphics-only --save-sheet, обновить CHANGELOG.md и GUIDE.md для v0.19, выполнить node scripts/sync-changelog.cjs --write. Прогнать node tests.cjs, headless browser-test.cjs, keyboard-test.cjs и Pages с временным профилем на внешнем диске. Удалить PAUSE.md при завершении v0.19. Без окон, HTTP-серверов и push.
