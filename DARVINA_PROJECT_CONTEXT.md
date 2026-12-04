# DARVINA PROJECT CONTEXT

آخرین به‌روزرسانی: 2026-11-29 — توسط DeepSeek Harness (فاز T01–T08)

## معماری کلی

- اپلیکیشن وب استاتیک (بدون build system، بدون package.json و node_modules).
- فرانت‌اند: ES Modules خالص + Three.js r160 (vendor/three.module.js کپی محلی).
- ورودی: `index.html` که دو ماژول بارگذاری می‌کند:
  - `src/gallery.js` — صفحه‌ی اول (گالری انتخاب طرح)
  - `src/main.js` — صفحه‌ی دوم (ادیتور سه‌بعدی)
- ارتباط بین دو ماژول فقط با رویدادهای window (برای اینکه gallery.js به Three.js وابسته نباشد):
  - `tattoo:apply` (gallery → main) با detail.item
  - `app:model-ready` (main → gallery)
  - `app:model-error` (main → gallery) — جدید
- بک‌اند: فقط دو اسکریپت PHP پروکسی (`uploads-image.php`, `uploads-list.php`).
- APIهای خارجی (خارج از این ریپو، روی هاست میزبان):
  - POST `/index.php/controller_api/cliparts_search`
  - GET `/index.php/controller_api/clipart_categories`
  - GET `/index.php/controller_api/tattoo_panel`
  - تصاویر طرح‌ها از `darnial.ir/design/uploads` (از راه پروکسی هم‌مبدأ).

## تکنولوژی‌ها و نسخه‌ها

| بخش | تکنولوژی | نسخه |
|---|---|---|
| رندر سه‌بعدی | three (ESM) | r160 |
| کنترل دوربین | OrbitControls (addons) | همراه r160 |
| بارگذاری مدل | GLTFLoader | همراه r160 |
| دکال | DecalGeometry + دکال ژئودزیک سفارشی (src/decal-wrap.js) | — |
| زبان UI | فارسی، RTL | — |

## دایرکتوری‌ها و فایل‌های مهم

```
index.html               ساختار صفحات + CSS درون‌خطی + importmap
uploads-image.php        پروکسی تصاویر هم‌مبدأ (TLS + هدرهای امنیتی)
uploads-list.php         فهرست طرح‌های پوشه‌ی uploads (JSON)
assets/models/           standing_man.glb (9.6MB) + animations.glb (2.8MB)
assets/tattoos/          ۱۲ طرح SVG + manifest.json (پک همراه اپ)
src/main.js              ادیتور سه‌بعدی: رندرر/صحنه/دوربین/تتو/پوست/جوهر/انیمیشن
src/gallery.js           گالری: تب‌ها، جست‌وجو، دسته‌بندی، آپلود، دکمه اعمال
src/tattoo-library.js    مخزن مشترک طرح‌ها (گالری و پنل ادیتور)
src/tattoo-source.js     آماده‌سازی عکس: حذف پس‌زمینه (لوکال، canvas)
src/uploads-config.js    ساخت آدرس امن پروکسی تصاویر
src/decal-wrap.js        دکال ژئودزیک (Discrete Exponential Map)
src/body-focus.js        شکستن مش اسکین‌شده به نواحی بدن + گوست/تمرکز
src/camera-nav.js        ناوبری دوربین: پریست جهت، نواحی، دابل‌تپ
src/skin.js              وصله‌ی متریال پوست (onBeforeCompile)
src/skin-texture.js      ریزبافت پوست پروسیجرال (DataTexture)
src/ink.js               متریال جوهر (هم‌خانواده با پوست)
src/studio.js            نور سه‌نقطه + محیط PMREM پروسیجرال
src/idle-motion.js       کلیپ «ایستادن آرام» از روی idle
src/retarget.js          انتقال ریگ (retarget) برای انیمیشن‌ها
src/api-client.js        کلاینت API (خودکار CSRF) — پنل‌ها/گالری/ادیتور
src/web-utils.js         ابزارهای UI مشترک (el/esc/toast/faNum/…)
src/panels.css           استایل مشترک پنل ادمین/کاربری/سایت
src/db-catalog.js        کاتالوگ دیتابیس برای گالری (fallback به مسیر قبلی)
admin/                   پنل ادمین (RTL فارسی، بدون build)
account/                 پنل کاربری (RTL فارسی، بدون build)
site/                    صفحه‌ی اطلاعات/تماس (از content_items)
api/                     بک‌اند PHP + MySQL (auth/CRUD/install/backup/...)
schema.sql               اسکیمای MySQL (نصب با api/install.php)
vendor/                  کپی محلی three + addons
```

