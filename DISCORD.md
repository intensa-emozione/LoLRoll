# LolRoll в Discord

## Через чат

На [сайте](https://intensa-emozione.github.io/LoLRoll/) нажмите **Комната друзей**, укажите ник и создайте комнату. Кнопка **Пригласить** копирует код и ссылку. Вставьте их в канал Discord. После розыгрыша кнопка **Результаты для Discord** копирует итоговый состав команды.

## Внутри Discord

В проект включён Embedded App SDK 2.5.0. Для запуска Activity потребуется приложение Discord. Проверка с имитацией события READY прошла, запуск из реального канала требует настройки в Developer Portal.

1. В [Discord Developer Portal](https://discord.com/developers/applications) создайте приложение **LolRoll**.
2. В разделе **Activities** включите Activity для нужных платформ. Для первого теста выберите компьютер.
3. Откройте **URL Mappings** и добавьте оба маршрута. Путь `/api` должен вести к серверу данных, корневой маршрут — к GitHub Pages.

| Префикс | Целевой адрес |
| --- | --- |
| `/api` | `lolroll-roster-intensa.flutedaria128.chatgpt.site` |
| `/` | `intensa-emozione.github.io/LoLRoll` |

4. Сохраните изменения. Добавьте тестировщиков в команду приложения или пригласите их через **App Testers**. Запустите Activity в тестовом голосовом канале и попросите второго участника присоединиться к тому же сеансу.
5. Введите разные ники. Сравните коды комнат и запустите раунд. У обоих игроков должны совпасть роли и чемпионы на общем экране.

ID приложения определяется из домена Discord. Участники одного экземпляра Activity получают одну комнату по `instance_id`. Ники вводятся вручную. Client Secret и токен бота для этого не нужны.

[Создание Activity](https://docs.discord.com/developers/activities/building-an-activity) · [Настройка сети](https://docs.discord.com/developers/activities/development-guides/networking)
