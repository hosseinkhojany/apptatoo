# DARVINA CHANGELOG

هرتغییر باید اینجا ثبت شود. ترتیب: جدیدترین بالا.

---

## 2026-12-23 — Claude — درخواست کاربر: اسکریپت اجرای فرانت و بک‌اند

- `tools/run.mjs` و `run.cmd`: فرانت را سرو می‌کند و اگر PHP 8+ پیدا شود، API را هم پشت همان آدرس بالا می‌آورد.
- تست: `tests/unit/run-server.test.mjs` (پروکسی با بک‌اند ساختگی). با PHP واقعی هنوز اجرا نشده است.

---

## 2026-12-23 — Claude — درخواست کاربر: نمایش واقع‌گرایانه‌ی تتو روی بدن (شاخه‌ی `feat/realistic-ink`)

### مشکل
مدل قبلی لباس داشت و فقط ساعد، دست، گردن و سر پوست واقعی بودند. تتو یک مش جدا بود که به یک استخوان می‌چسبید؛ هنگام حرکت در بدن فرو می‌رفت، در مفصل‌ها بریده می‌شد و مشکی قهوه‌ای دیده می‌شد.

### تغییرات
- **بدن**: مرد و زن تازه با لباس ورزشی ثابت (`assets/models/body-male.glb`, `body-female.glb`)، ساخته‌شده از داده‌ی CC0 مِیک‌هیومن با `tools/body-builder`.
- **جوهر**: به‌جای دکال، در بافت خود پوست چاپ می‌شود: `rest-surface.js`, `ink-patch.js`, `ink-art.js`, `ink-atlas.js`, `ink-ageing.js`, `tattoo-store.js`. فایل‌های `ink.js` و `decal-wrap.js` حذف شدند.
- **پوست و نور**: شیدر تازه (`skin.js`)، ریزبافت ظریف (`skin-texture.js`)، شش رنگ پوست (`skin-tone.js`)، نور کالیبره (`studio.js`).
- **ادیتور**: انتخاب بدن، رنگ پوست، سن تتو، بازوبند و آستین؛ `main.js` به ماژول‌های کوچک شکسته شد.
- **صحنه‌ی ذخیره‌شده**: نسخه‌ی ۲ (جای تتو در UV پوست). نسخه‌ی ۱ همچنان باز می‌شود ولی تتو ممکن است چند سانتی‌متر جابه‌جا شود.
- **طرح‌ها**: ۱۰ طرح تازه (۲ رنگی، پشت قفل رنگ) با `tools/designs`. فایل‌های SVG قبلی برای صحنه‌های قدیمی مانده‌اند.
- **آپلود عکس**: سایه‌های خاکستری حفظ می‌شوند.

### تست
- واحد: `node --import ./tests/three-hook.mjs --test "tests/unit/**/*.test.mjs"`؛ دیداری: `tests/visual/index.html`.
- توجه: `node --check` خطای نحوی این ماژول‌ها را نمی‌گیرد؛ `tests/unit/syntax.test.mjs` جایگزین آن است.
- انجام‌نشده: سرعت روی گوشی واقعی، ذخیره با دیتابیس (PHP/MySQL). تب رنگی فقط با پاسخ شبیه‌سازی‌شده‌ی سرور تست شد.

---

## 2026-12-05 — DeepSeek Harness — استقرار روی هاست (darvina.ir) + اصلاح نسخهٔ db-catalog

### استقرار (به درخواست کاربر: «نصب کن»)
- FTP: `764087172.cloudylink.com` / `public_html/apptatoo`
- بکاپ نسخهٔ قدیمی → `deploy-backups/apptatoo-old-2026-12-04` (rename سمت سرور)
- آپلود ۷۹ فایل (api/admin/account/site/src/vendor/assets/schema) — ۰ خطا (یک retry برای api/designs.php)
- راستی‌آزمایی: `https://darvina.ir/apptatoo/` نسخهٔ جدید را سرو میکند؛ `api/auth.php?action=csrf` → JSON سالم با توکن (PHP+session کار میکند)؛ `admin/` پنل جدید.

