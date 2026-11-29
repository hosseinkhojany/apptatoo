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

## نکته‌ی فنی برای عامل‌های دیگر

- ماژول‌ها با query string نسخه‌بندی می‌شوند (`?v=3`, `?v=5` و…). هر تغییر در یک ماژول باید نسخه‌ی آن را در **همه** importکننده‌ها به‌روز کند، وگرنه دو نسخه به‌طور موازی لود می‌شوند.
- `window.__debug` در main.js برای تست خودکار سیستمی در دسترس است (scene, modelRoot, decals, renderer, ...).
- سورس کد حقیقت اولیه است؛ این مستندات برای هماهنگی عامل‌هاست.
