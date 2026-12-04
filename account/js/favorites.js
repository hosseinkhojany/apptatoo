// پنل کاربری — علاقه‌مندی‌ها
import { api } from '../../src/api-client.js?v=2';
import { el, toast } from '../../src/web-utils.js?v=1';

export async function init(root) {
  const card = el('div', { class: 'panel-card' }, el('h2', { text: 'علاقه‌مندی‌های من' }), el('div', { id: 'fav-list' }));
  root.replaceChildren(card);
  const listEl = document.getElementById('fav-list');

  async function render() {
    listEl.replaceChildren(el('div', { class: 'empty', text: 'در حال بارگذاری…' }));
    let rows;
    try { rows = (await api('favorites.php?action=list')) || []; } catch (e) {
      listEl.replaceChildren(el('div', { class: 'empty', text: 'خطا: ' + e.message }));
      return;
    }
    if (!rows.length) {
      listEl.replaceChildren(el('div', { class: 'empty', text: 'علاقه‌مندی‌ای ثبت نکرده‌اید. در گالری روی علامت قلب طرح بزنید.' }));
      return;
    }
    const grid = el('div', { class: 'grid-cards' });
    for (const r of rows) {
      const box = el('div', { class: 'g' },
        el('img', { src: r.src, alt: '' }),
        el('div', { class: 'cap' },
          el('span', { text: r.title }),
          el('button', { class: 'btn btn-danger', text: 'حذف' })));
      box.querySelector('button').addEventListener('click', async () => {
        try {
          await api('favorites.php?action=toggle', { json: { design_id: r.design_id } });
          toast('از علاقه‌مندی‌ها حذف شد.');
          render();
        } catch (e) { toast(e.message, true); }
      });
      grid.appendChild(box);
    }
    listEl.replaceChildren(grid);
  }

  await render();
}