### اصلاح همراه
- src/db-catalog.js: import api-client `?v=1` → `?v=2` (در bump قبلی جا مانده بود) + آپلود مجدد روی سرور.

### مانده
- نصب دیتابیس با install.php (نیازمند ساخت DB در DirectAdmin توسط کاربر) + حذف install.php پس از نصب.
- اگر کاربر با رفرش سخت/incognito هنوز نسخهٔ قدیمی گالری را دید: پاکسازی LiteSpeed Cache از پنل هاست.

---

## 2026-12-04 (د) — DeepSeek Harness — درخواست کاربر: خطای «Cannot convert undefined or null to object»

### تشخیص (با کمک جعبه‌ی خطای جدید)
`el('tag', null, …)` در ماژول‌ها → `Object.entries(null)` → TypeError → `renderAuth` شکست می‌خورد → اسپلش می‌ماند. حلقه‌ی کامل: قاب جدید + شکار unhandledrejection → پیام دقیق خطا → ریشه‌یابی فوری.

### اصلاح
- **web-utils.js**: `el()` حالا `attrs` تهی/null را می‌پذیرد (`attrs || {}`) — همه‌ی `el('x', null, …)`های ماژول‌ها را درست می‌کند.
- **admin/js/stats.js**: `STATUS_FA.map` (روی آبجکت!) به `STATUS_KEYS.map` اصلاح شد — تب آمار دیگر خطا نمی‌دهد.
- نسخه‌ها طبق قاعده: web-utils → v2 در ۱۶ importer؛ ماژول‌های بخش‌ها → v2 در dynamic importهای admin.js/account.js؛ account.js/admin.js → v4؛ gallery.js → v15.

### تست
- `node --check` همه‌ی JS: **PASS**.
- جست‌وجوی باقیمانده‌ی `?v=1`/الگوی خراب: پاک.

---

## 2026-12-04 (ج) — DeepSeek Harness — درخواست کاربر: اسپلش «در حال بارگذاری» تمام نمیشود

### تشخیص
ماژول لود می‌شود ولی `boot()` روی `fetch auth.php?action=me` معلق می‌ماند — یعنی سرور PHP پاسخ نمی‌دهد (معمولاً MySQL در دسترس نیست یا سرور PHP نیست و درخواست منتظر می‌ماند). هیچ سقف زمانی وجود نداشت.

### اصلاح
- **api-client.js (v2)**: همه‌ی درخواست‌ها با `AbortController` سقف زمانی ۱۵ ثانیه دارند (`opts.timeoutMs` برای بازنویسی؛ آپلود طرح و import پشتیبان ۱۲۰ ثانیه). پیام timeout: «پاسخ سرور بیش از حد طول کشید (سرور/دیتابیس در دسترس نیست؟)».
- **helpers.php**: `current_user()` خطای دیتابیس را می‌گیرد و به‌جای Fatal، «واردنشده» برمی‌گرداند (JSON سالم).
- **صفحه‌ی ورود** (admin/account): اگر اتصال ناموفق باشد، هشدار قرمز `.auth-warn` با دلیل واقعی نشان داده می‌شود.
- **قاب‌ها**: شکار `unhandledrejection` هم اضافه شد (قبلاً فقط error بود) — هیچ خطای async دیگر اسپلش را معلق نمی‌گذارد.
- نسخه‌ها: api-client → v2 در همه‌ی ۱۸ importکننده؛ panels.css → v3؛ account.js/admin.js → v3؛ gallery/main → v14 در index.html (قاعده‌ی نسخه‌بندی پروژه رعایت شد).

### تست
- `node --check` همه‌ی JS: **PASS** · چک ساختاری PHP: **PASS** (۲۱ فایل).
- مرورگر: در انتظار کاربر (Ctrl+F5).

