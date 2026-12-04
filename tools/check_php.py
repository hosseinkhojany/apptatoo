#!/usr/bin/env python3
"""
چک‌کنندهٔ ساختاری ساده برای فایل‌های PHP (زمانی که php CLI در دسترس نیست).
- شروع فایل با <?php
- توازن {} () [] فقط داخل بخش‌های PHP (قسمت HTML خارج از تگ‌ها نادیده گرفته می‌شود)
- هشدار رشتهٔ باز در خطوط PHP
این یک لینت واقعی نیست؛ خطاهای معنایی را نمی‌گیرد. روی دستگاه مقصد `php -l` بزنید.
"""
import sys
from pathlib import Path

def php_segments(text: str):
    """بخش‌های کد PHP را برمی‌گرداند (میان <?php … ?> و <?= … ?>)."""
    i = 0
    n = len(text)
    segs = []
    while i < n:
        open_tag = text.find('<?', i)
        if open_tag == -1:
            break
        # فقط <?php یا <?= را کد می‌گیریم؛ غیر از این برچسب XML است
        after = text[open_tag+2:open_tag+6].lstrip()
        if not (text[open_tag:open_tag+5].lower() == '<?php' or after.startswith('=')):
            i = open_tag + 2
            continue
        close = text.find('?>', open_tag + 2)
        if close == -1:
            segs.append(text[open_tag:])
            break
        segs.append(text[open_tag:close])
        i = close + 2
    return segs

def strip_php(code: str) -> str:
    """ناحیه‌های متنی (رشته و کامنت) را حذف می‌کند تا براکت‌های داخل آن‌ها شمرده نشوند."""
    out = []
    i = 0
    n = len(code)
    while i < n:
        c = code[i]
        two = code[i:i+2]
        if two == '//' or c == '#':
            j = code.find('\n', i)
            i = n if j == -1 else j
            continue
        if two == '/*':
            j = code.find('*/', i + 2)
            i = n if j == -1 else j + 2
            continue
        if c in ('\'', '"'):
            quote = c
            j = i + 1
            while j < n:
                if code[j] == '\\':
                    j += 2
                    continue
                if code[j] == quote:
                    break
                j += 1
            i = j + 1 if j < n else n
            continue
        out.append(c)
        i += 1
    return ''.join(out)

def check_file(path: Path) -> list:
    problems = []
    text = path.read_text(encoding='utf-8', errors='replace')
    if not text.lstrip().startswith('<?php'):
        problems.append('با <?php شروع نمی‌شود')

    segs = php_segments(text)
    code = strip_php('\n'.join(segs))

    stack = []
    pairs = {')': '(', ']': '[', '}': '{'}
    for idx, ch in enumerate(code):
        if ch in '([{':
            stack.append((ch, idx))
        elif ch in ')]}':
            if not stack or stack[-1][0] != pairs[ch]:
                problems.append(f'براکت ناهماهنگ {ch} در بخش PHP کاراکتر {idx}')
                continue
            stack.pop()
    for ch, idx in stack:
        problems.append(f'براکت باز بی‌جفت {ch} در بخش PHP کاراکتر {idx}')

    # رشتهٔ باز
    for seg in segs:
        for ln, line in enumerate(seg.splitlines(), 1):
            s = strip_php(line)
            if s.count("'") % 2 == 1 or s.count('"') % 2 == 1:
                problems.append(f'احتمال رشته باز در خط {ln}')
    return problems

def main() -> int:
    root = Path(sys.argv[1] if len(sys.argv) > 1 else '.')
    files = sorted(root.rglob('*.php'))
    if not files:
        print('فایل PHP پیدا نشد')
        return 0
    bad = 0
    for f in files:
        probs = check_file(f)
        if probs:
            bad += 1
            print(f'[X] {f.relative_to(root)}')
            for p in probs:
                print(f'    - {p}')
        else:
            print(f'[OK] {f.relative_to(root)}')
    print(f'\n{len(files)} فایل بررسی شد؛ {bad} فایل با مشکل.')
    return 1 if bad else 0

if __name__ == '__main__':
    sys.exit(main())
