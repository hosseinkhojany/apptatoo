// پنل کاربری — درخواست‌های من و ثبت درخواست جدید
import { api } from '../../src/api-client.js?v=2';
import { el, toast, toEnDigits, fmtDate } from '../../src/web-utils.js?v=1';

export async function init(root) {
  const formCard = el('div', { class: 'panel-card' },
    el('h2', { text: 'ثبت درخواست جدید' }),
    el('form', { id: 'req-form' },
      el('div', { class: 'form-grid' },
        el('div', null, el('label', { class: 'fld', text: 'نام' }), el('input', { type: 'text', id: 'rq-name', required: true })),
        el('div', null, el('label', { class: 'fld', text: 'تلفن' }), el('input', { type: 'tel', id: 'rq-phone', required: true, dir: 'ltr', style: 'text-align:left' })),
        el('div', null, el('label', { class: 'fld', text: 'نوع درخواست' }),
          el('select', { id: 'rq-type' },
            el('option', { value: 'booking', text: 'رزرو نوبت' }),
            el('option', { value: 'consult', text: 'مشاوره' }),
            el('option', { value: 'quote', text: 'استعلام قیمت' }))),
        el('div', null, el('label', { class: 'fld', text: 'تاریخ ترجیحی (اختیاری)' }), el('input', { type: 'date', id: 'rq-date' }))),
      el('label', { class: 'fld', text: 'توضیحات' }), el('textarea', { id: 'rq-message', placeholder: 'مثلاً طرح/اندازه/محل…' }),
      el('button', { type: 'submit', class: 'btn btn-primary', text: 'ارسال درخواست' })));

  const listCard = el('div', { class: 'panel-card' }, el('h2', { text: 'پیگیری درخواست‌های من' }), el('div', { id: 'req-list' }));
  root.replaceChildren(formCard, listCard);
  const listEl = document.getElementById('req-list');

  document.getElementById('req-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      name: document.getElementById('rq-name').value.trim(),
      phone: toEnDigits(document.getElementById('rq-phone').value),
      type: document.getElementById('rq-type').value,
      message: document.getElementById('rq-message').value.trim(),
    };
    const date = document.getElementById('rq-date').value;
    if (date) payload.preferred_date = date;
    try {
      await api('requests.php?action=create', { json: payload });
      toast('درخواست شما ثبت شد.');
      e.target.reset();
      render();
    } catch (err) { toast(err.message, true); }
  });

  async function render() {
    listEl.replaceChildren(el('div', { class: 'empty', text: 'در حال بارگذاری…' }));
    let rows;
    try { rows = (await api('requests.php?action=mine')) || []; } catch (e) {
      listEl.replaceChildren(el('div', { class: 'empty', text: 'خطا: ' + e.message }));
      return;
    }
    if (!rows.length) {
      listEl.replaceChildren(el('div', { class: 'empty', text: 'درخواستی ثبت نکرده‌اید.' }));
      return;
    }
    const table = el('table', { class: 'table' },
      el('thead', null, el('tr', null,
        el('th', { text: 'نوع' }), el('th', { text: 'تاریخ ثبت' }), el('th', { text: 'توضیح' }), el('th', { text: 'وضعیت' }))));
    const tb = el('tbody');
    for (const r of rows) {
      tb.appendChild(el('tr', null,
        el('td', { text: r.type_fa }),
        el('td', { text: fmtDate(r.created_at), class: 'muted' }),
        el('td', { text: r.message || '—' }),
        el('td', null, el('span', { class: 'badge badge-' + r.status, text: r.status_fa }))));
    }
    table.appendChild(tb);
    listEl.replaceChildren(table);
  }

  await render();
}
