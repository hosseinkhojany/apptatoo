// کاتالوگ دیتابیس (api/catalog.php) برای گالری صفحه‌ی اول.
// وقتی دیتابیس نصب و فعال باشد، گالری طرح‌ها و دسته‌بندی‌های مدیریت‌شده در پنل ادمین را
// از این منبع می‌خواند و اگر در دسترس نبود، مسیر قبلی (ریموت + uploads + پک) برقرار می‌ماند.

import { api } from './api-client.js?v=2';

/**
 * @param {{category_id?:number, color_type?:string, q?:string, page?:number}} params
 * @returns {Promise<{available:boolean, items:Array, categories:object|null, hasMore:boolean, page:number}>}
 */
export async function fetchCatalog(params = {}) {
  const qs = new URLSearchParams();
  if (params.category_id) qs.set('category_id', String(params.category_id));
  if (params.color_type) qs.set('color_type', params.color_type);
  if (params.q) qs.set('q', params.q);
  if (params.page) qs.set('page', String(params.page));

  let d;
  try {
    d = await api('catalog.php?' + qs.toString());
  } catch (e) {
    return { available: false, items: [], categories: null, hasMore: false, page: 1 };
  }
  if (!d || d.available !== true) {
    return { available: false, items: [], categories: null, hasMore: false, page: 1 };
  }

  const items = (d.designs || []).map((ds) => ({
    id: 'db:' + ds.id,
    design_id: ds.id,
    src: ds.src,
    label: ds.title,
    credit: ds.code ? 'کد ' + ds.code : '',
    origin: 'db',
  }));

  // دسته‌ها به شکل گروه‌بندی گالری (تتو/رنگی) در می‌آیند تا با fillCategories سازگار باشند
  const grouped = {};
  for (const c of d.categories || []) {
    const g = c.grp === 'color' ? 'color' : 'tattoo';
    (grouped[g] = grouped[g] || []).push({ title: c.title, count: Number(c.design_count) || 0, id: Number(c.id) });
  }
  const groups = [];
  if (grouped.tattoo) groups.push({ title: 'تتو', tags: grouped.tattoo });
  if (grouped.color) groups.push({ title: 'رنگی', tags: grouped.color });

  return {
    available: true,
    items,
    categories: { groups, uncategorized: 0 },
    hasMore: Boolean(d.has_more),
    page: Number(d.page) || 1,
  };
}
