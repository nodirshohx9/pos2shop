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

/**
 * Maps the classified publish-error codes from
 * lib/telegram/post-generation.ts (BOT_NOT_ADMIN / NO_POST_PERMISSION /
 * CHANNEL_NOT_FOUND / UNKNOWN) to a clear, seller-facing sentence. Never
 * shows a raw Telegram API error.
 */
function translatePublishError(code: string, lang: Lang): string {
  const table: Record<string, Record<Lang, string>> = {
    BOT_NOT_ADMIN: {
      uz: "Post2Shop bu kanalda administrator emas.",
      ru: "Post2Shop не является администратором этого канала.",
      en: "Post2Shop is not an administrator of this channel.",
    },
    NO_POST_PERMISSION: {
      uz: "Iltimos, Post2Shop uchun xabar joylash ruxsatini yoqing.",
      ru: "Пожалуйста, включите для Post2Shop разрешение публиковать сообщения.",
      en: "Please enable permission for Post2Shop to post messages.",
    },
    CHANNEL_NOT_FOUND: {
      uz: "Bu kanalni topa olmadim.",
      ru: "Не удалось найти этот канал.",
      en: "I couldn't find this channel.",
    },
    UNKNOWN: {
      uz: "Noma'lum xatolik yuz berdi. Birozdan so'ng qayta urinib ko'ring.",
      ru: "Произошла неизвестная ошибка. Попробуйте немного позже.",
      en: "An unknown error occurred. Please try again shortly.",
    },
  };
  return (table[code] ?? table.UNKNOWN)[lang];
}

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
    uz: "📢 Mahsulot posti yaratish",
    ru: "📢 Создать пост о товаре",
    en: "📢 Create Product Post",
  },
  "menu.btn.connectChannel": {
    uz: "🔗 Kanal ulash",
    ru: "🔗 Подключить канал",
    en: "🔗 Connect Channel",
  },
  "menu.btn.myChannels": {
    uz: "📺 Kanallarim",
    ru: "📺 Мои каналы",
    en: "📺 My Channels",
  },
  "menu.btn.howItWorks": {
    uz: "❓ Qanday ishlaydi",
    ru: "❓ Как это работает",
    en: "❓ How it works",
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
  "connect.nameTooShort": {
    uz: "Kamida 2 belgidan iborat nom kiriting.",
    ru: "Введите название минимум из 2 символов.",
    en: "Please enter a name of at least 2 characters.",
  },
  "connect.cancelBtn": {
    uz: "❌ Bekor qilish",
    ru: "❌ Отмена",
    en: "❌ Cancel",
  },
  "connect.instructions": {
    // Plain text (no Markdown emphasis) — the bot username is interpolated
    // in here, and Telegram's Markdown parser treats a bare "_" as an
    // unmatched italic marker, so "@post2shop_bot" inside a *bold* message
    // reliably crashed sendMessage with "can't find end of the entity".
    uz: (bot: string) =>
      `1. Telegram kanalingizni oching\n2. @${bot} ni administrator qilib qo'shing\n3. Unga xabar joylash (post messages) ruxsatini bering\n4. Shu yerga qayting\n5. Kanaldan istalgan yaqinda joylangan xabarni menga forward qiling\n\nAgar kanalingiz ochiq (public) bo'lsa, uning @username'ini ham yuborishingiz mumkin.`,
    ru: (bot: string) =>
      `1. Откройте ваш Telegram-канал\n2. Добавьте @${bot} как администратора\n3. Дайте ему разрешение публиковать сообщения\n4. Вернитесь сюда\n5. Перешлите мне любое недавнее сообщение из этого канала\n\nЕсли ваш канал публичный, можно также отправить его @username.`,
    en: (bot: string) =>
      `1. Open your Telegram channel\n2. Add @${bot} as an administrator\n3. Give it permission to post messages\n4. Return here\n5. Forward any recent message from that channel to me\n\nIf your channel is public, you may also send its @username.`,
  },
  "connect.showInstructionsBtn": {
    uz: "📖 Ko'rsatmalarni qayta ko'rish",
    ru: "📖 Показать инструкцию снова",
    en: "📖 Show Instructions Again",
  },
  "connect.checkAgainBtn": {
    uz: "🔄 Qayta tekshirish",
    ru: "🔄 Проверить снова",
    en: "🔄 Check Again",
  },
  "connect.createPostBtn": {
    uz: "📢 Post yaratish",
    ru: "📢 Создать пост",
    en: "📢 Create Post",
  },
  "connect.connectAnotherBtn": {
    uz: "➕ Yana kanal ulash",
    ru: "➕ Подключить ещё канал",
    en: "➕ Connect Another Channel",
  },
  "connect.channelNotFound": {
    uz: "⚠️ Bu kanalni topa olmadim. Iltimos, kanal @username'ini tekshiring yoki xabarni qaytadan forward qiling.",
    ru: "⚠️ Не удалось найти этот канал. Проверьте @username канала или перешлите сообщение ещё раз.",
    en: "⚠️ I couldn't find this channel. Please check the @username or forward a message again.",
  },
  "connect.notAdminDetailed": {
    uz: (bot: string) =>
      `⚠️ Kanalni ko'ryapman, lekin hali u yerga post qila olmayman.\n\nIltimos, @${bot} ni administrator qiling va unga xabar joylash ruxsatini bering.`,
    ru: (bot: string) =>
      `⚠️ Я вижу канал, но пока не могу туда публиковать.\n\nПожалуйста, добавьте @${bot} как администратора и разрешите ему публиковать сообщения.`,
    en: (bot: string) =>
      `⚠️ I can see the channel, but I cannot publish there yet.\n\nPlease add @${bot} as an administrator and allow it to post messages.`,
  },
  "connect.alreadyConnectedElsewhere": {
    uz: "⚠️ Bu kanal allaqachon boshqa do'konga ulangan.",
    ru: "⚠️ Этот канал уже подключён к другому магазину.",
    en: "⚠️ This channel is already connected to a different store.",
  },
  "connect.error": {
    uz: (msg: string) => `Xatolik: ${msg}. Qaytadan urinib ko'ring.`,
    ru: (msg: string) => `Ошибка: ${msg}. Попробуйте ещё раз.`,
    en: (msg: string) => `Error: ${msg}. Please try again.`,
  },
  "connect.success": {
    // Plain text — `title` is the seller's own channel title, arbitrary text
    // that can contain Markdown special characters (_, *, `, [) and crash
    // sendMessage's entity parser if wrapped in *bold*.
    uz: (title: string, username: string) =>
      `✅ Kanal ulandi!\n\nKanal:\n${title}\n${username}\n\nEndi men tayyorlagan postlarni to'g'ridan-to'g'ri shu kanalga joylay olaman.`,
    ru: (title: string, username: string) =>
      `✅ Канал подключён!\n\nКанал:\n${title}\n${username}\n\nТеперь я могу публиковать сгенерированные посты прямо в этот канал.`,
    en: (title: string, username: string) =>
      `✅ Channel connected!\n\nChannel:\n${title}\n${username}\n\nFrom now on I can publish generated posts directly to this channel.`,
  },
  "connect.notConnected": {
    uz: "Bu kanal hali hech qanday do'konga ulanmagan. Avval \"🔗 Kanal ulash\" orqali ulang.",
    ru: "Этот канал ещё не подключён ни к одному магазину. Сначала подключите его через \"🔗 Подключить канал\".",
    en: "This channel isn't connected to any shop yet. First connect it via \"🔗 Connect Channel\".",
  },
  "connect.importPrompt": {
    uz: (shop: string) => `Bu mahsulotni "${shop}" do'koniga import qilaymi?`,
    ru: (shop: string) => `Импортировать этот товар в магазин "${shop}"?`,
    en: (shop: string) => `Import this product into "${shop}"?`,
  },
  "connect.importBtn": {
    uz: "✅ Import",
    ru: "✅ Импортировать",
    en: "✅ Import",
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

  // --- My Channels (channels-list.ts) ---
  "channels.title": {
    uz: "📺 Kanallarim",
    ru: "📺 Мои каналы",
    en: "📺 My Channels",
  },
  "channels.none": {
    uz: "Siz hali kanal ulamagansiz.",
    ru: "Вы ещё не подключили ни одного канала.",
    en: "You haven't connected a channel yet.",
  },
  "channels.disconnectBtn": {
    uz: "🗑 Uzish",
    ru: "🗑 Отключить",
    en: "🗑 Disconnect",
  },
  "channels.disconnected": {
    uz: "Kanal uzildi.",
    ru: "Канал отключён.",
    en: "Channel disconnected.",
  },
  "channels.cannotPostWarning": {
    uz: " ⚠️ post qila olmayman",
    ru: " ⚠️ не могу публиковать",
    en: " ⚠️ can't post",
  },

  // --- How it works ---
  "howItWorks.text": {
    uz: "*Post yaratish:*\n1. Mahsulot rasmini yuboring\n2. Nomini kiriting\n3. Rang/o'lchamni qo'shing (kerak bo'lsa)\n4. O'zingizning narxingizni kiriting\n5. Yetkazib berishni tanlang\n6. Buyurtma uchun kontaktni qo'shing\n7. Uslubni tanlang\n8. Ko'rib chiqing\n9. Joylang\n\n*Kanal ulash:*\n1. Post2ShopBotni kanalga qo'shing\n2. Uni administrator qiling\n3. Xabar joylash ruxsatini bering\n4. Kanaldan bir xabarni botga forward qiling\n5. Tayyor!",
    ru: "*Создание поста:*\n1. Отправьте фото товара\n2. Введите название\n3. Добавьте цвет/размер (если нужно)\n4. Введите свою цену\n5. Выберите доставку\n6. Добавьте контакт для заказа\n7. Выберите стиль\n8. Просмотрите\n9. Опубликуйте\n\n*Подключение канала:*\n1. Добавьте Post2ShopBot в канал\n2. Сделайте его администратором\n3. Разрешите публикацию сообщений\n4. Перешлите боту одно сообщение из канала\n5. Готово!",
    en: "*How to create a post:*\n1. Send product photo\n2. Enter product name\n3. Add color / size if applicable\n4. Enter your own selling price\n5. Select delivery\n6. Add order contact\n7. Choose style\n8. Preview\n9. Publish\n\n*How to connect a channel:*\n1. Add Post2ShopBot to your channel\n2. Make it administrator\n3. Allow posting messages\n4. Forward a channel message to the bot\n5. Done!",
  },

  // --- product commands (product-commands.ts) ---
  "product.notFound": {
    uz: "Bu mahsulot topilmadi yoki sizga tegishli emas.",
    ru: "Товар не найден или вам не принадлежит.",
    en: "That product wasn't found or doesn't belong to you.",
  },
  "product.editMenuTitle": {
    uz: (name: string) => `"${name}" — nimani tahrirlaymiz?`,
    ru: (name: string) => `"${name}" — что изменить?`,
    en: (name: string) => `"${name}" — what would you like to edit?`,
  },
  "product.field.name": { uz: "Nomi", ru: "Название", en: "Name" },
  "product.field.price": { uz: "Narxi", ru: "Цена", en: "Price" },
  "product.field.description": { uz: "Tavsif", ru: "Описание", en: "Description" },
  "product.field.availability": { uz: "Mavjudligi", ru: "Наличие", en: "Availability" },
  "product.field.delivery": { uz: "Yetkazib berish", ru: "Доставка", en: "Delivery" },
  "product.field.contact": { uz: "Kontakt", ru: "Контакт", en: "Contact" },
  "product.field.color": { uz: "Rang", ru: "Цвет", en: "Color" },
  "product.field.sizes": { uz: "O'lchamlar", ru: "Размеры", en: "Sizes" },
  "product.field.caption": { uz: "Matn", ru: "Текст", en: "Caption" },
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
      `✅ Kanal ulandi: ${channel}\n\n"${shop}" do'koningiz endi shu kanaldagi postlarni avtomatik kuzatadi.`,
    ru: (channel: string, shop: string) =>
      `✅ Канал подключён: ${channel}\n\nВаш магазин "${shop}" теперь автоматически отслеживает посты в этом канале.`,
    en: (channel: string, shop: string) =>
      `✅ Channel connected: ${channel}\n\nYour shop "${shop}" now automatically tracks posts in this channel.`,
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
  "composer.intro": {
    uz: "📦 Mahsulot haqida hammasini BITTA xabarda yuboring — rasm bilan yoki rasmsiz.\n\nMisol:\nNike Air Max 270\n850000 so'm\nQora, 40-42 razmer\nToshkent bo'ylab yetkazib berish bor\n@nodirshop\n\n*Majburiy:* nomi va narxi.\n*Ixtiyoriy:* rang, o'lcham, yetkazib berish, kontakt — yozmasangiz ham bo'ladi, keyin \"✏️ Tahrirlash\" orqali qo'shish mumkin.",
    ru: "📦 Отправьте всю информацию о товаре ОДНИМ сообщением — с фото или без.\n\nПример:\nNike Air Max 270\n850000 сум\nЧёрный, размеры 40-42\nДоставка по Ташкенту есть\n@nodirshop\n\n*Обязательно:* название и цена.\n*Необязательно:* цвет, размер, доставка, контакт — можно не указывать, добавите позже через \"✏️ Изменить\".",
    en: "📦 Send everything about the product in ONE message — with or without a photo.\n\nExample:\nNike Air Max 270\n850000 so'm\nBlack, sizes 40-42\nDelivery available across Tashkent\n@nodirshop\n\n*Required:* name and price.\n*Optional:* color, size, delivery, contact — skip them and add later via \"✏️ Edit\".",
  },
  "composer.askName": {
    uz: "📝 Mahsulot nomi?\n\nMasalan: Nike Air Max 270",
    ru: "📝 Название товара?\n\nНапример: Nike Air Max 270",
    en: "📝 Product name?\n\nExample: Nike Air Max 270",
  },
  "composer.askPrice": {
    uz: "💰 Narxi?\n\nMasalan: 750000, 750 000 so'm, $99",
    ru: "💰 Цена?\n\nНапример: 750000, 750 000 сум, $99",
    en: "💰 Price?\n\nExamples: 750000, 750 000 so'm, $99",
  },
  "composer.askContact": {
    uz: "📩 Buyurtma uchun mijozlar kimga murojaat qilsin?\n\nTelegram username yoki telefon raqam. Masalan: @nodirshop",
    ru: "📩 К кому обращаться клиентам для заказа?\n\nTelegram username или номер телефона. Например: @nodirshop",
    en: "📩 Who should customers contact to order?\n\nTelegram username or phone number. Example: @nodirshop",
  },
  "composer.contactRequired": {
    uz: "Buyurtma uchun kontakt zarur. Iltimos, Telegram username yoki telefon raqamingizni kiriting.",
    ru: "Контакт для заказа обязателен. Пожалуйста, укажите Telegram username или номер телефона.",
    en: "A contact for orders is required. Please enter your Telegram username or phone number.",
  },
  "composer.askPhotoChoice": {
    uz: "📸 Post rasm bilan bo'lsinmi yoki rasmsizmi?",
    ru: "📸 Пост будет с фото или без?",
    en: "📸 Should the post have a photo or not?",
  },
  "composer.withPhotoBtn": { uz: "🖼 Rasm bilan", ru: "🖼 С фото", en: "🖼 With photo" },
  "composer.withoutPhotoBtn": { uz: "🚫 Rasmsiz", ru: "🚫 Без фото", en: "🚫 Without photo" },
  "composer.searchingPhoto": {
    uz: "🔎 Internetdan mos rasm qidiryapman...",
    ru: "🔎 Ищу подходящее фото в интернете...",
    en: "🔎 Searching the internet for a matching photo...",
  },
  "composer.photoNotFound": {
    uz: "😕 Aynan shu model va rangdagi aniq rasm topilmadi. Xohlasangiz, o'z rasmingizni hozir yuboring yoki rasmsiz davom etish uchun uslubni tanlang.",
    ru: "😕 Точное фото этой модели и цвета не найдено. Можете прислать своё фото прямо сейчас или выбрать стиль и продолжить без фото.",
    en: "😕 I couldn't find an exact photo of this model and color. You can send your own photo now, or pick a style to continue without one.",
  },
  "composer.chooseStyle": {
    uz: "Post uslubini tanlang:",
    ru: "Выберите стиль поста:",
    en: "Choose post style:",
  },
  "composer.generatingProgress": {
    uz: (percent: number) => `✨ Post tayyorlanmoqda... ${percent}%`,
    ru: (percent: number) => `✨ Готовлю пост... ${percent}%`,
    en: (percent: number) => `✨ Preparing your post... ${percent}%`,
  },
  "composer.publishBtn": { uz: "✅ Kanalga yuborish", ru: "✅ Отправить в канал", en: "✅ Send to Channel" },
  "composer.sendBtn": { uz: "✅ Yuborish", ru: "✅ Отправить", en: "✅ Send" },
  "composer.editBtn": { uz: "✏️ Tahrirlash", ru: "✏️ Изменить", en: "✏️ Edit" },
  "composer.regenerateTextBtn": { uz: "🔄 Matnni qayta yaratish", ru: "🔄 Пересоздать текст", en: "🔄 Regenerate Text" },
  "composer.regeneratePreviewBtn": { uz: "🖼 Preview qayta yaratish", ru: "🖼 Пересоздать превью", en: "🖼 Regenerate Preview" },
  "composer.changeStyleBtn": { uz: "🎨 Stilni almashtirish", ru: "🎨 Сменить стиль", en: "🎨 Change Style" },
  "composer.cancelBtn": { uz: "❌ Bekor qilish", ru: "❌ Отмена", en: "❌ Cancel" },
  "composer.backBtn": { uz: "⬅️ Orqaga", ru: "⬅️ Назад", en: "⬅️ Back" },
  "composer.editWhat": {
    uz: "Nimani tahrirlaymiz?",
    ru: "Что изменить?",
    en: "What would you like to edit?",
  },
  "composer.promptColor": { uz: "Yangi rangni yozing:", ru: "Напишите новый цвет:", en: "Type the new color:" },
  "composer.promptSizes": {
    uz: "Yangi o'lcham/variantlarni yozing (vergul bilan ajrating):",
    ru: "Напишите новые размеры/варианты (через запятую):",
    en: "Type the new sizes/variants (comma separated):",
  },
  "composer.promptCaption": {
    uz: "Yangi to'liq matnni yozing (post shu ko'rinishda joylanadi):",
    ru: "Напишите новый полный текст (пост будет опубликован в этом виде):",
    en: "Type the new full caption (the post will be published exactly as you write it):",
  },
  "composer.confirmPublish": {
    uz: (channel: string) => `"${channel}" kanaliga yuborilsinmi?`,
    ru: (channel: string) => `Отправить в канал "${channel}"?`,
    en: (channel: string) => `Send to "${channel}"?`,
  },
  "composer.whichChannel": {
    uz: "Qaysi kanalga yuborilsin?",
    ru: "В какой канал отправить?",
    en: "Which channel should I send it to?",
  },
  "composer.noChannel": {
    uz: "Sizda ulangan kanal yo'q. Avval \"🔗 Kanal ulash\" orqali kanal ulang.",
    ru: "У вас нет подключённого канала. Сначала подключите канал через \"🔗 Подключить канал\".",
    en: "You don't have a connected channel yet. Connect one first via \"🔗 Connect Channel\".",
  },
  "composer.publishing": {
    uz: "📤 Kanalga joylanmoqda...",
    ru: "📤 Публикую в канал...",
    en: "📤 Publishing to channel...",
  },
  "composer.publishedSuccess": {
    uz: (channel: string) => `✅ Post kanalga joylandi!\n\nKanal:\n${channel}`,
    ru: (channel: string) => `✅ Пост опубликован в канале!\n\nКанал:\n${channel}`,
    en: (channel: string) => `✅ Post published to the channel!\n\nChannel:\n${channel}`,
  },
  "composer.publishFailed": {
    uz: (code: string) => `⚠️ Joylab bo'lmadi.\n\n${translatePublishError(code, "uz")}`,
    ru: (code: string) => `⚠️ Не удалось опубликовать.\n\n${translatePublishError(code, "ru")}`,
    en: (code: string) => `⚠️ Couldn't publish.\n\n${translatePublishError(code, "en")}`,
  },
  "composer.viewPostBtn": { uz: "👁 Postni ko'rish", ru: "👁 Смотреть пост", en: "👁 View Post" },
  "composer.createAnotherBtn": { uz: "➕ Yangi post yaratish", ru: "➕ Создать новый пост", en: "➕ Create Another" },
  "composer.cancelled": {
    uz: "❌ Post yaratish bekor qilindi.",
    ru: "❌ Создание поста отменено.",
    en: "❌ Post creation cancelled.",
  },
  "composer.invalidPrice": {
    uz: "Iltimos, faqat raqam kiriting (masalan: 750000).",
    ru: "Пожалуйста, введите только число (например: 750000).",
    en: "Please enter numbers only (e.g. 750000).",
  },
  "composer.staleGeneration": {
    uz: "⚠️ Avvalgi urinish yakunlanmadi yoki muddati tugadi.",
    ru: "⚠️ Предыдущая попытка не завершилась или истекла.",
    en: "⚠️ The previous attempt didn't finish or expired.",
  },
  "composer.generationFailed": {
    uz: "⚠️ Postni tayyorlashda xatolik yuz berdi.",
    ru: "⚠️ Произошла ошибка при подготовке поста.",
    en: "⚠️ Something went wrong while preparing your post.",
  },
  "composer.retryBtn": { uz: "🔄 Qayta urinish", ru: "🔄 Повторить", en: "🔄 Try Again" },
  "composer.editDataBtn": { uz: "✏️ Ma'lumotlarni tahrirlash", ru: "✏️ Изменить данные", en: "✏️ Edit information" },
  "composer.nameRequired": {
    uz: "Mahsulot nomi kerak. Iltimos, nomini kiriting.",
    ru: "Название товара обязательно. Пожалуйста, введите название.",
    en: "Product name is required. Please enter it.",
  },
  "composer.priceRequired": {
    uz: "Narx majburiy. Iltimos, narxni kiriting.",
    ru: "Цена обязательна. Пожалуйста, введите цену.",
    en: "Price is required. Please enter it.",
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

export type MessageKey = keyof typeof MESSAGES;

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
