// پنل ادمین — تنظیمات سایت (شامل قفل طرح‌های رنگی)
import { api } from '../../src/api-client.js?v=2';
import { el, toast } from '../../src/web-utils.js?v=2';

const FIELDS = [
  { k: 'site_name', label: 'نام سایت', type: 'text' },
  { k: 'site_tagline', label: 'شعار کوتاه', type: 'text' },
  { k: 'site_phone', label: 'تلفن', type: 'text' },
  { k: 'site_email', label: 'ایمیل', type: 'text' },
  { k: 'site_address', label: 'آدرس', type: 'text' },
  { k: 'site_hours', label: 'ساعات کاری', type: 'text' },
  { k: 'currency', label: 'واحد پول', type: 'text' },
  { k: 'price_note', label: 'توضیح تعرفه', type: 'text' },
  { k: 'announcement', label: 'اعلان/اخبار', type: 'text' },
];

export async function init(root) {
  let data;
  try {
    data = (await api('settings.php?action=all')) || {};
  } catch (e) {
    root.replaceChildren(el('div', { class: 'empty', text: 'تنظیمات در دسترس نیست: ' + e.message }));
    return;
  }

  const card = el('div', { class: 'panel-card' }, el('h2', { text: 'تنظیمات عمومی' }), el('form', { id: 'sform' }, ...FIELDS.map((f) =>
    el('div', null,
      el('label', { class: 'fld', text: f.label }),
      el('input', { type: f.type, id: 'cfg-' + f.k, value: data[f.k] != null ? String(data[f.k]) : '' })))));

  const lockCard = el('div', { class: 'panel-card' },
    el('h2', { text: 'پنل طرح‌های رنگی' }),
    el('p', { class: 'muted', style: 'font-size:13px;line-height:1.9' }, 'اگر «قفل» فعال باشد، در گالری تب طرح‌های رنگی بسته است و کاربران فقط طرح‌های سیاه‌وسفید را می‌بینند.'),
    el('label', { class: 'chk' },
      el('input', { type: 'checkbox', id: 'cfg-color_locked' }),
      'قفل بودن تبل طرح‌های رنگی'));

  const saveBtn = el('button', { type: 'submit', class: 'btn btn-primary', text: 'ذخیرهٔ تنظیمات' });

  root.replaceChildren(card, lockCard);
  card.appendChild(el('button', { class: 'btn btn-primary', id: 's-save', text: 'ذخیرهٔ تنظیمات' }));

  const locked = String(data.color_locked);
  document.getElementById('cfg-color_locked').checked = !(locked === '0' || locked === 'false');

  document.getElementById('s-save').addEventListener('click', async () => {
    const payload = { color_locked: document.getElementById('cfg-color_locked').checked ? '1' : '0' };
    for (const f of FIELDS) payload[f.k] = document.getElementById('cfg-' + f.k).value;
    try {
      await api('settings.php?action=set', { json: payload });
      toast('تنظیمات ذخیره شد.');
    } catch (e) {
      toast(e.message, true);
    }
  });
}