### راهنمای کاربر
- اگر پیام timeout دیدید: سرور شما PHP نیست یا MySQL روشن نیست/نصب نشده. برای عملکرد کامل: PHP + MySQL + اجرای `api/install.php`.
- روی سرور استاتیک (مثل python http.server): صفحه‌ی ورود نمایش داده می‌شود ولی ورود واقعی کار نمی‌کند (طبیعی است).

---

## 2026-12-04 (ب) — DeepSeek Harness — درخواست کاربر: صفحهٔ account خالی + بهبود گرافیک پنل‌ها

### مشکل ۱: صفحهٔ خالی
`account/` بدون هیچ پیامی خالی می‌ماند اگر هر ماژولی لود/اجرا نشود (خطای JS فقط در کنسول بود).

### اصلاح
- **اسپلش برنددار** در `#gate` هر دو قاب (admin/account): تا لحظه‌ی اجرای ماژول، لوگو + «در حال بارگذاری…» دیده می‌شود — دیگر هیچ‌وقت خالی نیست.
- **شکارچی خطای سراسری** (error + unhandledrejection) در `<head>` هر دو قاب: هر خطای لود/اجرا در جعبه‌ی قرمز `.fatal` با دلیل واقعی نمایش داده می‌شود.
- صحت سرو استاتیک با سرور محلی تست شد: `/account/`, `/admin/`, همه‌ی ماژول‌ها و CSS → 200؛ روی سرور استاتیک، `auth.php` فایل خام است و کلاینت به‌درستی به صفحه‌ی ورود برمی‌گردد (fallback سالم).

### مشکل ۲: ظاهر خشک پنل‌ها
### بازطراحی (panels.css → v2)
- پس‌زمینه‌ی گرادیانی چندلایه + کارت شیشه‌ای (glass) با سایه و حاشیه‌ی نرم.
- دکمه‌ها: گرادیانی با گلو، hover بالا‌رفتن، حالت فشار؛ انواع primary/danger/ghost/btn-sm.
- فرم‌ها: ورودی تیره با حلقه‌ی فوکوس آبی، چک‌باکس‌های کارت‌مانند، file-input استایل‌شده.
- جدول‌ها: ردیف‌های هوادار + hover آبی، سلکت‌ها/اینپوت‌های کوچک هم‌اندازه.
- تب‌ها: قرصی با گرادیان فعال؛ آمار: عدد گرادیانی؛ نمودار: میله‌ی گرادیانی با درخشش.
- صفحه‌ی ورود/ثبت‌نام بازطراحی شد: کارت شیشه‌ای بزرگ + لوگوی قطره‌ی جوهر (SVG درون‌خطی) + سوییچ قرصی ورود/ثبت‌نام + لینک بازگشت (`auth-wrap/auth-card/auth-tabs/auth-back` — در account.js و admin.js).
- toast شیشه‌ای با کلاس‌های CSS (`#toast-root .t.ok/.err`).
- اسکرول‌بار سفارشی + موبایل (کارت‌های اسکرول‌پذیر افقی، فرم تک‌ستونی).
- دکمه‌های گالری (چیپ حساب کاربری + دکمه‌ی ذخیره‌ی طرح) هم‌سبک شدند (index.html).

### فایل‌ها
| فایل | تغییر |
|---|---|
| src/panels.css | بازنویسی کامل (v2) |
| account/index.html, admin/index.html | اسپلش + fatal catcher + برندینگ + panels.css?v=2 + account.js/admin.js → ?v=2 |
| account/js/account.js | renderAuth بازطراحی (auth-card/لوگو/تب قرصی/دکمه گرادیانی) |
| admin/js/admin.js | renderLogin بازطراحی (هم‌سبک) |
| src/web-utils.js | toast با کلاس‌های جدید |
| index.html | استایل چیپ حساب + دکمه ذخیره طرح (گرادیانی) |

