#!/bin/bash
# 2026-12-01 晚 · 网页端第 4 批修复上线脚本（自抓回归本地 + 排版/分类/榜单归位）
# 用法：curl -fsSL <本脚本 URL> | bash
# 闸：sha256 → 正向特征 → 负向特征 → py_compile，任一不过线上不动；末尾重启并自测。
set -u
SRC_SHA="6c0341b"
ROOT="/www/wwwroot/kbh/kbh-web"
WANT_SERVER="0cb46877a405525b6757d0a50d59c16ec884a1575940a7d873b4ad2233c4f666"
WANT_ADAPTER="56459cd7e299ca3d93cd1dd08845076216f2f912f11a00c34409a79f39be2618"
WANT_INDEX="f317ecad5d4c155e2fb9396d384a4adef4c4ec9a9ee657cb627b79f624af66f5"
TMP_S="/tmp/wf_fixd_server_$$.py"
TMP_A="/tmp/wf_fixd_adapter_$$.js"
TMP_I="/tmp/wf_fixd_index_$$.html"

cd "$ROOT" || { echo "FAIL: $ROOT 不存在"; exit 1; }
[ -f server.py ] || { echo "FAIL: 当前目录没有 server.py"; exit 1; }
[ -f web/adapter.js ] || { echo "FAIL: 没有 web/adapter.js"; exit 1; }
[ -f index.html ] || { echo "FAIL: 没有 index.html"; exit 1; }

BAK="bak_fixd_$(date | tr ' :' '__')"
cp -a server.py "$BAK.server.py"
cp -a web/adapter.js "$BAK.adapter.js"
cp -a index.html "$BAK.index.html"
echo "backup: $BAK.*"

# 🔴 jsDelivr 大文件会卡满超时，多镜像依次回退 + 单源 60s
DL_OK=0
for B in \
  "https://gh-proxy.com/https://raw.githubusercontent.com/kongfanrong-628/buhuo-wanwu-releases/$SRC_SHA/kbh/patch" \
  "https://cdn.jsdelivr.net/gh/kongfanrong-628/buhuo-wanwu-releases@$SRC_SHA/kbh/patch" \
  "https://gcore.jsdelivr.net/gh/kongfanrong-628/buhuo-wanwu-releases@$SRC_SHA/kbh/patch" \
  "https://testingcf.jsdelivr.net/gh/kongfanrong-628/buhuo-wanwu-releases@$SRC_SHA/kbh/patch" \
  "https://raw.githubusercontent.com/kongfanrong-628/buhuo-wanwu-releases/$SRC_SHA/kbh/patch" ; do
  echo "  try $B"
  if curl -fsSL --max-time 60 --connect-timeout 8 -o "$TMP_S" "$B/server.py" 2>/dev/null \
     && curl -fsSL --max-time 60 --connect-timeout 8 -o "$TMP_A" "$B/adapter.js" 2>/dev/null \
     && curl -fsSL --max-time 60 --connect-timeout 8 -o "$TMP_I" "$B/index.html" 2>/dev/null ; then
    if [ "$(sha256sum "$TMP_S" | awk '{print $1}')" = "$WANT_SERVER" ] \
       && [ "$(sha256sum "$TMP_A" | awk '{print $1}')" = "$WANT_ADAPTER" ] \
       && [ "$(sha256sum "$TMP_I" | awk '{print $1}')" = "$WANT_INDEX" ] ; then
      DL_OK=1; echo "  got from: $B"; break
    else
      echo "  sha mismatch, try next"
    fi
  fi
done
[ "$DL_OK" = "1" ] || { echo "FAIL: 所有镜像都没拿到正确文件，线上未动"; exit 1; }

for K in 'CONTRIB_ENABLED = False' '2026-12-01-local-fetch'; do
  N=$(grep -c -F "$K" "$TMP_S" || true)
  if [ "$N" -lt 1 ]; then echo "FAIL: server.py 缺特征 [$K]，线上未动"; exit 1; fi
done
for K in 'function wfGuessTrack' '结果只保存在这台设备的浏览器'; do
  N=$(grep -c -F "$K" "$TMP_A" || true)
  if [ "$N" -lt 1 ]; then echo "FAIL: adapter.js 缺特征 [$K]，线上未动"; exit 1; fi
done
for K in 'id="sticker-plaza"' '抓取榜单（5 积分）' '全部长文' 'platEnsureDelegate();' 'color:var(--text)' "'rf-desk','insp-cards','plat-rank-board'" ; do
  N=$(grep -c -F "$K" "$TMP_I" || true)
  if [ "$N" -lt 1 ]; then echo "FAIL: index.html 缺特征 [$K]，线上未动"; exit 1; fi
done
for K in '结果写入云端共享库存' 'pv-c-sticker' '点上方榜单标签加载' '公众号账号榜' 'wfContribute(r.items)' '#c8ff3d'; do
  N=$(grep -c -F "$K" "$TMP_I" "$TMP_A" 2>/dev/null | awk -F: '{s+=$NF} END{print s+0}' || true)
  if [ "$N" != "0" ]; then echo "FAIL: 旧特征仍存在 [$K] x$N，线上未动"; exit 1; fi
done

# 🔴 重启前先编译，语法错绝不覆盖
python3 -m py_compile "$TMP_S" 2>/dev/null || {
  echo "FAIL: server.py 语法检查未过，线上未动"; exit 1; }

cp -f "$TMP_S" server.py
cp -f "$TMP_A" web/adapter.js
cp -f "$TMP_I" index.html
rm -f "$TMP_S" "$TMP_A" "$TMP_I"
echo "DEPLOYED server.py $(wc -c < server.py) / web/adapter.js $(wc -c < web/adapter.js) / index.html $(wc -c < index.html)"

echo "=== 重启会员站 ==="
systemctl restart kbh
sleep 5
systemctl is-active kbh || { echo "FAIL: kbh 没起来，请用备份 $BAK.* 回滚"; exit 1; }

echo "=== 线上自测 ==="
curl -s --max-time 10 http://127.0.0.1:8899/api/health | head -c 400; echo
curl -s --max-time 10 -X POST http://127.0.0.1:8899/api/hotspot/sync/contribute \
  -H 'Content-Type: application/json' -d '{"items":[]}' | head -c 300; echo
echo "sha: $(sha256sum server.py | awk '{print $1}') $(sha256sum web/adapter.js | awk '{print $1}') $(sha256sum index.html | awk '{print $1}')"
echo "FIXD_DONE"
