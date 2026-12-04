# قرارداد ساخت پنل ادمین و پنل کاربری — داروینا

این سند برای عامل‌هایی است که پنل ادمین (`admin/`) و پنل کاربری (`account/`) را می‌سازند. قبل از شروع کد، این فایل + `src/api-client.js` + `src/web-utils.js` + فایل‌های PHP مربوط در `api/` را بخوانید و دقیقاً بر اساس همان قرارداد API کد بزنید.

## قوانین کلی (مهم)

- **بدون build system**: هیچ package.json، npm، bundler، framework خارجی استفاده نشود. همه‌چیز HTML + CSS داخل `<style>` + ES Module خالص.
- **اتصال به API**: فقط از `src/api-client.js` استفاده کنید (`import { api, apiUrl, getCSRFToken } from '../../src/api-client.js?v=1'`). هر درخواست تغییردهنده خودکار توکن CSRF می‌گیرد. هیچ‌جا fetch مستقیم (برای api/…) نزنید.
- **ابزارهای UI**: از `src/web-utils.js` استفاده کنید: `el`, `esc`, `toast`, `faNum`, `fmtDate`, `toEnDigits`, `downloadText`, `readTextFile`.
- **هر صفحه‌ی HTML** (admin و account) قبل از import کردن ماژول‌ها باید `window.__API` را مقداردهی کند:
  ```html
  <script>
    window.__API = new URL('api/', new URL('../', document.baseURI)).href;
  </script>
  ```
- **زبان**: همه‌ی متن‌ها فارسی، راست‌چین (`<html lang="fa" dir="rtl">`)، فونت Tahoma / "Segoe UI".
- **پالت (هم‌سبک اپ)**:
  - پس‌زمینه: `#1b1e25` · کارت/پنل: `#262a33` · حاشیه: `#343945` / `#3d4553`
  - متن اصلی: `#e8e9ec` · متن کم‌رنگ: `#8f97a6` / `#aab0bd`
  - اکسنت: `#5b7fd4` (دکمه اصلی، متن `#fff`) · لینک/هایلایت: `#7ea2ff`
  - خطر: پس‌زمینه `#6e3535` متن `#ffd9d9` · موفقیت: `#2f5a3a`
  - گوشه‌ی گرد: 10–14px · سایه‌ی ملایم.
- **قالب پاسخ API**: خروجی api() همان `data` است؛ در خطا تابع throw می‌کند (پیام فارسی در `err.message`). هنگام خطا `toast(err.message, true)`.
- این فایل‌ها را **تغییر ندهید**: `src/api-client.js`, `src/web-utils.js`, `api/*.php`, `index.html`, `src/gallery.js`, `src/main.js`.

## ریشه‌ی API و مسیرها

- ریشه‌ی API توسط `window.__API` مشخص می‌شود (برای admin/account: `../api/`).
- همه‌ی فراخوانی‌ها آدرس نسبی‌اند، مثال: `api('auth.php?action=me')`, `api('designs.php?action=list')`.
- هر endpoint صفحه‌ای مخصوص به خود دارد؛ `action` را با query string (`?action=...`) می‌فرستید.

## مرجع API (فقط مواردی که این پنل‌ها لازم دارند)

### auth.php
- `GET auth.php?action=me` → کاربر وارد یا null. فیلدها: `{id, email, phone, name, role, created}`.
- `GET auth.php?action=csrf` → `{token}` (کلاینت خودش می‌گیرد).
- `POST auth.php?action=login` (json: `{identifier, password}`) → `{id, name, role}`.
- `POST auth.php?action=register` (json: `{name, email?, phone?, password}`) → `{message}` (اکانت ساخته و ورود خودکار).
- `POST auth.php?action=logout` → `{message}`.
- `POST auth.php?action=change-password` (json: `{old_password, new_password}`) → تغییر رمز (ورود لازم).
- `GET auth.php?action=users` → (ادمین) لیست کاربران؛ query `q` برای جست‌وجو. فیلدها: `{id, email, phone, name, role, status, created_at, last_login}`.
- `POST auth.php?action=update-user` (json: `{id, status:'active'|'blocked', role:'admin'|'user'}`) → (ادمین).

### settings.php
- `GET settings.php?action=get` → عمومی، بدون ورود: `{color_locked, site_name, site_tagline, site_phone, site_email, site_address, site_hours, currency, price_note, announcement}`.
- `GET settings.php?action=all` → (ادمین) همان‌ها.
- `POST settings.php?action=set` (json: object با کلیدهای بالا) → (ادمین) فقط کلیدهای مجاز ذخیره می‌شود. `color_locked`: `'1'` قفل / `'0'` باز.