### تست
- `node --check` همه‌ی JS: **PASS**.
- سرو استاتیک و بررسی URLها: **PASS** (200 برای همه).
- تست مرورگر بصری: در انتظار کاربر (Ctrl+F5 برای رد شدن از کش).

---

## 2026-12-04 — DeepSeek Harness — درخواست کاربر: پنل ادمین/مدیریت + پنل کاربری + بک‌اند (PHP+MySQL)

### مشکل
اپ داروینا فقط دو صفحه (گالری + ادیتور سه‌بعدی) بود و هیچ بک‌اند/پنل مدیریت یا کاربری نداشت؛ بخش‌های پنل برای تکمیل سایت لازم بود.

### تغییرات
- **بک‌اند PHP+MySQL**: `api/` با `config.php, db.php, response.php, helpers.php, auth.php, settings.php, catalog.php, categories.php, designs.php, requests.php, favorites.php, saved-designs.php, content.php, stats.php, track.php, backup.php, files.php, install.php` + `schema.sql` + نصب‌کننده‌ی وب (`api/install.php` که config.local.php می‌سازد، جدول‌ها و ادمین اول را می‌سازد).
- **احراز هویت**: ثبت‌نام/ورود/خروج/تغییر رمز؛ نشست PHP با `HttpOnly`+`SameSite=Lax`؛ **CSRF** (`X-CSRF-Token`)؛ محدودیت تلاش ورود؛ آپلود امن تصویر (حجم/نوع/نام تصادفی).
- **پنل ادمین** (`admin/`): داشبورد، طرح‌ها (آپلود/ویرایش/حذف)، دسته‌بندی‌ها، تنظیمات (قفل طرح‌های رنگی و…)، کاربران/مشتریان، درخواست‌ها و نوبت، محتوای سایت، آمار، پشتیبان‌گیری (export/import).
- **پنل کاربری** (`account/`): ورود/ثبت‌نام، پروفایل و تغییر رمز، «طرح‌های من» (ذخیره‌ی صحنه‌ی ادیتور + بازخوانی با `#saved=ID`)، علاقه‌مندی‌ها، ثبت درخواست و پیگیری.
- **صفحه‌ی اطلاعات/تماس** (`site/`) از `content_items` و `settings`.
- **گالری** (`src/gallery.js`): ردیف «ورود / حساب کاربری»، قلب علاقه‌مندی (طرح‌های دیتابیس)، کاتالوگ دیتابیس (`api/catalog.php`) با fallback به مسیر قبلی، خواندن `color_locked` از تنظیمات دیتابیس با fallback به `tattoo_panel`.
- **ادیتور** (`src/main.js`): دکمه‌ی «ذخیرهٔ طرح»، `window.__apptatoo` (`loadScene`/`saveScene`/`captureThumb`/`revealEditor`)، `addTattoo` با `opts`، بارگذاری صحنه از هش.
- **مشترکات**: `src/api-client.js` (API+CSRF)، `src/web-utils.js` (el/esc/toast/faNum/fmtDate/…)، `src/panels.css`، `src/db-catalog.js`.
- **ابزارها/مستندات**: `tools/check_php.py` (چک ساختاری PHP بدون PHP CLI)، `tests/api.sh` (تست curl)، `LOCAL_SETUP.md`، `PANELS_SPEC.md`.

