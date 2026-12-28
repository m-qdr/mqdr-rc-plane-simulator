# C5 · Вода в ущелье

Локальное сравнение с 99c1bb4, без C3. В High и Ultra поверхность повторяет восемь поперечных сегментов дна. Цвет и прозрачность зависят от глубины, у берега виден гравий. Пену определяют позиции пяти водопадов. В существующий зеркальный проход добавлен самолёт без наземной тени. Искажение отражения складывается из двух движущихся волн. В Low и Medium сохранены упрощённая глубина и один проход. Во всех режимах удар даёт разорванную пену и капли разного размера, эффект исчезает за 2,7 с. Физика и коллизии прежние.

## Сравнение Ultra

Кадр | C4 | C5
---|---|---
Пролёт | [до](../comparisons/c5/before-river.jpg) | [после](../comparisons/c5/after-river.jpg)
У воды | [до](../comparisons/c5/before-skim.jpg) | [после](../comparisons/c5/after-skim.jpg)
Мелководье | [до](../comparisons/c5/before-shore.jpg) | [после](../comparisons/c5/after-shore.jpg)
Водопад | [до](../comparisons/c5/before-falls.jpg) | [после](../comparisons/c5/after-falls.jpg)
Удар +13 шагов | [до](../comparisons/c5/before-impact13.jpg) | [после](../comparisons/c5/after-impact13.jpg)
+48 | [до](../comparisons/c5/before-impact48.jpg) | [после](../comparisons/c5/after-impact48.jpg)
+108 | [до](../comparisons/c5/before-impact108.jpg) | [после](../comparisons/c5/after-impact108.jpg)
+170 | [до](../comparisons/c5/before-impact170.jpg) | [после](../comparisons/c5/after-impact170.jpg)

## Измерения

Headless Chrome 159, file://, mute, ANGLE Metal Apple M4 Pro, 1521 × 995, Ultra. По 144 асинхронных GPU-замера на маршрут. Размер буфера и конечные положения повторов совпали. [До](../comparisons/c5/before.json) и [после](../comparisons/c5/after.json).

GPU, мс | median | p95 | p99 | max
---|---|---|---|---
Река C4 → C5 | 3,72 → 3,43 | 4,69 → 3,83 | 6,82 → 6,28 | 6,92 → 6,31
Удар C4 → C5 | 4,30 → 3,17 | 4,80 → 4,28 | 5,00 → 4,79 | 5,12 → 8,60

Медиана интервала rAF 16,7 мс, p99 16,8 мс, пропусков >50 мс нет. Пик GPU при ударе вырос. Короткое сравнение не доказывает устойчивого ускорения или FPS на других устройствах.

Повторить в корне репозитория с новым префиксом файлов. Для C4 указать RC_ENTRY с путём к index.html из 99c1bb4, тестовый код оставить из C5.

```sh
export TMPDIR="$PWD" RC_TEST_GPU=auto
RC_WATER_VIEWS=comparisons/c5/retest node tests/graphics-benchmark.cjs
RC_RIVER_PASS=1 RC_PROFILE=comparisons/c5/retest.json node tests/graphics-benchmark.cjs
```

Прошли npm run check, build, test:dist, общий browser-test.cjs и проверки dist --water-only, --china-only, --graphics-only, --weather-only. Тест воды сравнивает видимый кадр с отключением отрисовки модели только в зеркальном буфере и проверяет исчезновение пены. SwiftShader проверен только через --water-only. Windows и мобильные GPU не проверялись.
