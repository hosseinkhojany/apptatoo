// پنل کاربری — طرح‌های ذخیره‌شده (صحنه‌ی ادیتور)
import { api } from '../../src/api-client.js?v=2';
import { el, toast, fmtDate } from '../../src/web-utils.js?v=2';

export async function init(root) {
  const card = el('div', { class: 'panel-card' }, el('h2', { text: 'طرح‌های ذخیره‌شده‌ی من' }), el('div', { id: 'sd-list' }));
  root.replaceChildren(card);
  const listEl = document.getElementById('sd-list');

  async function render() {
    listEl.replaceChildren(el('div', { class: 'empty', text: 'در حال بارگذاری…' }));
    let rows;
    try { rows = (await api('saved-designs.php?action=list')) || []; } catch (e) {
      listEl.replaceChildren(el('div', { class: 'empty', text: 'خطا: ' + e.message }));
      return;
    }
    if (!rows.length) {
      listEl.replaceChildren(el('div', { class: 'empty', text: 'هنوز طرحی ذخیره نکرده‌اید. از ادیتور سه‌بعدی طرح را ذخیره کنید.' }));
      return;
    }
    const grid = el('div', { class: 'grid-cards' });
    for (const r of rows) {
      const box = el('div', { class: 'g' });
      if (r.thumb) box.appendChild(el('img', { src: r.thumb, alt: '' }));
      const cap = el('div', { class: 'cap' },
        el('span', {}, el('div', { text: r.title }), el('div', { class: 'muted', style: 'font-size:11px', text: fmtDate(r.created_at) })));
      const actions = el('div', { style: 'display:flex;gap:6px' },
        el('a', { class: 'btn', href: '../index.html#saved=' + r.id, text: 'باز کردن در ادیتور' }),
        el('button', { class: 'btn btn-danger', text: 'حذف' }));
      actions.children[1].addEventListener('click', async () => {
        if (!window.confirm('طرح «' + r.title + '» حذف شود؟')) return;
        try { await api('saved-designs.php?action=delete', { json: { id: r.id } }); toast('حذف شد.'); render(); } catch (e) { toast(e.message, true); }
      });
      cap.appendChild(actions);
      box.appendChild(cap);
      grid.appendChild(box);
    }
    listEl.replaceChildren(grid);
  }

  await render();
}
