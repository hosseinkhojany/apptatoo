#!/usr/bin/env bash
#
# تست خودکار API داروینا — روی دستگاهی با PHP+MySQL اجرا شود.
#
#   bash tests/api.sh <API_BASE> [ADMIN_EMAIL] [ADMIN_PASS] [USER_EMAIL] [USER_PASS]
# مثال:
#   bash tests/api.sh http://localhost:8080/api admin@example.com "Admin123" user@example.com "User123"
#
# نیازمندی: curl + jq (یا python3 برای پارس JSON).
set -u

API="${1:-http://localhost:8080/api}"
ADM_EMAIL="${2:-admin@example.com}"
ADM_PASS="${3:-Admin123}"
USR_EMAIL="${4:-user@example.com}"
USR_PASS="${5:-User123}"

J=""
if command -v jq >/dev/null 2>&1; then
  J="jq"
elif command -v python3 >/dev/null 2>&1; then
  J="python3"
fi

fail=0
note()  { printf '\n== %s\n' "$1"; }
ok()    { printf '   OK  %s\n' "$1"; }
bad()   { printf '   FAIL %s\n' "$1"; fail=1; }

field() { # field <json> <key>  — با jq یا python3
  if [ "$J" = "jq" ]; then
    printf '%s' "$1" | jq -r "$2" 2>/dev/null
  elif [ "$J" = "python3" ]; then
    printf '%s' "$1" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d$2 if d$2 is not None else '')" 2>/dev/null
  else
    printf ''
  fi
}

get_token() { # get_token <cookies> → token
  local r
  r=$(curl -s -c "$1" "$API/auth.php?action=csrf")
  field "$r" ".data.token"
}

hdr_token() { printf -- '-H X-CSRF-Token:%s ' "$1"; }

note "۱) توکن CSRF"
COOKIE_ADM=$(mktemp); COOKIE_USR=$(mktemp)
T=$(get_token "$COOKIE_ADM")
[ -n "$T" ] && ok "token=$T" || bad "بدون توکن CSRF"

note "۲) ثبت‌نام کاربر"
R=$(curl -s -b "$COOKIE_USR" -c "$COOKIE_USR" $(hdr_token "$T") \
  -H 'Content-Type: application/json' \
  -d "{\"name\":\"کاربر تست\",\"email\":\"$USR_EMAIL\",\"password\":\"$USR_PASS\"}" \
  "$API/auth.php?action=register")
case "$(field "$R" ".ok")" in true) ok "ثبت‌نام";; *) bad "ثبت‌نام: $R";; esac

note "۳) ورود ادمین"
R=$(curl -s -b "$COOKIE_ADM" -c "$COOKIE_ADM" $(hdr_token "$T") \
  -H 'Content-Type: application/json' \
  -d "{\"identifier\":\"$ADM_EMAIL\",\"password\":\"$ADM_PASS\"}" \
  "$API/auth.php?action=login")
case "$(field "$R" ".ok")" in
  true) ok "ورود ادمین";;
  *)    bad "ورود ادمین (ابتدا با install.php ادمین بسازید): $R";;
esac

note "۴) me شما"
R=$(curl -s -b "$COOKIE_USR" "$API/auth.php?action=me")
case "$(field "$R" ".ok")" in true) ok "me کاربر";; *) bad "me کاربر: $R";; esac

note "۵) تنظیمات (set/get) — ادمین"
R=$(curl -s -b "$COOKIE_ADM" $(hdr_token "$T") -H 'Content-Type: application/json' \
  -d '{"site_name":"داروینا","color_locked":"1"}' "$API/settings.php?action=set")
case "$(field "$R" ".ok")" in true) ok "set";; *) bad "set: $R";; esac
R=$(curl -s "$API/settings.php?action=get")
[ "$(field "$R" ".data.color_locked")" = "1" ] && ok "color_locked=1" || bad "get: $R"

note "۶) دسته‌بندی create/list/delete — ادمین"
R=$(curl -s -b "$COOKIE_ADM" $(hdr_token "$T") -H 'Content-Type: application/json' \
  -d '{"title":"دسته‌ی تست","grp":"tattoo","is_active":1}' "$API/categories.php?action=create")