### designs.php (ادمین)
- `GET designs.php?action=list` (query: `q`, `category_id`, `color_type`) → آرایه: `{id, filename, src, category_id, category, code, title, tags, color_type, is_active, is_featured, sort_order, created_at}`.
- `POST designs.php?action=create` — **multipart (FormData)**: فیلد `image` (فایل) + `title, code, category_id, color_type('bw'|'color'), tags, sort_order, is_active, is_featured`. → `{id}`.
- `POST designs.php?action=update` — همان فیلدها + `id`؛ فیلد `image` اختیاری (اگر نباشد تصویر قدیمی می‌ماند).
- `POST designs.php?action=delete` (json: `{id}`).

### categories.php
- `GET categories.php?action=list` → `{id, parent_id, title, grp('tattoo'|'color'), sort_order, is_active, design_count}`.
- `POST categories.php?action=create|update` (json: `{id?, title, grp, parent_id?, sort_order?, is_active}`).
- `POST categories.php?action=delete` (json: `{id}`) — اگر طرح داشته باشد 409 می‌دهد.

### requests.php
- `POST requests.php?action=create` (json: `{name, phone, type:'booking'|'consult'|'quote', message?, preferred_date?('YYYY-MM-DD'), design_id?}`) → عمومی.
- `GET requests.php?action=mine` → (ورود) درخواست‌های خودم.
- `GET requests.php?action=list` (query: `status`) → (ادمین).
- `POST requests.php?action=update` (json: `{id, status, admin_note?}`) → (ادمین).
- فیلد هر ردیف: `{id, user_id, name, phone, type, type_fa, design_id, design_label, message, preferred_date, status, status_fa, admin_note, created_at, updated_at}`. وضعیت‌ها: `new, in_progress, done, rejected, canceled`.

### favorites.php (ورود)
- `GET favorites.php?action=list` → `{design_id, src, code, title, category, color_type}`.
- `POST favorites.php?action=toggle` (json: `{design_id}`) → `{fav: true|false}`.

### saved-designs.php (ورود)
- `GET saved-designs.php?action=list` → `{id, title, thumb, created_at, updated_at}`.
- `GET saved-designs.php?id=N` → `{id, title, scene_json, thumb, created_at}` (فقط مالک).
- `POST saved-designs.php?action=save` (json: `{id?, title, scene_json, thumb}`) → `{id}`.
- `POST saved-designs.php?action=delete` (json: `{id}`).

### content.php
- `GET content.php?action=list` → عمومی، آیتم‌های فعال. فیلدها: `{id, ctype, title, body, meta, sort_order, is_active, created_at}`.
- `GET content.php?action=admin` → (ادمین) همه.
- `POST content.php?action=create|update` (json: `{id?, ctype, title, body?, meta?, sort_order?, is_active}`).
- `POST content.php?action=delete` (json: `{id}`).
- `ctype`: `price`(تعرفه) `portfolio`(نمونه‌کار) `faq` `contact`(تماس) `site`(درباره).

### stats.php (ادمین)
- `GET stats.php` → `{users_total, designs_total, designs_active, categories_total, requests_total, requests_by_status:{...}, favorites_total, saved_designs_total, views_7d:[{date,count}], views_total, top_designs:[{title,code,count}], recent_requests:[{id,name,phone,type,status,created_at}]}`.

### backup.php (ادمین)
- `GET backup.php?action=export` → **فایل JSON دانلود** (لینک مستقیم باز شود، نه از api() — از `apiUrl('backup.php?action=export')` با `window.open` یا `<a href>` استفاده کنید).
- `POST backup.php?action=import` (json: `{data: "<متن فایل پشتیبان>"}`) → `{message}`.

### catalog.php (عمومی)
- `GET catalog.php` (query: `category_id, color_type, q, page`) → گالری از این می‌خواند؛ فقط برای پنل‌ها لازم نیست.

---

## پنل ادمین — `admin/` (ارسال‌شده به عامل A)

### ساختار فایل
```
admin/index.html   قاب: سربرگ + منوی کناری/تب + ناحیه‌ی محتوا (خودتان ساده بسازید، بدون router پیچیده)
admin/js/admin.js  ماژول اصلی: router تب‌ها + auth gate (اگر me≠admin → فرم ورود ادمین)
admin/js/dashboard.js
admin/js/designs.js
admin/js/categories.js
admin/js/settings.js
admin/js/users.js
admin/js/requests.js
admin/js/content.js
admin/js/stats.js
admin/js/backup.js
```

### قواعد
- **auth gate**: در admin.js اول `auth.php?action=me` بگیرید. اگر `role!=='admin'`؛ فرم وارد شدن ادمین نشان دهید (ورود با auth.php?action=login). بعد از ورود پنل را بسازید. دکمه‌ی خروج در سربرگ.
- **تب‌ها** (همه باید جواب بدهند): داشبورد · طرح‌ها · دسته‌بندی‌ها · تنظیمات · کاربران · درخواست‌ها · محتوا · آمار · پشتیبان‌گیری.
- هر تب یک فایل js دارد که تابع `initX(rootEl)` export می‌کند؛ admin.js آن را صدا می‌زند.
- همه‌ی فرم‌ها `required` داشته باشند؛ هر عملیات موفق `toast('...')`.

