// پنل ادمین — درخواست‌ها و رزرو نوبت
import { api } from '../../src/api-client.js?v=2';
import { el, toast, fmtDate } from '../../src/web-utils.js?v=1';

const STATUSES = ['new', 'in_progress', 'done', 'rejected', 'canceled'];
const STATUS_FA = { new: 'جدید', in_progress: 'در حال بررسی', done: 'انجام‌شده', rejected: 'رد شده', canceled: 'لغو شده' };

export async function init(root) {
  const tools = el('div', { class: 'toolbar-row' },
    el('select', { id: 'r-status' },
      el('option', { value: '', text: 'همهٔ وضعیت‌ها' }),
      ...STATUSES.map((s) => el('option', { value: s, text: STATUS_FA[s] }))),
    el('button', { class: 'btn', id: 'r-refresh', text: 'نمایش' }));

  const listCard = el('div', { class: 'panel-card' }, el('h2', { text: 'درخواست‌ها' }), el('div', { id: 'r-list' }));
  root.replaceChildren(tools, listCard);
  const listEl = document.getElementById('r-list');

  async function render() {
    listEl.replaceChildren(el('div', { class: 'empty', text: 'در حال بارگذاری…' }));
    let rows;
    try {
      const status = document.getElementById('r-status').value;
      rows = (await api('requests.php?action=list' + (status ? '&status=' + status : ''))) || [];
    } catch (e) {
      listEl.replaceChildren(el('div', { class: 'empty', text: 'خطا: ' + e.message }));
      return;
    }
    if (!rows.length) {
      listEl.replaceChildren(el('div', { class: 'empty', text: 'درخواستی یافت نشد.' }));
      return;
    }
    const table = el('table', { class: 'table' },
      el('thead', null, el('tr', null,
        el('th', { text: 'نام/تلفن' }), el('th', { text: 'نوع' }), el('th', { text: 'تاریخ' }),
        el('th', { text: 'توضیح' }), el('th', { text: 'وضعیت' }), el('th', { text: 'اقدام' }))));
    const tb = el('tbody');
    for (const r of rows) {
      const statusSel = el('select', {}, ...STATUSES.map((s) => el('option', { value: s, selected: r.status === s, text: STATUS_FA[s] })));
      const note = el('input', { type: 'text', value: r.admin_note || '', placeholder: 'یادداشت ادمین…' });
      const save = el('button', { class: 'btn btn-primary', text: 'ثبت' });
      save.addEventListener('click', async () => {
        try {
          await api('requests.php?action=update', { json: { id: Number(r.id), status: statusSel.value, admin_note: note.value } });
          toast('درخواست #' + r.id + ' به‌روزرسانی شد.');
          render();
        } catch (e) {
          toast(e.message, true);
        }
      });
      tb.appendChild(el('tr', null,
        el('td', null, el('div', { text: r.name }), el('div', { class: 'muted', style: 'font-size:12px', text: r.phone })),
        el('td', { text: r.type_fa }),
        el('td', { text: fmtDate(r.created_at), class: 'muted' }),
        el('td', { text: (r.preferred_date ? 'تاریخ: ' + r.preferred_date + ' — ' : '') + (r.message || '') }),
        el('td', null, el('span', { class: 'badge badge-' + r.status, text: r.status_fa })),
        el('td', { style: 'white-space:nowrap' }, statusSel, note, save)));
    }
    table.appendChild(tb);
    listEl.replaceChildren(table);
  }

  document.getElementById('r-refresh').addEventListener('click', render);
  await render();
}
