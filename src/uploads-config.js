/**
 * آدرس تصاویر طرح‌ها.
 *
 * طرح‌های دسته‌بندی‌شده در /design/uploads روی دامنه‌ی darnial.ir هستند. آن سرور
 * هدر CORS نمی‌فرستد و بافت تصویر در WebGL بارگذاری نمی‌شود، بنابراین تصاویر
 * از طریق پروکسی همین دامنه (uploads-image.php) سرو می‌شوند: هم‌مبدأ، بدون
 * مشکل CORS و بدون وابستگی به تنظیمات سرور دیگر.
 *
 * مسیر پروکسی نسبی است تا اپ در هر زیرپوشه‌ای درست کار کند.
 */

const PROXY = 'uploads-image.php';

export const UPLOAD_BASE = new URL(PROXY, document.baseURI).href + '?f=';

/** آدرس کامل و امن یک فایل طرح را می‌سازد. */
export function uploadUrl(file) {
  const name = String(file == null ? '' : file);
  if (/^https?:\/\//i.test(name)) return name;
  const clean = name.charAt(0) === '/' ? name.slice(1) : name;
  return UPLOAD_BASE + clean.split('/').map(encodeURIComponent).join('/');
}
