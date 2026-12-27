# RC FIELD v0.19 — пауза по просьбе Александра

Отдельный исправленный выпуск 0.18.1 готов в ../RC_FIELD-hotfix-0181, hotfix/0.18.1, SHA 351e031a727df8999ec5c4284eb2fd7186f69f46 от e7b5b1a. Уже интегрирован в main через merge. Для публикации фикса использовать только SHA ветки hotfix, не main. Публикация не выполнялась.

В main сохранены новый пресет ultra с адаптивным разрешением, атлас материалов, проработка стекла, крыш, самолёта и залов. TMPDIR="$PWD" node browser-test.cjs --graphics-only --save-sheet прошёл 5 сцен × 4 пресета и reload. Снимки comparisons/v018-high.jpg и v019-*.jpg. Финальная версия интерфейса пока 0.18.1.
Следующий шаг после возобновления — просмотреть свежие листы, оптимизировать стоимость шейдера (в SwiftShader ultra город 251 мс с readback), доработать воду и освещение. Проверить fallback и пресет, обновить CHANGELOG.md и GUIDE.md, выполнить node scripts/sync-changelog.cjs --write. Прогнать node tests.cjs, headless browser-test.cjs, keyboard-test.cjs и Pages с временным профилем на внешнем диске. Удалить PAUSE.md при завершении v0.19. Без окон, HTTP-серверов и push.
