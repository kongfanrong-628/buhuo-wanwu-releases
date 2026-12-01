#!/bin/bash
# 2026-12-01 晚 · 网页端第 5 批：两渠道恒并（公域 + 本机自抓），登录不再清空历史库存
# 用法：curl -fsSL <本脚本 URL> | bash
# 闸：sha256 → 正特征 → 负特征，任一不过线上不动；只换两个静态文件。
set -u
SRC_SHA="e8fffb2"
ROOT="/www/wwwroot/kbh/kbh-web"
WANT_ADAPTER="fe216c6a3b667eacd710ccc0c792ff55205a5bc9595da53ac9944a5b220b350a"
WANT_INDEX="0a53e2bf73d3164c2889525a6b0e88b0bd76c91a0ffdd53ec3b07dbcd9d60833"
TMP_A="/tmp/wf_fixe_adapter_$$.js"
TMP_I="/tmp/wf_fixe_index_$$.html"

cd "$ROOT" || { echo "FAIL: $ROOT 不存在"; exit 1; }
[ -f web/adapter.js ] || { echo "FAIL: 没有 web/adapter.js"; exit 1; }
[ -f index.html ] || { echo "FAIL: 没有 index.html"; exit 1; }

BAK="bak_fixe_$(date | tr ' :' '__')"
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
  if curl -fsSL --max-time 60 --connect-timeout 8 -o "$TMP_A" "$B/adapter.js" 2>/dev/null \
     && curl -fsSL --max-time 60 --connect-timeout 8 -o "$TMP_I" "$B/index.html" 2>/dev/null ; then
    if [ "$(sha256sum "$TMP_A" | awk '{print $1}')" = "$WANT_ADAPTER" ] \
       && [ "$(sha256sum "$TMP_I" | awk '{print $1}')" = "$WANT_INDEX" ] ; then
      DL_OK=1; echo "  got from: $B"; break
    else
      echo "  sha mismatch, try next"
    fi
  fi
done
[ "$DL_OK" = "1" ] || { echo "FAIL: 所有镜像都没拿到正确文件，线上未动"; exit 1; }

for K in "source: '公域同步'" '本机抓取' 'function wfGuessTrack'; do
  N=$(grep -c -F "$K" "$TMP_A" || true)
  if [ "$N" -lt 1 ]; then echo "FAIL: adapter.js 缺特征 [$K]，线上未动"; exit 1; fi
done
for K in 'function feedMergeSources' 'feedMergeSources(runtime,seedItems,aiItems)' \
         'feedMergeSources(runtime,seedItems,[])' '本机自抓 ' \
         "el.style.objectFit='contain'" 'srcLabel' 'id="sticker-plaza"' '抓取榜单（5 积分）'; do
  N=$(grep -c -F "$K" "$TMP_I" || true)
  if [ "$N" -lt 1 ]; then echo "FAIL: index.html 缺特征 [$K]，线上未动"; exit 1; fi
done
for K in '_merged=runtime.slice()' '_h10Items=runtime.length' '有运行时库存就只显示库存' '网页端抓取'; do
  N=$(grep -c -F "$K" "$TMP_I" "$TMP_A" 2>/dev/null | awk -F: '{s+=$NF} END{print s+0}' || true)
  if [ "$N" != "0" ]; then echo "FAIL: 旧特征仍存在 [$K] x$N，线上未动"; exit 1; fi
done

cp -f "$TMP_A" web/adapter.js
cp -f "$TMP_I" index.html
rm -f "$TMP_A" "$TMP_I"
echo "DEPLOYED web/adapter.js $(wc -c < web/adapter.js) / index.html $(wc -c < index.html)"

echo "=== 重启会员站 ==="
systemctl restart kbh
sleep 5
systemctl is-active kbh || { echo "FAIL: kbh 没起来，请用备份 $BAK.* 回滚"; exit 1; }

echo "=== 线上自测 ==="
curl -s --max-time 10 http://127.0.0.1:8899/api/health | head -c 400; echo
echo "sha: $(sha256sum web/adapter.js | awk '{print $1}') $(sha256sum index.html | awk '{print $1}')"
echo "FIXE_DONE"
