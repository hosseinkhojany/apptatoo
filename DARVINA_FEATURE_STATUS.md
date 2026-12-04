# DARVINA FEATURE STATUS

آخرین به‌روزرسانی: 2026-11-29 — توسط DeepSeek Harness

وضعیت‌ها: ✅ COMPLETED · 🟡 PARTIALLY COMPLETED · ❌ NEEDS FIX · ⚪ UNVERIFIED · ⛔ BLOCKED

## ماتریس T01–T08

| # | ویژگی | وضعیت | خلاصه |
|---|---|---|---|
| T01 | قابلیت اطمینان پیش‌نمایش | 🟡 COMPLETED (کد) / ⚪ UNVERIFIED (اجرا) | timeout مدل، WebGL guard، دکمه تلاش دوباره، fallback مانکن. تست اجرایی مانده. |
| T02 | نمایش اولیه گالری | 🟡 COMPLETED (کد) | fallback به پک همراه + پیام صادقانه هنگام نبود منبع. |
| T03 | جست‌وجو و دسته‌بندی | 🟡 COMPLETED (پک محلی) | نرمال‌سازی فارسی + نگاشت کلیدواژه برای پک؛ جست‌وجوی کاتالوگ سرور دست‌نخورده. |
| T04 | آپلود عکس شخصی | 🟡 COMPLETED (کد) | چندفایلی، اعتبارسنجی حجم/نوع، مقایسه نسخه اصلی/پردازش‌شده. |
| T05 | ویرایش مستقل تتو | ✅ COMPLETED (کد) / ⚪ UNVERIFIED (اجرا) | منطق موجود سالم؛ تست اجرایی مانده. |
| T06 | کارایی | 🟡 PARTIALLY COMPLETED | throttle بازسازی دکال + سایه موبایل. اندازه‌گیری baseline در محیط سرو مانده. |
| T07 | کنترل ظاهر پوست | ✅ COMPLETED (کد) | + دکمه بازنشانی پیش‌فرض (تتو/دوربین را لمس نمی‌کند). |
| T08 | طرح‌های رنگی و مجوز | ✅ COMPLETED (کلاینت) / ⚪ UNVERIFIED (سرور) | قفل پیش‌فرض، هیچ مسیر دورزبانه در کلاینت نیست. رفتار واقعی API پنل تست نشده. |

## سایر ویژگی‌ها

| ویژگی | فایل‌ها | وضعیت |
|---|---|---|
| مخزن مشترک طرح‌ها (گالری+پنل) | tattoo-library.js | ✅ COMPLETED |
| حذف پس‌زمینه (لوکال) + تشخیص عکس صحنه | tattoo-source.js | ✅ COMPLETED |
| دکال ژئودزیک + fallback تخت | decal-wrap.js, main.js | ✅ COMPLETED (کد) |
| تمرکز روی ناحیه‌ی بدن + گوست | body-focus.js, camera-nav.js | ✅ COMPLETED (کد) |
| انیمیشن (idle، آرام، retarget) | idle-motion.js, retarget.js, main.js | ✅ COMPLETED (کد) |
| پک ۱۲ طرح SVG | assets/tattoos | ✅ COMPLETED |
| پروکسی تصاویر + امنیت | uploads-image.php | ✅ COMPLETED (TLS+هدر ایمن) |
| جست‌وجوی Openverse | openverse.js | ❌ حذف شد (کد مرده، 2026-11-29) |

## پنل‌ها و بک‌اند (از 2026-12-04)

