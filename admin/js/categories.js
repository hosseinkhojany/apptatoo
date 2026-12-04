// پنل ادمین — دسته‌بندی‌ها
import { api } from '../../src/api-client.js?v=2';
import { el, toast, faNum } from '../../src/web-utils.js?v=2';

export async function init(root) {
  const formCard = el('div', { class: 'panel-card' },
    el('h2', { id: 'cform-title', text: 'افزودن دسته‌بندی' }),
    el('form', { id: 'cform' },
      el('div', { class: 'form-grid' },
        el('div', null, el('label', { class: 'fld', text: 'عنوان' }), el('input', { type: 'text', id: 'c-title', required: true })),
        el('div', null, el('label', { class: 'fld', text: 'ترتیب' }), el('input', { type: 'number', id: 'c-sort', value: 0 })),
        el('div', null, el('label', { class: 'fld', text: 'گروه' }),
          el('label', { class: 'chk' }, el('input', { type: 'radio', name: 'cgrp', id: 'c-grp-tattoo' }), 'تتو (سیاه و سفید)'),
          el('label', { class: 'chk' }, el('input', { type: 'radio', name: 'cgrp', id: 'c-grp-color' }), 'رنگی')),
        el('div', null, el('label', { class: 'chk' }, el('input', { type: 'checkbox', id: 'c-active' }), 'فعال'))),
      el('div', { style: 'display:flex;gap:8px;margin-top:14px' },
        el('button', { type: 'submit', class: 'btn btn-primary', text: 'ذخیره' }),
        el('button', { type: 'button', class: 'btn', id: 'c-cancel', text: 'انصراف' }))));

  const listCard = el('div', { class: 'panel-card' }, el('h2', { text: 'دسته‌بندی‌ها' }), el('div', { id: 'c-list' }));

  root.replaceChildren(formCard, listCard);
  const listEl = document.getElementById('c-list');

  async function render() {
    listEl.replaceChildren(el('div', { class: 'empty', text: 'در حال بارگذاری…' }));
    let rows;
    try {
      rows = (await api('categories.php?action=list')) || [];
    } catch (e) {
      listEl.replaceChildren(el('div', { class: 'empty', text: 'خطا: ' + e.message }));
      return;
    }
    if (!rows.length) {
      listEl.replaceChildren(el('div', { class: 'empty', text: 'دسته‌ای ثبت نشده است.' }));
      return;
    }
    const table = el('table', { class: 'table' },
      el('thead', null, el('tr', null,
        el('th', { text: 'عنوان' }), el('th', { text: 'گروه' }), el('th', { text: 'ترتیب' }),
        el('th', { text: 'تعداد طرح' }), el('th', { text: 'وضعیت' }), el('th', { text: 'عملیات' }))));
    const tb = el('tbody');
    for (const r of rows) {
      tb.appendChild(el('tr', null,
        el('td', { text: r.title }),
        el('td', { text: r.grp === 'color' ? 'رنگی' : 'تتو', class: 'muted' }),
        el('td', { text: faNum(r.sort_order) }),
        el('td', { text: faNum(r.design_count) }),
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
    f.reset();
    if (row) {
      f.dataset.id = String(row.id);
      document.getElementById('c-title').value = row.title;
      document.getElementById('c-sort').value = row.sort_order;
      if (row.grp === 'color') { document.getElementById('c-grp-color').checked = true; } else { document.getElementById('c-grp-tattoo').checked = true; }
      document.getElementById('c-active').checked = row.is_active;
      document.getElementById('cform-title').textContent = 'ویرایش دسته‌بندی';
    } else {
      f.dataset.id = '';
      f.reset();
      document.getElementById('c-grp-tattoo').checked = true;
      document.getElementById('c-active').checked = true;
      document.getElementById('cform-title').textContent = 'افزودن دسته‌بندی';
    }
    formCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function del(row) {
    if (!window.confirm('دسته «' + row.title + '» حذف شود؟')) return;
    try {
      await api('categories.php?action=delete', { json: { id: row.id } });
      toast('دسته حذف شد.');
      render();
    } catch (e) {
      toast(e.message, true);
    }
  }

  const f = formCard.querySelector('form');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = f.dataset.id;
    const payload = {
      title: document.getElementById('c-title').value.trim(),
      grp: document.getElementById('c-grp-color').checked ? 'color' : 'tattoo',
      sort_order: Number(document.getElementById('c-sort').value) || 0,
      is_active: document.getElementById('c-active').checked ? 1 : 0,
    };
    if (id) payload.id = Number(id);
    try {
      await api('categories.php?action=' + (id ? 'update' : 'create'), { json: payload });
      toast(id ? 'دسته به‌روزرسانی شد.' : 'دسته جدید ساخت شد.');
      f.reset();
      document.getElementById('c-grp-tattoo').checked = true;
      document.getElementById('c-active').checked = true;
      render();
    } catch (err) {
      toast(err.message, true);
    }
  });

  document.getElementById('c-cancel').addEventListener('click', () => { f.reset(); f.dataset.id = ''; document.getElementById('cform-title').textContent = 'افزودن دسته‌بندی'; });

  await render();
}
