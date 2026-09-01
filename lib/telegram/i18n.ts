/**
 * Minimal i18n layer for the bot. Every user-facing bot string lives here,
 * keyed by a short id, with uz/ru/en variants. Entries that need
 * interpolation are plain functions; the rest are plain strings.
 *
 * Usage: `t(lang, "menu.welcome")` or `t(lang, "shop.productCount", count)`.
 */

export type Lang = "uz" | "ru" | "en";

export const LANGUAGES: { id: Lang; label: string }[] = [
  { id: "uz", label: "🇺🇿 O'zbekcha" },
  { id: "ru", label: "🇷🇺 Русский" },
  { id: "en", label: "🇬🇧 English" },
];

export function languageLabel(lang: Lang): string {
  return LANGUAGES.find((l) => l.id === lang)?.label ?? lang;
}

type Entry = string | ((...args: never[]) => string);
type Dict = Record<Lang, Entry>;

const MESSAGES = {
  // --- language selection ---
  "lang.prompt": {
    uz: "Tilni tanlang:",
    ru: "Выберите язык:",
    en: "Choose your language:",
  },
  "lang.changed": {
    uz: "Til o'zgartirildi.",
    ru: "Язык изменён.",
    en: "Language updated.",
  },

  // --- main menu (menu.ts) ---
  "menu.welcome": {
    uz: "👋 *Post2Shop*ga xush kelibsiz!\n\nNima qilmoqchisiz?",
    ru: "👋 Добро пожаловать в *Post2Shop*!\n\nЧто хотите сделать?",
    en: "👋 Welcome to Post2Shop!\n\nWhat do you want to do?",
  },
  "menu.btn.createWebsite": {
    uz: "🌐 Veb-sayt yaratish",
    ru: "🌐 Создать сайт",
    en: "🌐 Create Website",
  },
  "menu.btn.telegramPost": {
    uz: "📢 Telegram post yaratish",
    ru: "📢 Создать пост в Telegram",
    en: "📢 Create Telegram Post",
  },
  "menu.btn.connectChannel": {
    uz: "🔗 Kanal ulash",
    ru: "🔗 Подключить канал",
    en: "🔗 Connect Channel",
  },
  "menu.btn.myShops": {
    uz: "⚙️ Do'konlarim",
    ru: "⚙️ Мои магазины",
    en: "⚙️ My shops",
  },
  "menu.btn.myProducts": {
    uz: "📦 Mahsulotlarim",
    ru: "📦 Мои товары",
    en: "📦 My Products",
  },
  "menu.btn.settings": {
    uz: "⚙️ Sozlamalar",
    ru: "⚙️ Настройки",
    en: "⚙️ Settings",
  },
  "menu.btn.help": {
    uz: "❓ Yordam",
    ru: "❓ Помощь",
    en: "❓ Help",
  },
  "menu.btn.language": {
    uz: "🌐 Til",
    ru: "🌐 Язык",
    en: "🌐 Language",
  },
  "menu.help": {
    uz: "*Post2Shop qanday ishlaydi*\n\n1. \"📢 Telegram kanalimni ulash\" orqali do'kon yarating va kanalni ulang\n2. Botni kanalingizga *administrator* qilib qo'shing\n3. Shundan keyin kanalga joylagan har bir mahsulot posti avtomatik ravishda do'koningizga qo'shiladi\n4. Mahsulotni tahrirlash/yashirish uchun /products dan foydalaning\n5. Barcha do'konlaringiz ro'yxati uchun /myshops\n\nEski postlarni import qilish uchun ularni shu botga *forward* qiling — bot tasdiqlashni so'raydi.\n\nBuyruqlar: /start /myshops /products /link /language /help /cancel",
    ru: "*Как работает Post2Shop*\n\n1. Через \"📢 Подключить мой канал\" создайте магазин и подключите канал\n2. Добавьте бота в канал как *администратора*\n3. После этого каждый пост с товаром автоматически добавляется в ваш магазин\n4. Используйте /products, чтобы редактировать/скрывать товары\n5. /myshops — список всех ваших магазинов\n\nЧтобы импортировать старые посты, перешлите их этому боту — он спросит подтверждение.\n\nКоманды: /start /myshops /products /link /language /help /cancel",
    en: "*How Post2Shop works*\n\n1. Use \"📢 Connect my Telegram channel\" to create a shop and connect a channel\n2. Add the bot to your channel as *administrator*\n3. From then on, every product post is automatically added to your shop\n4. Use /products to edit/hide products\n5. /myshops lists all your shops\n\nTo import old posts, forward them to this bot — it will ask for confirmation.\n\nCommands: /start /myshops /products /link /language /help /cancel",
  },
  "menu.cancelled": {
    uz: "Bekor qilindi.",
    ru: "Отменено.",
    en: "Cancelled.",
  },
  "menu.createWebsite.text": {
    uz: "Mahsulot veb-saytingizni shu yerda yarating:",
    ru: "Создайте сайт для товара здесь:",
    en: "Create your product website here:",
  },
  "menu.createWebsite.btn": {
    uz: "🌐 Website Generator'ni ochish",
    ru: "🌐 Открыть генератор сайта",
    en: "🌐 Open Website Generator",
  },
  "menu.idleHint": {
    uz: "Menyuni ko'rish uchun /start yozing.",
    ru: "Отправьте /start, чтобы открыть меню.",
    en: "Send /start to open the menu.",
  },

  // --- channel connect (channel-connect.ts) ---
  "connect.askName": {
    uz: "Kanalingizni ulaymiz! Avval do'kon nomini kiriting (masalan: *Nike House*).",
    ru: "Подключим ваш канал! Сначала введите название магазина (например: *Nike House*).",
    en: "Let's connect your channel! First, enter your shop name (e.g. *Nike House*).",
  },
  "connect.nameTooShort": {
    uz: "Kamida 2 belgidan iborat nom kiriting.",
    ru: "Введите название минимум из 2 символов.",
    en: "Please enter a name of at least 2 characters.",
  },
  "connect.askSlug": {
    uz: (suggestion: string) =>
      `Do'kon manzili (slug): \`${suggestion}\`\n\nShu manzil bilan roziligingiz bo'lsa "${suggestion}" deb yozing, aks holda boshqa variant kiriting (faqat lotin harf/raqam/tire).`,
    ru: (suggestion: string) =>
      `Адрес магазина (slug): \`${suggestion}\`\n\nЕсли согласны, напишите "${suggestion}", либо введите другой вариант (только латинские буквы, цифры, тире).`,
    en: (suggestion: string) =>
      `Shop address (slug): \`${suggestion}\`\n\nIf that works for you, type "${suggestion}", or enter a different one (letters, numbers, and hyphens only).`,
  },
  "connect.slugTaken": {
    uz: (slug: string) => `"${slug}" band. Boshqa variant kiriting.`,
    ru: (slug: string) => `"${slug}" уже занят. Введите другой вариант.`,
    en: (slug: string) => `"${slug}" is taken. Enter a different one.`,
  },
  "connect.askForward": {
    uz: (bot: string) =>
      `Ajoyib! Endi kanalni ulaymiz:\n\n1. @${bot} ni kanalingizga *administrator* qilib qo'shing.\n2. Kanaldan istalgan xabarni shu botga *forward* qiling (bu orqali botga qaysi kanal ekanligini bildirasiz).\n\nBotni admin qilib qo'shgach, kanaldagi istalgan postni forward qiling.`,
    ru: (bot: string) =>
      `Отлично! Теперь подключим канал:\n\n1. Добавьте @${bot} в ваш канал как *администратора*.\n2. Перешлите этому боту любое сообщение из канала (так бот узнает, какой это канал).\n\nПосле добавления бота админом, перешлите любой пост из канала.`,
    en: (bot: string) =>
      `Great! Now let's connect the channel:\n\n1. Add @${bot} to your channel as *administrator*.\n2. Forward any message from the channel to this bot (that's how it identifies the channel).\n\nOnce the bot is an admin, forward any post from the channel.`,
  },
  "connect.notAdmin": {
    uz: (bot: string, channel: string) =>
      `⚠️ @${bot} hali "${channel}" kanalida administrator emas. Botni admin qilib qo'shing, so'ng kanaldan xabarni yana forward qiling.`,
    ru: (bot: string, channel: string) =>
      `⚠️ @${bot} ещё не администратор канала "${channel}". Добавьте бота админом и перешлите сообщение снова.`,
    en: (bot: string, channel: string) =>
      `⚠️ @${bot} isn't an administrator of "${channel}" yet. Add the bot as admin, then forward a message again.`,
  },
  "connect.error": {
    uz: (msg: string) => `Xatolik: ${msg}. Qaytadan /start bosing.`,
    ru: (msg: string) => `Ошибка: ${msg}. Отправьте /start ещё раз.`,
    en: (msg: string) => `Error: ${msg}. Send /start again.`,
  },
  "connect.success": {
    uz: (url: string) =>
      `✅ Kanal ulandi!\n\nEndi kanalingizga oddiy tarzda mahsulot post qiling — men avtomatik ravishda ularni onlayn do'koningizga qo'shaman.\n\nDo'kon: ${url}`,
    ru: (url: string) =>
      `✅ Канал подключён!\n\nТеперь просто публикуйте товары в канал как обычно — я автоматически добавлю их в ваш магазин.\n\nМагазин: ${url}`,
    en: (url: string) =>
      `✅ Channel connected!\n\nFrom now on, just post products to your Telegram channel normally. I will automatically add them to your online store.\n\nYour store: ${url}`,
  },
  "connect.openStoreBtn": {
    uz: "🌐 Do'konni ochish",
    ru: "🌐 Открыть магазин",
    en: "🌐 Open Store",
  },
  "connect.notConnected": {
    uz: "Bu kanal hali hech qanday do'konga ulanmagan. Avval /start → \"📢 Telegram kanalimni ulash\" orqali ulang.",
    ru: "Этот канал ещё не подключён ни к одному магазину. Сначала подключите его через /start → \"📢 Подключить мой канал\".",
    en: "This channel isn't connected to any shop yet. First connect it via /start → \"📢 Connect my Telegram channel\".",
  },
  "connect.importPrompt": {
    uz: (shop: string) => `Bu mahsulotni *${shop}* do'koniga import qilaymi?`,
    ru: (shop: string) => `Импортировать этот товар в магазин *${shop}*?`,
    en: (shop: string) => `Import this product into *${shop}*?`,
  },
  "connect.importBtn": {
    uz: "✅ Import",
    ru: "✅ Импортировать",
    en: "✅ Import",
  },
  "connect.cancelBtn": {
    uz: "❌ Bekor qilish",
    ru: "❌ Отмена",
    en: "❌ Cancel",
  },
  "connect.importExpired": {
    uz: "Bu so'rov muddati tugagan.",
    ru: "Срок этого запроса истёк.",
    en: "This request has expired.",
  },
  "connect.importFailed": {
    uz: (reason: string) => `⚠️ Import qilib bo'lmadi: ${reason}`,
    ru: (reason: string) => `⚠️ Не удалось импортировать: ${reason}`,
    en: (reason: string) => `⚠️ Couldn't import: ${reason}`,
  },
  "connect.imported": {
    uz: "✅ Mahsulot import qilindi.",
    ru: "✅ Товар импортирован.",
    en: "✅ Product imported.",
  },

  // --- shop commands (shop-commands.ts) ---
  "shops.none": {
    uz: "Sizda hali Telegram orqali ulangan do'kon yo'q. /start bosing.",
    ru: "У вас пока нет магазина, подключённого через Telegram. Отправьте /start.",
    en: "You don't have a shop connected via Telegram yet. Send /start.",
  },
  "shops.productCount": {
    uz: (n: number) => `${n} ta mahsulot`,
    ru: (n: number) => `Товаров: ${n}`,
    en: (n: number) => `${n} product${n === 1 ? "" : "s"}`,
  },
  "shops.openShopBtn": {
    uz: "🌐 Do'konni ochish",
    ru: "🌐 Открыть магазин",
    en: "🌐 Open Shop",
  },
  "shops.productsBtn": {
    uz: "📦 Mahsulotlar",
    ru: "📦 Товары",
    en: "📦 Products",
  },
  "shops.settingsBtn": {
    uz: "⚙️ Sozlamalar (dashboard)",
    ru: "⚙️ Настройки (dashboard)",
    en: "⚙️ Settings (dashboard)",
  },
  "shops.noProducts": {
    uz: "Bu do'konda hali mahsulot yo'q.",
    ru: "В этом магазине пока нет товаров.",
    en: "This shop has no products yet.",
  },
  "shops.recentProducts": {
    uz: (n: number) => `Oxirgi ${n} ta mahsulot:`,
    ru: (n: number) => `Последние ${n} товаров:`,
    en: (n: number) => `Last ${n} products:`,
  },
  "shops.whichShop": {
    uz: "Qaysi do'kon?",
    ru: "Какой магазин?",
    en: "Which shop?",
  },

  // --- product commands (product-commands.ts) ---
  "product.notFound": {
    uz: "Bu mahsulot topilmadi yoki sizga tegishli emas.",
    ru: "Товар не найден или вам не принадлежит.",
    en: "That product wasn't found or doesn't belong to you.",
  },
  "product.editMenuTitle": {
    uz: (name: string) => `*${name}* — nimani tahrirlaymiz?`,
    ru: (name: string) => `*${name}* — что изменить?`,
    en: (name: string) => `*${name}* — what would you like to edit?`,
  },
  "product.field.name": { uz: "Nomi", ru: "Название", en: "Name" },
  "product.field.price": { uz: "Narxi", ru: "Цена", en: "Price" },
  "product.field.description": { uz: "Tavsif", ru: "Описание", en: "Description" },
  "product.field.availability": { uz: "Mavjudligi", ru: "Наличие", en: "Availability" },
  "product.field.delivery": { uz: "Yetkazib berish", ru: "Доставка", en: "Delivery" },
  "product.field.contact": { uz: "Kontakt", ru: "Контакт", en: "Contact" },
  "product.chooseAvailability": {
    uz: "Mahsulot holatini tanlang:",
    ru: "Выберите статус наличия:",
    en: "Choose the stock status:",
  },
  "product.inStockBtn": { uz: "✅ Mavjud", ru: "✅ В наличии", en: "✅ In stock" },
  "product.outOfStockBtn": { uz: "🚫 Tugagan", ru: "🚫 Нет в наличии", en: "🚫 Out of stock" },
  "product.promptName": {
    uz: "Yangi nomini yozing:",
    ru: "Напишите новое название:",
    en: "Type the new name:",
  },
  "product.promptPrice": {
    uz: "Yangi narxini yozing (faqat raqam, masalan: 850000):",
    ru: "Напишите новую цену (только число, например: 850000):",
    en: "Type the new price (numbers only, e.g. 850000):",
  },
  "product.promptDescription": {
    uz: "Yangi tavsifni yozing:",
    ru: "Напишите новое описание:",
    en: "Type the new description:",
  },
  "product.promptDelivery": {
    uz: "Yangi yetkazib berish ma'lumotini yozing:",
    ru: "Напишите новую информацию о доставке:",
    en: "Type the new delivery info:",
  },
  "product.promptContact": {
    uz: "Yangi kontaktni yozing (masalan: @sellername):",
    ru: "Напишите новый контакт (например: @sellername):",
    en: "Type the new contact (e.g. @sellername):",
  },
  "product.invalidPrice": {
    uz: "Iltimos, faqat raqam kiriting (masalan: 750000).",
    ru: "Пожалуйста, введите только число (например: 750000).",
    en: "Please enter numbers only (e.g. 750000).",
  },
  "product.markedInStock": {
    uz: "✅ Mavjud deb belgilandi.",
    ru: "✅ Отмечено как «в наличии».",
    en: "✅ Marked as in stock.",
  },
  "product.markedOutOfStock": {
    uz: "🚫 Tugagan deb belgilandi.",
    ru: "🚫 Отмечено как «нет в наличии».",
    en: "🚫 Marked as out of stock.",
  },
  "product.hidden": {
    uz: "🙈 Mahsulot yashirildi.",
    ru: "🙈 Товар скрыт.",
    en: "🙈 Product hidden.",
  },
  "product.shown": {
    uz: "👁 Mahsulot ko'rsatildi.",
    ru: "👁 Товар снова виден.",
    en: "👁 Product shown.",
  },
  "product.priceSavedThenAskName": {
    uz: "✅ Narx saqlandi.",
    ru: "✅ Цена сохранена.",
    en: "✅ Price saved.",
  },
  "product.updated": {
    uz: "✅ Yangilandi.",
    ru: "✅ Обновлено.",
    en: "✅ Updated.",
  },

  // --- shared product card (product-format.ts) ---
  "productCard.noPrice": {
    uz: "narx ko'rsatilmagan",
    ru: "цена не указана",
    en: "price not set",
  },
  "productCard.viewBtn": { uz: "🌐 Ko'rish", ru: "🌐 Смотреть", en: "🌐 View" },
  "productCard.editBtn": { uz: "✏️ Tahrirlash", ru: "✏️ Изменить", en: "✏️ Edit" },
  "productCard.hideBtn": { uz: "🙈 Yashirish", ru: "🙈 Скрыть", en: "🙈 Hide" },
  "productCard.showBtn": { uz: "👁 Ko'rsatish", ru: "👁 Показать", en: "👁 Show" },
  "productCard.notFound": {
    uz: "Mahsulot topilmadi.",
    ru: "Товар не найден.",
    en: "Product not found.",
  },
  "productCard.missingPrice": {
    uz: "⚠️ Bitta narsa yetishmayapti.\n\nNarxi qancha? (faqat raqam, masalan: 750000)",
    ru: "⚠️ Не хватает одной детали.\n\nКакая цена? (только число, например: 750000)",
    en: "⚠️ I need one more detail.\n\nWhat's the price? (numbers only, e.g. 750000)",
  },
  "productCard.missingName": {
    uz: "⚠️ Bitta narsa yetishmayapti.\n\nMahsulot nomi qanday?",
    ru: "⚠️ Не хватает одной детали.\n\nКак называется товар?",
    en: "⚠️ I need one more detail.\n\nWhat's the product name?",
  },

  // --- channel post ingestion (channel-posts.ts) ---
  "channelPost.processing": {
    uz: "⏳ Mahsulot aniqlandi. Qayta ishlanmoqda...",
    ru: "⏳ Товар обнаружен. Обрабатываю...",
    en: "⏳ Product detected. Processing...",
  },
  "channelPost.added": {
    uz: "✅ Mahsulot qo'shildi",
    ru: "✅ Товар добавлен",
    en: "✅ Product added",
  },
  "channelPost.couldNotUnderstand": {
    uz: (reason: string) =>
      `⚠️ Ushbu postni tushuna olmadim.\n\n${reason}\n\nMahsulot nomi va narxini aniqroq yozib, qaytadan urinib ko'ring, yoki /products orqali qo'lda tahrirlang.`,
    ru: (reason: string) =>
      `⚠️ Не удалось разобрать этот пост.\n\n${reason}\n\nПопробуйте указать название и цену яснее, либо отредактируйте вручную через /products.`,
    en: (reason: string) =>
      `⚠️ I couldn't understand this post.\n\n${reason}\n\nTry writing the name and price more clearly, or edit it manually via /products.`,
  },
  "channelPost.edited": {
    uz: "♻️ Mahsulot yangilandi (kanal postidan).",
    ru: "♻️ Товар обновлён (из отредактированного поста).",
    en: "♻️ Product updated (from the edited channel post).",
  },
  "channelPost.connectCodeSuccess": {
    uz: (channel: string, shop: string) =>
      `✅ Kanal ulandi: *${channel}*\n\n"${shop}" do'koningiz endi shu kanaldagi postlarni avtomatik kuzatadi.`,
    ru: (channel: string, shop: string) =>
      `✅ Канал подключён: *${channel}*\n\nВаш магазин "${shop}" теперь автоматически отслеживает посты в этом канале.`,
    en: (channel: string, shop: string) =>
      `✅ Channel connected: *${channel}*\n\nYour shop "${shop}" now automatically tracks posts in this channel.`,
  },

  // --- account link (account-link.ts) ---
  "link.noShop": {
    uz: "Sizda hali Telegram orqali ulangan do'kon yo'q. /start bosing.",
    ru: "У вас пока нет магазина, подключённого через Telegram. Отправьте /start.",
    en: "You don't have a shop connected via Telegram yet. Send /start.",
  },
  "link.code": {
    uz: (code: string, url: string) =>
      `🔑 Dashboard uchun bir martalik kod: \`${code}\`\n\n${url}/onboarding/link saytiga o'ting, saytga kiring (ro'yxatdan o'ting) va shu kodni kiriting. Kod 15 daqiqa amal qiladi.\n\nEslatma: dashboard ixtiyoriy — kundalik ishlar (mahsulot qo'shish/tahrirlash) uchun shart emas.`,
    ru: (code: string, url: string) =>
      `🔑 Одноразовый код для панели управления: \`${code}\`\n\nПерейдите на ${url}/onboarding/link, войдите (или зарегистрируйтесь) и введите этот код. Код действует 15 минут.\n\nПримечание: панель управления не обязательна для повседневных задач (добавление/редактирование товаров).`,
    en: (code: string, url: string) =>
      `🔑 One-time dashboard code: \`${code}\`\n\nGo to ${url}/onboarding/link, log in (or sign up), and enter this code. It's valid for 15 minutes.\n\nNote: the dashboard is optional — not required for everyday tasks (adding/editing products).`,
  },

  // --- Telegram post composer (post-composer.ts) ---
  "composer.askImage": {
    uz: "1/6. Mahsulot rasmini yuboring.\n\n(Rasmsiz davom etish uchun /skip yozing.)",
    ru: "1/6. Отправьте фото товара.\n\n(Чтобы продолжить без фото, напишите /skip.)",
    en: "1/6. Send the product image.\n\n(Type /skip to continue without one.)",
  },
  "composer.askName": {
    uz: "2/6. Mahsulot nomi?",
    ru: "2/6. Название товара?",
    en: "2/6. Product name?",
  },
  "composer.askPrice": {
    uz: "3/6. Narxi? (faqat raqam, masalan: 750000)",
    ru: "3/6. Цена? (только число, например: 750000)",
    en: "3/6. Price? (numbers only, e.g. 750000)",
  },
  "composer.askInfo": {
    uz: "4/6. Qisqacha ma'lumot qo'shing (tavsif).\n\n(O'tkazib yuborish uchun /skip yozing.)",
    ru: "4/6. Добавьте краткое описание.\n\n(Чтобы пропустить, напишите /skip.)",
    en: "4/6. Add a short product description.\n\n(Type /skip to skip.)",
  },
  "composer.askSizes": {
    uz: "5/6. O'lcham/rang bormi? (ixtiyoriy)\n\nMasalan: 40, 41, 42 / Qora, Oq\n(chapda o'lchamlar, \"/\" dan keyin ranglar — ranglar bo'lmasa shart emas)\n\n(O'tkazib yuborish uchun /skip yozing.)",
    ru: "5/6. Есть размеры/цвета? (необязательно)\n\nНапример: 40, 41, 42 / Чёрный, Белый\n(слева размеры, после \"/\" цвета — цвета не обязательны)\n\n(Чтобы пропустить, напишите /skip.)",
    en: "5/6. Sizes/colors? (optional)\n\nE.g.: 40, 41, 42 / Black, White\n(sizes on the left, colors after \"/\" — colors are optional)\n\n(Type /skip to skip.)",
  },
  "composer.askDelivery": {
    uz: "6/6. Yetkazib berish haqida ma'lumot? (ixtiyoriy)\n\n(O'tkazib yuborish uchun /skip yozing.)",
    ru: "6/6. Информация о доставке? (необязательно)\n\n(Чтобы пропустить, напишите /skip.)",
    en: "6/6. Delivery info? (optional)\n\n(Type /skip to skip.)",
  },
  "composer.chooseStyle": {
    uz: "Uslubni tanlang:",
    ru: "Выберите стиль:",
    en: "Choose a style:",
  },
  "composer.generating": {
    uz: "✨ Premium post tayyorlanmoqda...",
    ru: "✨ Готовлю премиальный пост...",
    en: "✨ Generating your premium post...",
  },
  "composer.sendToChannelBtn": { uz: "✅ Kanalga yuborish", ru: "✅ Отправить в канал", en: "✅ Send to Channel" },
  "composer.editBtn": { uz: "✏️ Tahrirlash", ru: "✏️ Изменить", en: "✏️ Edit" },
  "composer.regenerateBtn": { uz: "🔄 Qayta yaratish", ru: "🔄 Сгенерировать заново", en: "🔄 Regenerate" },
  "composer.changeStyleBtn": { uz: "🎨 Uslubni almashtirish", ru: "🎨 Сменить стиль", en: "🎨 Change Style" },
  "composer.cancelBtn": { uz: "❌ Bekor qilish", ru: "❌ Отмена", en: "❌ Cancel" },
  "composer.editWhat": {
    uz: "Nimani tahrirlaymiz?",
    ru: "Что изменить?",
    en: "What would you like to edit?",
  },
  "composer.whichChannel": {
    uz: "Qaysi kanalga yuboraman?",
    ru: "В какой канал опубликовать?",
    en: "Where should I publish?",
  },
  "composer.noChannel": {
    uz: "Sizda ulangan kanal yo'q. Avval \"🔗 Kanalimni ulash\" orqali kanal ulang.",
    ru: "У вас нет подключённого канала. Сначала подключите канал через \"🔗 Подключить мой канал\".",
    en: "You don't have a connected channel yet. Connect one first via \"🔗 Connect My Channel\".",
  },
  "composer.publishing": {
    uz: "📤 Kanalga joylanmoqda...",
    ru: "📤 Публикую в канал...",
    en: "📤 Publishing to channel...",
  },
  "composer.publishedSuccess": {
    uz: "✅ Muvaffaqiyatli joylandi",
    ru: "✅ Успешно опубликовано",
    en: "✅ Published successfully",
  },
  "composer.publishFailed": {
    uz: (reason: string) => `⚠️ Joylab bo'lmadi: ${reason}`,
    ru: (reason: string) => `⚠️ Не удалось опубликовать: ${reason}`,
    en: (reason: string) => `⚠️ Couldn't publish: ${reason}`,
  },
  "composer.viewPostBtn": { uz: "👁 Postni ko'rish", ru: "👁 Смотреть пост", en: "👁 View Post" },
  "composer.createAnotherBtn": { uz: "➕ Yana yaratish", ru: "➕ Создать ещё", en: "➕ Create Another" },
  "composer.cancelled": {
    uz: "Bekor qilindi. Boshqatdan boshlash uchun menyudan \"📢 Telegram post yaratish\"ni tanlang.",
    ru: "Отменено. Чтобы начать заново, выберите в меню \"📢 Создать пост в Telegram\".",
    en: "Cancelled. Pick \"📢 Telegram Channel Post\" from the menu to start again.",
  },
  "composer.invalidPrice": {
    uz: "Iltimos, faqat raqam kiriting (masalan: 750000).",
    ru: "Пожалуйста, введите только число (например: 750000).",
    en: "Please enter numbers only (e.g. 750000).",
  },

  // --- product library (My Products) ---
  "library.websiteBtn": { uz: "🌐 Veb-sayt", ru: "🌐 Сайт", en: "🌐 Website" },
  "library.telegramBtn": { uz: "📢 Telegram post", ru: "📢 Пост в Telegram", en: "📢 Telegram Post" },
  "library.deleteBtn": { uz: "🗑 O'chirish", ru: "🗑 Удалить", en: "🗑 Delete" },
  "library.confirmDeleteBtn": { uz: "🗑 Ha, o'chirish", ru: "🗑 Да, удалить", en: "🗑 Yes, delete" },
  "library.confirmDelete": {
    uz: "Rostdan ham o'chirilsinmi? Bu amalni ortga qaytarib bo'lmaydi.",
    ru: "Точно удалить? Это действие необратимо.",
    en: "Delete this product? This can't be undone.",
  },
  "library.deleted": {
    uz: "🗑 Mahsulot o'chirildi.",
    ru: "🗑 Товар удалён.",
    en: "🗑 Product deleted.",
  },
  "library.none": {
    uz: "Sizda hali saqlangan mahsulot yo'q. \"🌐 Mahsulot veb-sayti\" yoki \"📢 Telegram post yaratish\" orqali birinchisini yarating.",
    ru: "У вас пока нет сохранённых товаров. Создайте первый через \"🌐 Веб-сайт товара\" или \"📢 Создать пост в Telegram\".",
    en: "You don't have any saved products yet. Create your first one via \"🌐 Product Website\" or \"📢 Telegram Channel Post\".",
  },
  "library.generatingWebsite": {
    uz: "✨ Veb-sayt tayyorlanmoqda...",
    ru: "✨ Готовлю сайт...",
    en: "✨ Generating your website...",
  },
  "library.websiteReady": {
    uz: (url: string) => `✅ Veb-sayt tayyor!\n\n${url}`,
    ru: (url: string) => `✅ Сайт готов!\n\n${url}`,
    en: (url: string) => `✅ Website ready!\n\n${url}`,
  },
} as const satisfies Record<string, Dict>;

type MessageKey = keyof typeof MESSAGES;

export function t<K extends MessageKey>(
  lang: Lang,
  key: K,
  ...args: (typeof MESSAGES)[K][Lang] extends (...a: infer A) => string ? A : []
): string {
  const entry = MESSAGES[key][lang] ?? MESSAGES[key].uz;
  if (typeof entry === "function") {
    return (entry as (...a: unknown[]) => string)(...args);
  }
  return entry as string;
}