| ویژگی | فایل‌ها | وضعیت |
|---|---|---|
| بک‌اند PHP+MySQL (نشست/CSRF/auth) | api/helpers.php, api/auth.php, api/db.php | ✅ COMPLETED (کد) / ⚪ UNVERIFIED (اجرا) |
| نصب‌کننده‌ی وب + schema.sql | api/install.php, schema.sql | ✅ COMPLETED (کد) / ⚪ UNVERIFIED (اجرا) |
| مدیریت طرح‌ها و دسته‌بندی‌ها | api/designs.php, api/categories.php, admin/js/designs.js | ✅ COMPLETED (کد) / ⚪ UNVERIFIED (اجرا) |
| تنظیمات پنل (قفل رنگی و…) | api/settings.php, admin/js/settings.js | ✅ COMPLETED (کد) / ⚪ UNVERIFIED (اجرا) |
| مدیریت کاربران/مشتریان | api/auth.php, admin/js/users.js | ✅ COMPLETED (کد) / ⚪ UNVERIFIED (اجرا) |
| درخواست‌ها و رزرو نوبت | api/requests.php, admin/js/requests.js, account/js/my-requests.js | ✅ COMPLETED (کد) / ⚪ UNVERIFIED (اجرا) |
| محتوای سایت | api/content.php, admin/js/content.js, site/ | ✅ COMPLETED (کد) / ⚪ UNVERIFIED (اجرا) |
| آمار و گزارش | api/stats.php, admin/js/stats.js, api/track.php | ✅ COMPLETED (کد) / ⚪ UNVERIFIED (اجرا) |
| پشتیبان‌گیری/بازیابی | api/backup.php, admin/js/backup.js | ✅ COMPLETED (کد) / ⚪ UNVERIFIED (اجرا) |
| ثبت‌نام/ورود/پروفایل | api/auth.php, account/js/account.js, profile.js | ✅ COMPLETED (کد) / ⚪ UNVERIFIED (اجرا) |
| ذخیره/بازخوانی صحنه‌ی ادیتور | api/saved-designs.php, src/main.js, account/js/my-designs.js | ✅ COMPLETED (کد) / ⚪ UNVERIFIED (اجرا) |
| علاقه‌مندی‌ها | api/favorites.php, account/js/favorites.js, src/gallery.js | ✅ COMPLETED (کد) / ⚪ UNVERIFIED (اجرا) |
| کاتالوگ دیتابیس در گالری (fallback) | api/catalog.php, src/db-catalog.js, src/gallery.js | ✅ COMPLETED (کد) / ⚪ UNVERIFIED (اجرا) |
| ابزار QA | tools/check_php.py, tests/api.sh, LOCAL_SETUP.md | ✅ COMPLETED |

## کارهای انجام‌شده در این فاز

- timeout بارگذاری مدل (۲۵ ثانیه) + fallback مانکن با پیام روشن.
- WebGL guard + رویداد `app:model-error` + دکمه‌ی تلاش دوباره (رفرش) در گالری.
- fallback به پک همراه وقتی منبع آنلاین/آپلودی در دسترس نیست (فقط در حالت دسته‌ی انتخاب‌نشده).
- جست‌وجوی فارسی پک محلی (نرمال‌سازی + نگاشت کلیدواژه).
- آپلود چندفایلی (حداکثر ۸، حداکثر ۱۵MB، فقط تصویر) + مقایسه نسخه اصلی/بدون پس‌زمینه.
- دکمه بازنشانی پوست به مقادیر پیش‌فرض.
- throttle بازسازی هندسه دکال هنگام درگ اسلایدر.
- سایه 1024 روی دستگاه‌های موبایل/لمسی.
- پروکسی: فعال‌سازی تأیید TLS + هدرهای `X-Content-Type-Options: nosniff` و `Content-Security-Policy: sandbox` برای SVG.
- حذف openverse.js (کد مرده).
- راه‌اندازی Git + baseline commit.

## کارهای باقی‌مانده (در انبار کار)

- QA اجرایی (سرو محلی/مرورگر) برای هر مورد غیر تأیید.
- بهینه‌سازی `bakeMesh` (کلون کامل هندسه در هر جایگذاری — عمداً نگه داشته شد تا رفتار تتو به خطر نیفتد).
- بررسی رفتار واقعی `tattoo_panel` (سرور) برای T08.
- جست‌وجوی فارسی برای کاتالوگ سرور (پارامتر ارسالی فعلاً دست‌نخورده).
