// پنل ادمین — پشتیبان‌گیری (خروجی/بازیابی)
import { api, apiUrl } from '../../src/api-client.js?v=2';
import { el, toast, readTextFile } from '../../src/web-utils.js?v=1';

export async function init(root) {
  const exportCard = el('div', { class: 'panel-card' },
    el('h2', { text: 'دانلود پشتیبان' }),
    el('p', { class: 'muted', style: 'font-size:13px;line-height:1.9' }, 'یک فایل JSON از همه‌ی جدول‌ها (کاربران، طرح‌ها، درخواست‌ها، تنظیمات، محتوا و…) دانلود می‌کنید.'),
    el('a', { class: 'btn btn-primary', href: apiUrl('backup.php?action=export'), target: '_blank', rel: 'noopener', text: 'دانلود پشتیبان (JSON)' }));

  const importCard = el('div', { class: 'panel-card' },
    el('h2', { text: 'بازیابی از پشتیبان' }),
    el('p', { class: 'muted', style: 'font-size:13px;line-height:1.9;color:#ffd9d9' }, 'هشدار: بازیابی، ردیف‌های موجود را با داده‌ی فایل جای‌گذاری/به‌روزرسانی می‌کند.'),
    el('div', { class: 'toolbar-row' },
      el('input', { type: 'file', id: 'bp-file', accept: 'application/json,.json' }),
      el('button', { class: 'btn btn-danger', id: 'bp-import', text: 'بازیابی' })));

  root.replaceChildren(exportCard, importCard);

  document.getElementById('bp-import').addEventListener('click', async () => {
    const file = document.getElementById('bp-file').files[0];
    if (!file) { toast('اول فایل پشتیبان را انتخاب کنید.', true); return; }
    if (!window.confirm('بازیابی انجام شود؟ ردیف‌های جدول‌های موجود به‌روزرسانی می‌شوند.')) return;
    await doImport(file);
  });

  async function doImport(file) {
    let text;
    try { text = await readTextFile(file); } catch (e) { toast('خواندن فایل ناموفق بود.', true); return; }
    try {
      const r = await api('backup.php?action=import', { json: { data: text }, timeoutMs: 120000 });
      toast(r && r.message ? r.message : 'بازیابی انجام شد.');
    } catch (e) {
      toast(e.message, true);
    }
  }
}
