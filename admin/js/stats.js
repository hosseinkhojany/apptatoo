// پنل ادمین — آمار و گزارش کامل
import { api } from '../../src/api-client.js?v=1';
import { el, faNum, fmtDate } from '../../src/web-utils.js?v=1';

const TYPE_FA = { booking: 'رزرو نوبت', consult: 'مشاوره', quote: 'استعلام قیمت' };
const STATUS_FA = { new: 'جدید', in_progress: 'در حال بررسی', done: 'انجام‌شده', rejected: 'رد شده', canceled: 'لغو شده' };

export async function init(root) {
  root.textContent = 'در حال بارگذاری…';
  let s;
  try { s = await api('stats.php'); } catch (e) {
    root.replaceChildren(el('div', { class: 'empty', text: 'آمار در دسترس نیست: ' + e.message }));
    return;
  }

  const stats = el('div', { class: 'stat-grid' },
    el('div', { class: 'stat' }, el('div', { class: 'num', text: faNum(s.users_total) }), el('div', { class: 'lbl', text: 'کاربران' })),
    el('div', { class: 'stat' }, el('div', { class: 'num', text: faNum(s.designs_total) }), el('div', { class: 'lbl', text: 'طرح‌ها (' + faNum(s.designs_active) + ' فعال)' })),
    el('div', { class: 'stat' }, el('div', { class: 'num', text: faNum(s.categories_total) }), el('div', { class: 'lbl', text: 'دسته‌ها' })),
    el('div', { class: 'stat' }, el('div', { class: 'num', text: faNum(s.requests_total) }), el('div', { class: 'lbl', text: 'درخواست‌ها' })),
    el('div', { class: 'stat' }, el('div', { class: 'num', text: faNum(s.views_total) }), el('div', { class: 'lbl', text: 'بازدید کل' })),
    el('div', { class: 'stat' }, el('div', { class: 'num', text: faNum(s.favorites_total) }), el('div', { class: 'lbl', text: 'علاقه‌مندی‌ها' })));

  const byStatusCard = el('div', { class: 'panel-card' }, el('h2', { text: 'درخواست‌ها بر اساس وضعیت' }));
  const byStatus = s.requests_by_status || {};
  const maxR = Math.max(1, ...STATUS_FA.map((v, i) => { const k = ['new', 'in_progress', 'done', 'rejected', 'canceled'][i]; return byStatus[k] || 0; }));
  for (const k of Object.keys(STATUS_FA)) {
    const c = byStatus[k] || 0;
    byStatusCard.appendChild(el('div', { class: 'bar-row' },
      el('div', { class: 'lbl' }, el('span', { text: STATUS_FA[k] }), el('span', { text: faNum(c) })),
      el('div', { class: 'bar-track' }, el('div', { class: 'bar-fill', style: 'width:' + Math.round(c / maxR * 100) + '%' }))));
  }

  const viewsCard = el('div', { class: 'panel-card' }, el('h2', { text: 'بازدید روزانه (۷ روز اخیر)' }));
  const views = s.views_7d || [];
  const maxV = Math.max(1, ...views.map((v) => v.count));
  for (const v of views) {
    viewsCard.appendChild(el('div', { class: 'bar-row' },
      el('div', { class: 'lbl' }, el('span', { text: v.date }), el('span', { text: faNum(v.count) })),
      el('div', { class: 'bar-track' }, el('div', { class: 'bar-fill', style: 'width:' + Math.round(v.count / maxV * 100) + '%' }))));
  }
  if (!views.length) viewsCard.appendChild(el('div', { class: 'empty', text: 'داده‌ای نیست.' }));

  const recentCard = el('div', { class: 'panel-card' }, el('h2', { text: 'تازه‌ترین درخواست‌ها' }));
  const recs = s.recent_requests || [];
  if (!recs.length) {
    recentCard.appendChild(el('div', { class: 'empty', text: 'درخواستی نیست.' }));
  } else {
    const table = el('table', { class: 'table' },
      el('thead', null, el('tr', null, el('th', { text: 'نام' }), el('th', { text: 'تلفن' }), el('th', { text: 'نوع' }), el('th', { text: 'وضعیت' }), el('th', { text: 'تاریخ' }))));
    const tb = el('tbody');
    for (const r of recs) {
      tb.appendChild(el('tr', null,
        el('td', { text: r.name }), el('td', { text: r.phone, class: 'muted' }),
        el('td', { text: TYPE_FA[r.type] || r.type }),
        el('td', null, el('span', { class: 'badge badge-' + r.status, text: STATUS_FA[r.status] || r.status })),
        el('td', { text: fmtDate(r.created_at), class: 'muted' })));
    }
    table.appendChild(tb);
    recentCard.appendChild(table);
  }

  root.replaceChildren(stats, byStatusCard, viewsCard, recentCard);
}
