# KitsaiGG

Витрина магазина для браузера и Telegram Mini App. Статический сайт работает без сборщика. При публикации копируйте `index.html` вместе с папками `assets/`, `css/` и `js/`. Путь к каждой из них задаётся относительно страницы. Домен указан в `CNAME`.

## Где менять код

| Задача | Файлы |
| --- | --- |
| Разметка экранов, тексты документов и порядок подключений | [index.html](index.html) |
| Логотип, иконки, монета | [assets](assets), [kcoin.svg](assets/kcoin.svg) |
| Цвета и базовая вёрстка | [base.css](css/base.css), [desktop.css](css/desktop.css), [product-header.css](css/product-header.css) |
| Клиент Supabase, настройки бота и начальное состояние | [config.js](js/config.js), [state.js](js/state.js) |
| Вход и сессии | [Описание входа](docs/authentication.md), [auth.js](js/auth.js), [auth-ui.js](js/auth-ui.js), [session.js](js/session.js) |
| Каталог, поиск, акции, история покупок на витрине | [catalog.js](js/catalog.js), [search.js](js/search.js), [storefront.js](js/storefront.js), [storefront.css](css/storefront.css) |
| Загрузка и преобразование товаров | [product-data.js](js/product-data.js), [products.js](js/products.js), [catalog-data.js](js/catalog-data.js) |
| Количество, срок подписки, варианты товара | [rate-product.js](js/rate-product.js), [premium-product.js](js/premium-product.js), [item-detail.js](js/item-detail.js) |
| Отзывы и оформление подарка | [reviews.js](js/reviews.js), [reviews.css](css/reviews.css), [checkout.js](js/checkout.js) |
| Чек и заказы | [checkout.js](js/checkout.js), [orders.js](js/orders.js), [receipts-and-orders.css](css/receipts-and-orders.css) |
| Анимация монеты и уровень кешбэка | [kcoin.js](js/kcoin.js), [storefront.js](js/storefront.js), [storefront.css](css/storefront.css) |
| Пополнения и промокоды | [topup.js](js/topup.js), [ton.js](js/ton.js), [promo.js](js/promo.js) |
| Поддержка | [support.js](js/support.js), [admin-tickets.js](js/admin-tickets.js), [support.css](css/support.css) |
| Переходы, запуск и обработчики кнопок | [navigation.js](js/navigation.js), [bootstrap.js](js/bootstrap.js), [desktop.js](js/desktop.js) |

## Запуск и проверка

Из корня репозитория выполните `python -m http.server 8000 --bind 127.0.0.1` и откройте [локальную страницу](http://127.0.0.1:8000/). В браузере сайт обращается к проекту Supabase из `js/config.js`. Для проверки оплаты используйте тестовый проект.

Команда `node tests/check.mjs` (Node.js 20+) проверяет подключения, выполняет клиентские скрипты в порядке страницы и тестирует несколько сценариев с имитацией браузера и сессии. Сеть, пароли и реальные платежи для неё не нужны. Отдельно проверьте в браузере шапку, каталог, карточку товара и вход.

## Как загружается страница

В начале HTML остались короткие скрипты выбора режима интерфейса и резервной загрузки SDK. Прикладные файлы загружаются через `defer`, выполняются по порядку и используют общую область видимости. Сохраняйте порядок тегов и не заменяйте `defer` на `async`. Порядок CSS тоже важен, так как более поздние правила уточняют предыдущие.

Изменения фронтенда не публикуют Edge Functions и не меняют схему базы данных.
