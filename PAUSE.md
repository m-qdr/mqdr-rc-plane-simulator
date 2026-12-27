# RC FIELD — checkpoint 2026-12-27 20:08 МСК

Codex stopped when its usage allowance ran out. The five incremental source commits after v0.11 (574a847) are preserved:
- af23a34 — v0.12 atmosphere, sky, grain, headless comparisons.
- d2f9822 — shading and aircraft lighting.
- a2d8e26 — bounded Chase camera lag.
- 51c9790 — tree silhouettes, streets, aircraft markings and cockpit instruments.
- 8cb4467 — fix virtual ACRO input orientation after pitch flips.

Headless Chrome recorded a passing regression run in comparisons/v0.12-headless.log. Comparison images are in comparisons/. No real USB transmitter or physical aircraft has been tested. Quality is a game approximation, not an engineering model.

Next requested work:
1. Add visibly moving ailerons, elevator and rudder to the five virtual aircraft, coordinated with game input and resulting virtual motion; keep keyboard and USB HID as in-game inputs only. No real aircraft controller or output.
2. Keep the prior pitch inversion and Chase camera regression tests green.
3. Continue iterative visual refinement as requested, committing each usable stage. Tests exclusively in headless Chrome with isolated temporary profile; no browser windows or persistent HTTP servers.
4. On completion update README/version, commit and remove this checkpoint.
Этап рулей завершён. Далее погода, экранные стики и системные геймпады.
Погода завершена. Остались мобильный ввод и системные геймпады.
Экранные стики проверены в Chrome. Осталась проверка системных геймпадов.
