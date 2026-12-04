// پنل کاربری — پروفایل و تغییر رمز
import { api } from '../../src/api-client.js?v=2';
import { el, toast } from '../../src/web-utils.js?v=2';

export async function init(root) {
  let me;
  try { me = await api('auth.php?action=me'); } catch (e) { me = null; }

  const info = el('div', { class: 'panel-card' },
    el('h2', { text: 'اطلاعات حساب' }),
    el('table', { class: 'table' },
      el('tbody', null,
        el('tr', null, el('td', { text: 'نام' }), el('td', { text: me ? me.name : '—' })),
        el('tr', null, el('td', { text: 'ایمیل' }), el('td', { text: (me && me.email) || '—' })),
        el('tr', null, el('td', { text: 'تلفن' }), el('td', { text: (me && me.phone) || '—' })),
        el('tr', null, el('td', { text: 'نقش' }), el('td', { text: me && me.role === 'admin' ? 'مدیر' : 'کاربر' })))));

  const passCard = el('div', { class: 'panel-card' },
    el('h2', { text: 'تغییر رمز عبور' }),
    el('form', { id: 'pw-form' },
      el('label', { class: 'fld', text: 'رمز فعلی' }), el('input', { type: 'password', id: 'pw-old', required: true }),
      el('label', { class: 'fld', text: 'رمز جدید (حداقل ۶ نویسه)' }), el('input', { type: 'password', id: 'pw-new', required: true, minLength: 6 }),
      el('button', { type: 'submit', class: 'btn btn-primary', text: 'تغییر رمز' })));

  root.replaceChildren(info, passCard);

  document.getElementById('pw-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('auth.php?action=change-password', {
        json: { old_password: document.getElementById('pw-old').value, new_password: document.getElementById('pw-new').value },
      });
      toast('رمز عبور تغییر کرد.');
      e.target.reset();
    } catch (err) {
      toast(err.message, true);
    }
  });
}
