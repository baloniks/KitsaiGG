/* ---------------- CATALOG: категории, подкатегории, поиск ---------------- */
// Верхнеуровневые категории каталога. "Все" всегда первая и снимает выбор.
const CATALOG_CATEGORIES = [
  { id:'all',        label:'Все',              icon:'✨' },
  { id:'games',      label:'Игры',             icon:'🎮' },
  { id:'services',   label:'Сервисы',          icon:'⚙️' },
  { id:'giftcards',  label:'Подарочные карты', icon:'🎁' },
];

// Подкатегории показываются только для категорий, у которых они заданы здесь.
// Чтобы добавить новую подкатегорию — впишите её сюда и проставьте её id
// в поле subcats у нужных товаров в CATALOG_ITEMS ниже.
const CATALOG_SUBCATEGORIES = {
  games: [
    { id:'mobile',  label:'Мобильные' },
    { id:'pc',      label:'PC' },
    { id:'console', label:'Консоль' },
    { id:'shooter', label:'Шутеры' },
    { id:'casual',  label:'Казуал' },
    { id:'moba',    label:'Мобы' },
    { id:'other',   label:'Прочее' },
  ],
  services: [
    { id:'gaming',  label:'Игровые' },
    { id:'social',  label:'Социальные' },
    { id:'telegram',label:'Telegram' },
    { id:'other',   label:'Прочее' },
  ],
  // Подкатегории для верхнеуровневой категории "Подарочные карты" (id='giftcards').
  // Обратите внимание: id этих подкатегорий ('games'/'services') — свои,
  // локальные для категории giftcards, и не пересекаются с id верхнеуровневых
  // категорий 'games'/'services' выше — это разные, независимые списки.
  giftcards: [
    { id:'games',    label:'Игры' },
    { id:'services', label:'Сервисы' },
  ]
};

// Единый список услуг для поиска и витрины каталога.
// Раньше это был статичный массив, теперь его заполняет buildProductConfigs()
// на основе строк, загруженных из таблицы products в Supabase (см. loadProducts()).
// type:'rate'      → открывает выбор количества (Stars/Robux); key указывает на RATE_CONFIG
// type:'more-item' → открывает выбор срока/варианта (например Telegram Premium)
// type:'list-item' → открывает карточку конкретного товара; listKey/itemId указывают на LIST_CONFIG
