# Проверки

Из корня проекта: `node --test test/core.test.cjs`. Дополнительная проверка в Chromium: `node test/browser.cjs`, если установлен Playwright. Можно указать `PLAYWRIGHT_MODULE` (путь к модулю Playwright) и `CHROME_BIN` (путь к исполняемому файлу Chrome). Проверки создают синтетическое изображение и не требуют сети. Для обычного запуска HTML не нужны ни Node.js, ни Playwright.