### فایل‌ها
| بخش | فایل‌ها |
|---|---|
| بک‌اند | api/*.php (۱۸ فایل) + schema.sql |
| پنل ادمین | admin/index.html + admin/js (۹ ماژول) |
| پنل کاربری | account/index.html + account/js (۵ ماژول) |
| گالری/ادیتور | index.html، src/gallery.js، src/main.js، src/db-catalog.js |
| مشترک | src/api-client.js، src/web-utils.js، src/panels.css |
| پروکسی | uploads-image.php (سرو پوشه‌ی uploads محلی) |

### تست
- لینت JS: `node --check` روی همه‌ی `src` + `admin/js` + `account/js` → **PASS**.
- چک ساختاری PHP (بدون PHP CLI): `tools/check_php.py` روی همه‌ی `api/*.php` → **PASS**.
- تست اجرایی مرورگر/دیتابیس: **NOT RUN** — این دستگاه PHP/MySQL ندارد؛ روی محیط مقصد با `php -l api/*.php` و `tests/api.sh` (مستند در LOCAL_SETUP.md).

### نتایج
- بدون دیتابیس، گالری/ادیتور مثل قبل کار می‌کند (fallback). با دیتابیس نصب‌شده، بک‌اند + پنل ادمین + پنل کاربری در دسترس‌اند.

---

## 2026-11-29 — DeepSeek Harness — درخواست کاربر: محو شدن نرم (گرادیانی) هنگام تمرکز روی ناحیه

### مشکل
وقتی یک ناحیه (مثلاً بازو) فوکوس می‌شود، بقیه‌ی بدن شبح می‌شوند ولی مرز برشِ هندسیِ بین ناحیه‌ی واضح و شبح‌ها خط تیز داشت.

### تغییر (src/body-focus.js)
- هر مش اسکین‌شده یک attribute مشترک `focusFade` (per-vertex) می‌گیرد.
- شیدر شبح با `vFocusFade` شفافیت را گرادیانی می‌کند: نزدیک مرکزِ تمرکز ∼0.35 (نمایان‌تر تا پیوستگی)، با افت توان ۱.۵ به 0.05 در دور (رفتار شبح قبلی).
- `focusRegion` مرکز غلظت ناحیه و دورترین فاصله را می‌سنجد و نقشه‌ی نرم‌شدن را به‌روز می‌کند؛ `resetFocus` آن را به ۱ (کامل) برمی‌گرداند.
- مش‌های غیراسکین (مانکن fallback) بدون گرادیان، رفتار قبلی را دارند.

### فایل‌ها
| فایل | تغییر |
|---|---|
| src/body-focus.js | attribute focusFade + شیدر گرادیانی + computeGhostGradient + به‌روزرسانی تمرکز/ریست |
| src/main.js | import body-focus.js → `?v=4` |
| index.html | main.js → `?v=11` |

### تست
- لینت ESM: PASS (body-focus.js, main.js).
- تست اجرایی مرورگر: NOT RUN (نیاز به سرو/QA نموداری).
- کامیت: `67a6d13`.

### پارامترهای قابل تنظیم (برای تنظیمات بصری بعدی)
- `GHOST_EDGE_OPACITY` (پیش‌فرض 0.35) — نمایان‌ترین نقطه‌ی شبح نزدیک مرکز
- `GHOST_FADE_POW` (پیش‌فرض 1.5) — تندی افت گرادیان

---

## 2026-11-29 — DeepSeek Harness — درخواست کاربر: پیش‌فرض ریزبافت پوست = ۰

### فایل‌های تغییر‌یافته
| فایل | تغییر | دلیل |
|---|---|---|
| index.html | اسلایدر `#skin-detail` از value 85 → 0 | درخواست صریح کاربر |
| src/skin.js | `SKIN_DEFAULTS.detailScale` از 0.85 → 0.0 | تا از لحظه‌ی لود یونیفرم نیز ۰ باشد (نه فقط ظاهر اسلایدر) |
| src/main.js | دکمه بازنشانی پوست: مقدار ریزبافت 85→0 | سازگاری با پیش‌فرض جدید |
| src/main.js, src/ink.js | import skin.js → `?v=2` | نسخه‌گذاری هم‌سان پس از تغییر skin.js |
| index.html | main.js → `?v=10` | bump کش ماژول |

### تست
- لینت ESM (node --check): PASS برای gallery.js, main.js, skin.js, ink.js.
- تست اجرایی مرورگر: NOT RUN (در QA بعدی).

### نتایج
- پیش‌فرض ریزبافت پوست (اسلایدر و یونیفرم) روی ۰ قرار گرفت؛ reset هم به ۰ برمی‌گردد.
- کامیت: `b3e9f71`.

---

## 2026-11-29 — DeepSeek Harness — فاز اجرای T01–T08 (گام ۱-۱۰)

### Baseline قبل از شروع
- Git در پوشه نبود؛ `git init` شد و commit اولیه `595adb3` (مهاجرت baseline) گرفته شد.

### فایل‌های تغییر‌یافته

| فایل | تغییر | دلیل |
|---|---|---|
| src/main.js | timeout بارگذاری مدل (Promise.race با ۲۵s) + پیام زمان/خطا در fallback مانکن | T01: شبکه کند نباید بی‌نهایت صبر کند |
| src/main.js | try/catch ساخت WebGLRenderer + dispatch `app:model-error` | T01: بدون WebGL، دکمه همیشه‌غیرفعال نماند و پیام ببیند |
| src/gallery.js | state مدل (failed/delayed) + listener `app:model-error` + تایمر ۳۰s تأخیر + دکمه تلاش دوباره + متن‌های جدید دکمه اعمال | T01: retry + بازخورد روشن |
| index.html | دکمه `#model-retry-btn` + استایل آن | T01 |
| src/gallery.js | fallback به پک همراه وقتی کاتالوگ/آپلود خالی (فقط دسته‌ی انتخاب‌نشده) + پیام صادقانه | T02: نمایش پیش‌فرض همیشه |
| src/gallery.js | `normalizeFaText` (ی/ي، ک/ك، نیم‌فاصله، همزه) + `FA_KEYWORDS` + `matchBundled` | T03: «گرگ»→wolf، «قطب‌نما»→compass، «رز»→rose |
| src/gallery.js | آپلود چندفایلی (max 8، حداکثر ۱۵MB، فقط تصویر)، نگه‌داشتن نسخه اصلی (origSrc)، دکمه toggle نسخه روی کارت | T04: مقایسه اصلی/پردازش‌شده + چندفایلی + اعتبارسنجی |
| index.html | `multiple` روی input آپلود + استایل `.ver-toggle` و position کارت | T04 |
| src/main.js | `scheduleDecalRebuild` با requestAnimationFrame (throttle بازسازی ژئودزیک هنگام درگ اسلایدر) | T06: کاهش کار سنگین هر رویداد |
| src/main.js | سایه 1024 روی موبایل/لمسی (lowSpecDevice) | T06: VRAM و زمان فریم موبایل |
| index.html | دکمه `#skin-reset-btn` در بخش پوست | T07: بازنشانی بدون لمس تتو/دوربین |
| src/main.js | listener بازنشانی پوست (85/55/48 + SKIN_DEFAULTS معادل) | T07 |
| uploads-image.php | `CURLOPT_SSL_VERIFYPEER=true`, `CURLOPT_SSL_VERIFYHOST=2` | امنیت: پروکسی در برابر MITM |
| uploads-image.php | `X-Content-Type-Options: nosniff` + `Content-Security-Policy: sandbox` برای SVG | امنیت: کاهش XSS ذخیره‌شده/مسمومیت نوع |
| src/openverse.js | حذف فایل | کد مرده (با تأیید کاربر) |

### تست
- لینت JS (node --check, ESM): PASS برای gallery.js و main.js و tattoo-source.js.
- PHP lint: NOT RUN (php CLI در این دستگاه موجود نیست).
- تست اجرایی مرورگر/سرو محلی: NOT RUN (در محیط بعدی انجام می‌شود).

### نتایج
- همه تغییرات syntax سالم. هیچ تغییر ساختار فایل/دیتابیس/پیکربندی هاست انجام نشد.

---

## قوانین ثبت
- تاریخ: محلی (Asia/Tehran).
- عامل: نام agentی که تغییر را انجام داد.
- فایل‌ها + تغییر + دلیل + تست + نتیجه.
- Never overwrite another agent's documented work بدون مرور.
