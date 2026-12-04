// پنل ادمین — محتوای سایت (تعرفه/نمونه‌کار/FAQ/تماس/درباره)
import { api } from '../../src/api-client.js?v=1';
import { el, toast } from '../../src/web-utils.js?v=1';

const TYPES = [
  ['site', 'درباره‌ی استودیو'], ['price', 'تعرفه‌ها'], ['portfolio', 'نمونه‌کارها'],
  ['faq', 'پرسش‌های پرتکرار'], ['contact', 'تماس'],
];

export async function init(root) {
  const tools = el('div', { class: 'toolbar-row' },
    el('select', { id: 'ct-filter' }, el('option', { value: '', text: 'همهٔ انواع' }), ...TYPES.map((t) => el('option', { value: t[0], text: t[1] }))),
    el('button', { class: 'btn btn-primary', id: 'ct-add', text: '+ افزودن' }));

  const formCard = el('div', { class: 'panel-card', hidden: true, id: 'ct-form-wrap' },
    el('h2', { id: 'ct-form-title' }),
    el('form', { id: 'ct-form' },
      el('div', { class: 'form-grid' },
        el('div', null, el('label', { class: 'fld', text: 'نوع' }), el('select', { id: 'ct-ctype' }, ...TYPES.map((t) => el('option', { value: t[0], text: t[1] })))),
        el('div', null, el('label', { class: 'fld', text: 'عنوان' }), el('input', { type: 'text', id: 'ct-title' })),
        el('div', null, el('label', { class: 'fld', text: 'ترتیب' }), el('input', { type: 'number', id: 'ct-sort', value: 0 }))),
      el('label', { class: 'fld', text: 'متن' }), el('textarea', { id: 'ct-body' }),
      el('label', { class: 'fld', text: 'فراداده (اختیاری، JSON)' }), el('textarea', { id: 'ct-meta', style: 'min-height:50px' }),
      el('label', { class: 'chk' }, el('input', { type: 'checkbox', id: 'ct-active' }), 'فعال'),
      el('div', { style: 'display:flex;gap:8px;margin-top:14px' },
        el('button', { type: 'submit', class: 'btn btn-primary', text: 'ذخیره' }),
        el('button', { type: 'button', class: 'btn', id: 'ct-cancel', text: 'انصراف' }))));

  const listCard = el('div', { class: 'panel-card' }, el('h2', { text: 'آیتم‌های محتوا' }), el('div', { id: 'ct-list' }));

  root.replaceChildren(tools, formCard, listCard);
  const listEl = document.getElementById('ct-list');
  const form = document.getElementById('ct-form');
  const formWrap = document.getElementById('ct-form-wrap');

  async function render() {
    listEl.replaceChildren(el('div', { class: 'empty', text: 'در حال بارگذاری…' }));
    let rows;
    try {
      rows = (await api('content.php?action=admin')) || [];
    } catch (e) {
      listEl.replaceChildren(el('div', { class: 'empty', text: 'خطا: ' + e.message }));
      return;
    }
    const filter = document.getElementById('ct-filter').value;
    const shown = rows.filter((r) => !filter || r.ctype === filter);
    if (!shown.length) {
      listEl.replaceChildren(el('div', { class: 'empty', text: 'آیتمی یافت نشد.' }));
      return;
    }
    const table = el('table', { class: 'table' },
      el('thead', null, el('tr', null,
        el('th', { text: 'نوع' }), el('th', { text: 'عنوان' }), el('th', { text: 'وضعیت' }), el('th', { text: 'عملیات' }))));
    const tb = el('tbody');
    for (const r of shown) {
      const typeName = (TYPES.find((t) => t[0] === r.ctype) || [r.ctype, r.ctype])[1];
      tb.appendChild(el('tr', null,
        el('td', { text: typeName, class: 'muted' }),
        el('td', { text: r.title || '(بدون عنوان)' }),
        el('td', null, r.is_active
          ? el('span', { class: 'badge badge-active', text: 'فعال' })
          : el('span', { class: 'badge badge-blocked', text: 'غیرفعال' })),
        el('td', { style: 'white-space:nowrap' },
          el('button', { class: 'btn', text: 'ویرایش' }).also((b) => b.addEventListener('click', () => openForm(r))),
          ' ',
          el('button', { class: 'btn btn-danger', text: 'حذف' }).also((b) => b.addEventListener('click', () => del(r))))));
    }
    table.appendChild(tb);
    listEl.replaceChildren(table);
  }

  function openForm(row) {
    form.reset();
    form.dataset.id = row ? String(row.id) : '';
    document.getElementById('ct-ctype').value = row ? row.ctype : 'site';
    document.getElementById('ct-title').value = row ? (row.title || '') : '';
    document.getElementById('ct-body').value = row ? (row.body || '') : '';
    document.getElementById('ct-meta').value = row ? (row.meta || '') : '';
    document.getElementById('ct-sort').value = row ? row.sort_order : 0;
    document.getElementById('ct-active').checked = row ? row.is_active : true;
    document.getElementById('ct-form-title').textContent = row ? 'ویرایش آیتم' : 'افزودن آیتم';
    formWrap.hidden = false;
    formWrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function del(row) {
    if (!window.confirm('آیتم «' + (row.title || row.id) + '» حذف شود؟')) return;
    try {
      await api('content.php?action=delete', { json: { id: row.id } });
      toast('حذف شد.');
      render();
    } catch (e) {
      toast(e.message, true);
    }
  }

  document.getElementById('ct-add').addEventListener('click', () => openForm(null));
  document.getElementById('ct-cancel').addEventListener('click', () => { formWrap.hidden = true; });
  document.getElementById('ct-filter').addEventListener('change', render);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = form.dataset.id;
    const payload = {
      ctype: document.getElementById('ct-ctype').value,
      title: document.getElementById('ct-title').value.trim(),
      body: document.getElementById('ct-body').value,
      meta: document.getElementById('ct-meta').value.trim(),
      sort_order: Number(document.getElementById('ct-sort').value) || 0,
      is_active: document.getElementById('ct-active').checked ? 1 : 0,
    };
    if (id) payload.id = Number(id);
    try {
      await api('content.php?action=' + (id ? 'update' : 'create'), { json: payload });
      toast(id ? 'آیتم به‌روزرسانی شد.' : 'آیتم جدید ساخته شد.');
      formWrap.hidden = true;
      render();
    } catch (err) {
      toast(err.message, true);
    }
  });

  await render();
}