## جریان داده

1. گالری، پک همراه + دسته‌بندی API + طرح‌های uploads + (fallback پک) را نشان می‌دهد.
2. کاربر طرح/عکس را انتخاب و «اعمال روی مدل» را می‌زند (فقط وقتی مدل ready باشد).
3. `tattoo:apply` صادر می‌شود → ادیتور از blur بیرون می‌آید و رندر شروع می‌شود.
4. کلیک روی بدن → دکال ژئودزیک روی پوست (با اتصال به استخوان غالب).
5. پنل: اندازه/چرخش/شفافیت/جوهر/پوست هر تتو را مستقل تنظیم می‌کند.

## تصمیمات فنی کلیدی

- **دکال ژئودزیک** به‌جای پروژکتور تخت: تتو روی عضو خمیده پیچیده می‌شود (UV = طول کمان).
- **پوست = Same-Program(skin/ink)**: جوهر ریزبافت و پخش زیرپوستی پوست را شریک می‌شود.
- **lowSpecDevice**: سایه 1024 روی موبایل، 2048 روی دسکتاپ (جدید).
- **timeout مدل ۲۵ ثانیه** + fallback مانکن (جدید) تا پیش‌نمایش هیچ‌وقت بی‌نهایت منتظر نماند.
- **WebGL guard**: اگر ساخت رندرر شکست بخورد، `app:model-error` صادر و دکمه تلاش دوباره نشان داده می‌شود (جدید).
- **نرمال‌سازی فارسی جست‌وجو** در پک محلی: ی/ي، ک/ك، نیم‌فاصله، همزه + نگاشت کلیدواژه (جدید).

## بک‌اند، پنل ادمین و پنل کاربری (از 2026-12-04)

- **بک‌اند**: PHP + PDO/MySQL در `api/`؛ همه‌ی پاسخ‌ها JSON با قالب `{ok,data}|{ok:false,error}`.
- **نشست/امنیت**: PHP session (`HttpOnly`, `SameSite=Lax`, Secure در HTTPS)، `password_hash`، توکن CSRF برای همه‌ی درخواست‌های تغییردهنده (کلاینت `src/api-client.js` خودش می‌گیرد)، محدودیت تلاش ورود، آپلود امن تصویر.
- **نصب**: `api/install.php` → ساخت `api/config.local.php` + جدول‌ها از `schema.sql` + ادمین اول + داده‌ی اولیه؛ پس از نصب باید حذف شود.
- **پنل ادمین** (`admin/`): داشبورد، طرح‌ها، دسته‌بندی‌ها، تنظیمات، کاربران، درخواست‌ها، محتوا، آمار، پشتیبان‌گیری. درگاه ورود با `role=admin`.
- **پنل کاربری** (`account/`): ثبت‌نام/ورود، پروفایل، «طرح‌های من» (صحنه‌ی ادیتور)، علاقه‌مندی‌ها، درخواست‌ها و پیگیری.
- **جریان داده‌ی گالری**: اول `api/catalog.php` (دیتابیس)؛ اگر در دسترس/دارای داده نبود → مسیر قبلی (cliparts_search + uploads-list.php + پک همراه). قفل رنگ اول از `api/settings.php` و سپس fallback به `tattoo_panel`.
- **ذخیره/بازخوانی صحنه**: ادیتور صحنه را به JSON (پوست/دوربین/تتوها) + بندانگشتی canvas ذخیره می‌کند؛ با `index.html#saved=ID` یا `window.__apptatoo.loadScene` بازسازی می‌شود.
- **قاعده برای عامل‌ها**: هر endpoint صفحه‌ی خودش را دارد (`?action=...`)؛ همه‌ی کلاینت‌ها فقط از `src/api-client.js` کار می‌کنند؛ نسخه‌بندی ماژول‌های `index.html` با `?v=N` همچنان الزامی است.

## نکته‌ی فنی برای عامل‌های دیگر

- ماژول‌ها با query string نسخه‌بندی می‌شوند (`?v=3`, `?v=5` و…). هر تغییر در یک ماژول باید نسخه‌ی آن را در **همه** importکننده‌ها به‌روز کند، وگرنه دو نسخه به‌طور موازی لود می‌شوند.
- `window.__debug` در main.js برای تست خودکار سیستمی در دسترس است (scene, modelRoot, decals, renderer, ...).
- سورس کد حقیقت اولیه است؛ این مستندات برای هماهنگی عامل‌هاست.
