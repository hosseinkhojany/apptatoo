// پنل ادمین — مدیریت طرح‌ها (آپلود/ویرایش/حذف)
import { api } from '../../src/api-client.js?v=2';
import { el, toast } from '../../src/web-utils.js?v=2';

let cats = [];
let filters = { q: '', category_id: 0, color_type: '' };

async function loadCategories() {
  try {
    cats = (await api('categories.php?action=list')) || [];
  } catch (e) {
    cats = [];
  }
}

async function fetchDesigns() {
  const qs = new URLSearchParams();
  if (filters.q) qs.set('q', filters.q);
  if (filters.category_id) qs.set('category_id', String(filters.category_id));
  if (filters.color_type) qs.set('color_type', filters.color_type);
  return (await api('designs.php?action=list&' + qs.toString())) || [];
}

function catName(id) {
  const c = cats.find((c) => c.id === id);
  return c ? c.title : '—';
}

function catOptions(selectedId, idAttr) {
  idAttr = idAttr || 'design-category';
  return el('select', { id: idAttr }, el('option', { value: 0, text: 'بدون دسته' }), ...cats.map((c) =>
    el('option', { value: c.id, selected: c.id === selectedId, text: c.title })));
}

function openForm(root, row) {
  const card = document.getElementById('dform');
  const isEdit = Boolean(row);
  const f = card.querySelector('form');
  f.reset();
  f.dataset.id = isEdit ? String(row.id) : '';
  f.querySelector('#design-code').value = row ? (row.code || '') : '';
  f.querySelector('#design-title').value = row ? (row.title || '') : '';
  f.querySelector('#design-tags').value = row ? (row.tags || '') : '';
  f.querySelector('#design-sort').value = row ? row.sort_order : 0;
  f.querySelector('#design-color-bw').checked = !row || row.color_type !== 'color';
  f.querySelector('#design-color-color').checked = row && row.color_type === 'color';
  f.querySelector('#design-active').checked = row ? row.is_active : true;
  f.querySelector('#design-featured').checked = row ? Boolean(row.is_featured) : false;
  const catSelect = f.querySelector('#design-category');
  catSelect.value = row && row.category_id ? String(row.category_id) : '';
  f.querySelector('#dform-title').textContent = isEdit ? 'ویرایش طرح (کد ' + (row.code || row.id) + ')' : 'افزودن طرح جدید';
  card.hidden = false;
  f.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

export async function init(root) {
  await loadCategories();
  const tools = el('div', { class: 'toolbar-row' },
    el('input', { type: 'search', id: 'd-q', placeholder: 'جست‌وجو…', style: 'max-width:220px' }),
    catOptions(0, 'd-cat'),
    el('select', { id: 'd-color' }, el('option', { value: '', text: 'همهٔ رنگ‌ها' }), el('option', { value: 'bw', text: 'سیاه و سفید' }), el('option', { value: 'color', text: 'رنگی' })),
    el('button', { class: 'btn', id: 'd-search', text: 'جست‌وجو' }),
    el('button', { class: 'btn btn-primary', id: 'd-add', text: '+ افزودن طرح' }));

  const dform = el('div', { class: 'panel-card', id: 'dform', hidden: true },
    el('h2', { id: 'dform-title' }),
    el('form', { id: 'dform-form' },
      el('div', { class: 'form-grid' },
        el('div', null, el('label', { class: 'fld', text: 'تصویر طرح (اختیاری در ویرایش)' }), el('input', { type: 'file', id: 'design-image', accept: 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml' })),
        el('div', null, el('label', { class: 'fld', text: 'کد طرح' }), el('input', { type: 'text', id: 'design-code', placeholder: 'مثلاً ۱۰۰۱' })),
        el('div', null, el('label', { class: 'fld', text: 'عنوان' }), el('input', { type: 'text', id: 'design-title' })),
        el('div', null, el('label', { class: 'fld', text: 'اعمال روی عکس' }), el('input', { type: 'text', id: 'design-tags', placeholder: 'برچسب‌ها با ویرگول' })),
        el('div', null, el('label', { class: 'fld', text: 'ترتیب' }), el('input', { type: 'number', id: 'design-sort', value: 0 })),
        el('div', null, el('label', { class: 'fld', text: 'نوع رنگ' }),
          el('label', { class: 'chk' }, el('input', { type: 'radio', name: 'dcolor', id: 'design-color-bw' }), 'سیاه و سفید'),
          el('label', { class: 'chk' }, el('input', { type: 'radio', name: 'dcolor', id: 'design-color-color' }), 'رنگی'))),
      el('div', { class: 'form-grid' },
        el('div', null, el('label', { class: 'fld', text: 'دسته‌بندی' }), catOptions(0)),
        el('div', null, el('label', { class: 'chk' }, el('input', { type: 'checkbox', id: 'design-active' }), 'فعال')),
        el('div', null, el('label', { class: 'chk' }, el('input', { type: 'checkbox', id: 'design-featured' }), 'ویژه'))),
      el('div', { style: 'display:flex;gap:8px;margin-top:14px' },
        el('button', { type: 'submit', class: 'btn btn-primary', text: 'ذخیره' }),
        el('button', { type: 'button', class: 'btn', id: 'dform-cancel', text: 'انصراف' }))));

  const tableCard = el('div', { class: 'panel-card' },
    el('h2', { text: 'طرح‌های تتو' }),
    el('div', { id: 'd-list' }));

  root.replaceChildren(tools, dform, tableCard);

  const listEl = document.getElementById('d-list');

  async function render() {
    listEl.replaceChildren(el('div', { class: 'empty', text: 'در حال بارگذاری…' }));
    let rows;
    try {
      rows = await fetchDesigns();
    } catch (e) {
      listEl.replaceChildren(el('div', { class: 'empty', text: 'طرح‌ها در دسترس نیستند: ' + e.message }));
      return;
    }
    if (!rows.length) {
      listEl.replaceChildren(el('div', { class: 'empty', text: 'طرحی یافت نشد.' }));
      return;
    }
    const table = el('table', { class: 'table' },
      el('thead', null, el('tr', null,
        el('th'), el('th', { text: 'کد' }), el('th', { text: 'عنوان' }), el('th', { text: 'دسته' }),
        el('th', { text: 'نوع' }), el('th', { text: 'وضعیت' }), el('th', { text: 'عملیات' }))));
    const tb = el('tbody');
    for (const r of rows) {
      const badge = r.is_active
        ? el('span', { class: 'badge badge-active', text: 'فعال' })
        : el('span', { class: 'badge badge-blocked', text: 'غیرفعال' });
      const fav = r.is_featured ? ' ★' : '';
      tb.appendChild(el('tr', null,
        el('td', null, el('img', { class: 'img-thumb', src: r.src, alt: '' })),
        el('td', { text: r.code || '—' }),
        el('td', { text: (r.title || '') + fav }),
        el('td', { text: r.category || catName(r.category_id), class: 'muted' }),
        el('td', { text: r.color_type === 'color' ? 'رنگی' : 'سیاه‌وسفید' }),
        el('td', null, badge),
        el('td', { style: 'white-space:nowrap' },
          el('button', { class: 'btn', text: 'ویرایش' }).also((b) => b.addEventListener('click', () => openForm(root, r))),
          ' ',
          el('button', { class: 'btn btn-danger', text: 'حذف' }).also((b) => b.addEventListener('click', () => del(r))))));
    }
    table.appendChild(tb);
    listEl.replaceChildren(table);
  }

  async function del(row) {
    if (!window.confirm('طرح «' + (row.title || row.code || row.id) + '» حذف شود؟')) return;
    try {
      await api('designs.php?action=delete', { json: { id: row.id } });
      toast('طرح حذف شد.');
      render();
    } catch (e) {
      toast(e.message, true);
    }
  }

  document.getElementById('d-add').addEventListener('click', () => openForm(root, null));
  document.getElementById('dform-cancel').addEventListener('click', () => { document.getElementById('dform').hidden = true; });
  document.getElementById('d-search').addEventListener('click', () => {
    filters.q = document.getElementById('d-q').value.trim();
    filters.category_id = Number(document.getElementById('d-cat').value) || 0;
    filters.color_type = document.getElementById('d-color').value;
    render();
  });
  document.getElementById('d-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') document.getElementById('d-search').click(); });

  document.getElementById('dform-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const id = form.dataset.id;
    const fd = new FormData();
    const image = document.getElementById('design-image').files[0];
    if (image) fd.append('image', image);
    fd.set('title', document.getElementById('design-title').value.trim());
    fd.set('code', document.getElementById('design-code').value.trim());
    fd.set('category_id', document.getElementById('design-category').value || '0');
    fd.set('tags', document.getElementById('design-tags').value.trim());
    fd.set('sort_order', document.getElementById('design-sort').value || '0');
    fd.set('color_type', document.getElementById('design-color-color').checked ? 'color' : 'bw');
    fd.set('is_active', document.getElementById('design-active').checked ? '1' : '0');
    fd.set('is_featured', document.getElementById('design-featured').checked ? '1' : '0');
    if (id) fd.append('id', id);
    const action = id ? 'update' : 'create';
    try {
      // آپلود تصویر ممکن است سنگین باشد؛ سقف انتظار ۲ دقیقه
      await api('designs.php?action=' + action, { body: fd, timeoutMs: 120000 });
      toast(id ? 'طرح به‌روزرسانی شد.' : 'طرح جدید افزوده شد.');
      dform.hidden = true;
      await loadCategories();
      await render();
    } catch (err) {
      toast(err.message, true);
    }
  });

  await render();
}