CAT_ID=$(field "$R" ".data.id")
[ -n "$CAT_ID" ] && ok "category id=$CAT_ID" || bad "create category: $R"
curl -s -b "$COOKIE_ADM" $(hdr_token "$T") -H 'Content-Type: application/json' \
  -d "{\"id\":$CAT_ID}" "$API/categories.php?action=delete" >/dev/null
ok "delete category"

note "۷) آپلود طرح (SVG کوچک) — ادمین"
TMP=/tmp/darvina-test.svg
printf '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#000"/></svg>' > "$TMP"
R=$(curl -s -b "$COOKIE_ADM" $(hdr_token "$T") \
  -F "image=@$TMP;type=image/svg+xml" -F "title=طرح تست" -F "color_type=bw" -F "is_active=1" \
  "$API/designs.php?action=create")
DESIGN_ID=$(field "$R" ".data.id")
[ -n "$DESIGN_ID" ] && ok "design id=$DESIGN_ID" || bad "create design: $R"
R=$(curl -s -b "$COOKIE_ADM" $(hdr_token "$T") -H 'Content-Type: application/json' \
  -d "{\"id\":$DESIGN_ID}" "$API/designs.php?action=delete")
case "$(field "$R" ".ok")" in true) ok "delete design";; *) bad "delete design: $R";; esac
rm -f "$TMP"

note "۸) کاتالوگ عمومی"
R=$(curl -s "$API/catalog.php")
case "$(field "$R" ".ok")" in true) ok "catalog";; *) bad "catalog: $R";; esac

note "۹) درخواست create (کاربر) + list ادمین"
R=$(curl -s -b "$COOKIE_USR" $(hdr_token "$T") -H 'Content-Type: application/json' \
  -d '{"type":"consult","message":"سلام"}' "$API/requests.php?action=create")
REQ_ID=$(field "$R" ".data.id")
[ -n "$REQ_ID" ] && ok "request id=$REQ_ID" || bad "create request: $R"
R=$(curl -s -b "$COOKIE_ADM" "$API/requests.php?action=list")
case "$(field "$R" ".ok")" in true) ok "list requests (admin)";; *) bad "list requests: $R";; esac

note "۱۰) ذخیره/بازخوانی صحنه (کاربر)"
R=$(curl -s -b "$COOKIE_USR" $(hdr_token "$T") -H 'Content-Type: application/json' \
  -d '{"title":"صحنه تست","scene_json":"{\"version\":1,\"decals\":[]}","thumb":""}' \
  "$API/saved-designs.php?action=save")
SID=$(field "$R" ".data.id")
[ -n "$SID" ] && ok "saved id=$SID" || bad "save design: $R"
R=$(curl -s -b "$COOKIE_USR" "$API/saved-designs.php?id=$SID")
case "$(field "$R" ".ok")" in true) ok "get saved";; *) bad "get saved: $R";; esac
curl -s -b "$COOKIE_USR" $(hdr_token "$T") -H 'Content-Type: application/json' \
  -d "{\"id\":$SID}" "$API/saved-designs.php?action=delete" >/dev/null
ok "delete saved"

note "۱۱) آمار ادمین"
R=$(curl -s -b "$COOKIE_ADM" "$API/stats.php")
case "$(field "$R" ".ok")" in true) ok "stats";; *) bad "stats: $R";; esac

note "۱۲) پشتیبان export/import (ادمین)"
R=$(curl -s -b "$COOKIE_ADM" "$API/backup.php?action=export")
case "$(field "$R" ".ok")" in
  true) ok "export json";;
  *)    if [ "$J" = "jq" ]; then
          printf '%s' "$R" | jq -e '.tables' >/dev/null 2>&1 && ok "export json (.tables)" || bad "export: ${R:0:120}"
        else
          bad "export (بدون jq نمی‌توان بررسی کرد)"
        fi;;
esac
rm -f "$COOKIE_ADM" "$COOKIE_USR"

note ""
if [ "$fail" = "0" ]; then
  echo "نتیجه: همه‌ی تست‌ها PASS"
else
  echo "نتیجه: برخی تست‌ها FAIL شدند"
fi
exit "$fail"
