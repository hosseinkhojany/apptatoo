// پنل ادمین — داشبورد
import { api } from '../../src/api-client.js?v=1';
import { el, faNum, fmtDate } from '../../src/web-utils.js?v=1';

const STATUS_FA = { new: 'جدید', in_progress: 'در حال بررسی', done: 'انجام‌شده', rejected: 'رد شده', canceled: 'لغو شده' };
const TYPE_FA = { booking: 'رزرو نوبت', consult: 'مشاوره', quote: 'استعلام قیمت' };

export async function init(root) {
  root.textContent = 'در حال بارگذاری…';
  let s;
  try {
    s = await api('stats.php');
  } catch (e) {
    root.replaceChildren(el('div', { class: 'empty', text: 'آمار در دسترس نیست: ' + e.message }));
    return;
  }

  const cards = [
    ['کاربران', s.users_total], ['طرح‌ها', s.designs_total], ['طرح‌های فعال', s.designs_active],
    ['درخواست‌ها', s.requests_total], ['علاقه‌مندی‌ها', s.favorites_total],
    ['اکانت طرح', s.saved_designs_total], ['بازدید', s.views_total],
  ];
  const statGrid = el('div', { class: 'stat-grid' });
  for (const [lbl, num] of cards) {
    statGrid.appendChild(el('div', { class: 'stat' }, el('div', { class: 'num', text: faNum(num) }), el('div', { class: 'lbl', text: lbl })));
  }

  // بازدید ۷ روز اخیر
  const chart = el('div', { class: 'panel-card' }, el('h2', { text: 'بازدید ۷ روز اخیر' }));
  const views = s.views_7d || [];
  const max = Math.max(1, ...views.map((v) => v.count));
  for (const v of views) {
    const pct = Math.round((v.count / max) * 100);
    chart.appendChild(el('div', { class: 'bar-row' },
      el('div', { class: 'lbl' }, el('span', { text: v.date }), el('span', { text: faNum(v.count) })),
      el('div', { class: 'bar-track' }, el('div', { class: 'bar-fill', style: 'width:' + pct + '%' }))));
  }
  if (!views.length) chart.appendChild(el('div', { class: 'empty', text: 'بازدیدی ثبت نشده است.' }));

  // تازه‌ترین درخواست‌ها
  const reqCard = el('div', { class: 'panel-card' }, el('h2', { text: 'تازه‌ترین درخواست‌ها' }));
  const reqs = s.recent_requests || [];
  if (!reqs.length) {
    reqCard.appendChild(el('div', { class: 'empty', text: 'درخواستی ثبت نشده است.' }));
  } else {
    const table = el('table', { class: 'table' },
      el('thead', null, el('tr', null,
        el('th', { text: 'نام' }), el('th', { text: 'تلفن' }), el('th', { text: 'نوع' }),
        el('th', { text: 'وضعیت' }), el('th', { text: 'تاریخ' }))));
    const tb = el('tbody');
    for (const r of reqs) {
      tb.appendChild(el('tr', null,
        el('td', { text: r.name }), el('td', { text: r.phone, class: 'muted' }),
        el('td', { text: TYPE_FA[r.type] || r.type }),
        el('td', null, el('span', { class: 'badge badge-' + r.status, text: STATUS_FA[r.status] || r.status })),
        el('td', { text: fmtDate(r.created_at), class: 'muted' })));
    }
    table.appendChild(tb);
    reqCard.appendChild(table);
  }

  // طرح‌های محبوب
  const topCard = el('div', { class: 'panel-card' }, el('h2', { text: 'طرح‌های محبوب' }));
  const tops = s.top_designs || [];
  if (!tops.length) {
    topCard.appendChild(el('div', { class: 'empty', text: 'هنوز علاقه‌مندی ثبت نشده است.' }));
  } else {
    for (const t of tops) {
      topCard.appendChild(el('div', { class: 'bar-row' },
        el('div', { class: 'lbl' }, el('span', { text: t.title || 'طرح' }), el('span', { text: faNum(t.count) }))));
    }
  }

  root.replaceChildren(statGrid, chart, reqCard, topCard);
}