### الزامات هر تب
1. **داشبورد**: ۶ کارت شمارنده + نمودار میله‌ای بازدید ۷ روز (divهای css) + جدول تازه‌ترین درخواست‌ها + طرح‌های محبوب.
2. **طرح‌ها**: جدول (تصویر کوچک / کد / عنوان / دسته / نوع رنگ / فعال / ویژه / عملیات) + فرم افزودن/ویرایش (آپلود فایل image با `<input type=file>` و FormData؛ فیلدهای title, code, category_id (از categories)، color_type رادیو، tags، is_active، is_featured، sort_order) + جست‌وجو + فیلتر دسته/رنگ + حذف با confirm.
3. **دسته‌بندی‌ها**: جدول (عنوان/گروه/ترتیب/فعال/تعداد طرح) + فرم افزودن/ویرایش (title, grp, sort_order, is_active) + حذف (خطای 409 را toast می‌کند).
4. **تنظیمات**: فرم با همه‌ی کلیدهای settings (text، textarea، phone/email) + سوییچ color_locked (نشان دهد: قفل ⇒ تب طرح‌های رنگی در گالری بسته) + دکمه ذخیره → `action=set`.
5. **کاربران**: جست‌وجو + جدول (نام/ایمیل/تلفن/نقش/وضعیت/آخرین ورود) + تغییر نقش (admin/user) و وضعیت (active/blocked) با دکمه‌ی تغییر. برای کاربرِ واردِ فعلی، دکمه‌های تغییر را غیرفعال (grey) کنید چون سرور اجازه‌ی تغییر حسابِ خودش را نمی‌دهد.

6. **درخواست‌ها**: فیلتر وضعیت + جدول (نام/تلفن/نوع/تاریخ/وضعیت/پیام) + فرم تغییر وضعیت و یادداشت (در هر ردیف) + برچسب‌های فارسی `status_fa`/`type_fa`.
7. **محتوا**: فیلتر ctype + جدول + فرم افزودن/ویرایش (ctype, title, body textarea, meta, sort_order, is_active) + حذف.
8. **آمار**: خروجی stats.php را به‌صورت کارت/جدول/نمودار ساده نمایش بده.
9. **پشتیبان‌گیری**: دکمه «دانلود پشتیبان» (لینک مستقیم export) + فرم آپلود فایل JSON پشتیبان و دکمه «بازیابی» (content از readTextFile → import) + هشدار امنیتی.

### کیفیت
- `node --check` روی هر فایل js باید PASS باشد.
- بدون خطای ران‌تایم در مرورگر (به‌خصوص وقتی API در دسترس نیست، پیام خطا نشان بدهید).

---

## پنل کاربری — `account/` (ارسال‌شده به عامل B)

### ساختار فایل
```
account/index.html   قاب: سربرگ (نام کاربر + خروج + لینک بازگشت به گالری) + تب‌ها
account/js/account.js  auth gate + router تب‌ها
account/js/profile.js  ورود/ثبت‌نام + پروفایل + تغییر رمز
account/js/my-designs.js  طرح‌های ذخیره‌شده
account/js/favorites.js  علاقه‌مندی‌ها
account/js/my-requests.js  درخواست‌های من + فرم ثبت درخواست
```

### قواعد
- **auth gate**: `me` را بگیرید؛ اگر null → فرم «ورود / ثبت‌نام» (تب‌بندی). ورود با login، ثبت‌نام با register (فیلد نام + ایمیل یا تلفن + رمز). بعد از ورود تب‌ها ظاهر می‌شوند.
- پروفایل: نمایش نام/ایمیل/تلفن، تغییر رمز (change-password)، لینک «ورود به گالری» (به `../index.html`).
- **طرح‌های من**: جدول با thumbnail (img.src=thumb) + تاریخ + حذف. دکمه «باز کردن در ادیتور» → `../index.html#saved=ID` (مسیر هش؛ منطق بازکردن در همین پروژه در فاز بعدی توسط من پیاده می‌شود؛ فقط لینک بسازید).
- **علاقه‌مندی‌ها**: شبکه‌ای از تصاویر (src از API) + دکمه حذف (toggle) + لینک «مشاهده در گالری» `../index.html`.
- **درخواست‌های من**: جدول درخواست‌های خودم (`action=mine`، با status_fa/type_fa و تاریخ) + فرم «ثبت درخواست جدید» (نوع رادیو booking/consult/quote + تلفن + تاریخ ترجیحی + توضیح) → `action=create`.
- همه‌جا `toast` برای موفقیت/خطا.

---

## تحویل و پذیرش (برای هر دو عامل)
1. همه‌ی فایل‌ها ساخته شوند بدون تغییر فایل‌های API/گالری/ادیتور.
2. `node --check` روی همه‌ی jsها PASS (با node از `dsh-runtimes` یا هر node).
3. در پایان، چک‌لیست کوتاه از فایل‌های ساخته‌شده + خلاصه عملکردها برگردانید.
