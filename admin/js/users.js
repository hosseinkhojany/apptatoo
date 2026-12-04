// پنل ادمین — مدیریت کاربران/مشتریان
import { api } from '../../src/api-client.js?v=1';
import { el, toast, fmtDate } from '../../src/web-utils.js?v=1';

export async function init(root) {
  let me;
  try { me = await api('auth.php?action=me'); } catch (e) { me = null; }

  const tools = el('div', { class: 'toolbar-row' },
    el('input', { type: 'search', id: 'u-q', placeholder: 'نام / ایمیل / تلفن…', style: 'max-width:240px' }),
    el('button', { class: 'btn', id: 'u-search', text: 'جست‌وجو' }));

  const listCard = el('div', { class: 'panel-card' }, el('h2', { text: 'کاربران' }), el('div', { id: 'u-list' }));
  root.replaceChildren(tools, listCard);
  const listEl = document.getElementById('u-list');

  async function render() {
    listEl.replaceChildren(el('div', { class: 'empty', text: 'در حال بارگذاری…' }));
    let rows;
    try {
      const q = document.getElementById('u-q').value.trim();
      rows = (await api('auth.php?action=users' + (q ? '&q=' + encodeURIComponent(q) : ''))) || [];
    } catch (e) {
      listEl.replaceChildren(el('div', { class: 'empty', text: 'خطا: ' + e.message }));
      return;
    }
    if (!rows.length) {
      listEl.replaceChildren(el('div', { class: 'empty', text: 'کاربری یافت نشد.' }));
      return;
    }
    const table = el('table', { class: 'table' },
      el('thead', null, el('tr', null,
        el('th', { text: 'نام' }), el('th', { text: 'ایمیل' }), el('th', { text: 'تلفن' }),
        el('th', { text: 'نقش' }), el('th', { text: 'وضعیت' }), el('th', { text: 'آخرین ورود' }), el('th', { text: 'عملیات' }))));
    const tb = el('tbody');
    for (const r of rows) {
      const isMe = me && Number(r.id) === Number(me.id);
      const roleSelect = el('select', {},
        el('option', { value: 'admin', selected: r.role === 'admin', text: 'مدیر' }),
        el('option', { value: 'user', selected: r.role === 'user', text: 'کاربر' }));
      const statusSelect = el('select', {},
        el('option', { value: 'active', selected: r.status === 'active', text: 'فعال' }),
        el('option', { value: 'blocked', selected: r.status === 'blocked', text: 'مسدود' }));
      const save = el('button', { class: 'btn', text: 'اعمال' });
      save.addEventListener('click', async () => {
        try {
          await api('auth.php?action=update-user', { json: { id: Number(r.id), role: roleSelect.value, status: statusSelect.value } });
          toast('کاربر به‌روزرسانی شد.');
          render();
        } catch (e) {
          toast(e.message, true);
        }
      });
      if (isMe) { save.disabled = true; save.title = 'تغییر حساب خودتان مجاز نیست'; }
      tb.appendChild(el('tr', null,
        el('td', { text: r.name + (isMe ? ' (شما)' : '') }),
        el('td', { text: r.email || '—', class: 'muted' }),
        el('td', { text: r.phone || '—', class: 'muted' }),
        el('td', null, el('span', { class: 'badge badge-' + r.role, text: r.role === 'admin' ? 'مدیر' : 'کاربر' })),
        el('td', null, el('span', { class: 'badge badge-' + r.status, text: r.status === 'active' ? 'فعال' : 'مسدود' })),
        el('td', { text: fmtDate(r.last_login), class: 'muted' }),
        el('td', { style: 'white-space:nowrap' }, 'نقش', roleSelect, 'وضعیت', statusSelect, save)));
    }
    table.appendChild(tb);
    listEl.replaceChildren(table);
  }

  document.getElementById('u-search').addEventListener('click', render);
  document.getElementById('u-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') render(); });
  await render();
}
