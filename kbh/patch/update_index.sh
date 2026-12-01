#!/bin/bash
# 网页端 index.html 热更新（2026-12-01 热点广场首图+点击落点）
# 用法：curl -fsSL https://cdn.jsdelivr.net/gh/kongfanrong-628/buhuo-wanwu-releases@4582202/kbh/patch/update_index.sh | bash
set -e

ROOT="/www/wwwroot/kbh/kbh-web"
SRC_SHA="4582202"
BASE="https://cdn.jsdelivr.net/gh/kongfanrong-628/buhuo-wanwu-releases@${SRC_SHA}/kbh/patch"
WANT="af3efb74dc4fddf88609ed5a76a5ccf4354c2a9e02a49bfc771602b185de3df8"
TMP="/tmp/idx_new_$$.html"

cd "$ROOT" || { echo "FAIL: $ROOT 不存在"; exit 1; }

if [ -f index.html ] && [ "$(sha256sum index.html | awk '{print $1}')" = "$WANT" ]; then
  echo "ALREADY_UP_TO_DATE (sha 已是目标版本)"
  exit 0
fi

BAK="index.html.bak_$(date +%Y%m%d_%H%M%S)"
cp -a index.html "$BAK"
echo "backup: $BAK ($(wc -c < "$BAK") bytes)"

echo "download ..."
curl -fsSL --max-time 300 -o "$TMP" "$BASE/index.html" || { echo "FAIL: 下载失败（jsDelivr 不可达，可用 raw 源重试）"; exit 1; }

GOT=$(sha256sum "$TMP" | awk '{print $1}')
echo "got: $(wc -c < "$TMP") bytes sha=$GOT"
if [ "$GOT" != "$WANT" ]; then
  echo "FAIL: SHA 不匹配，线上未动（期望 $WANT）"
  rm -f "$TMP"
  exit 1
fi

# 断言补丁特征，避免拉到内容正确但结构不对的文件
for K in "objectFit='contain'" 'max-height:min(78vh,720px)' 'data-h10-act="detail" data-id="'; do
  N=$(grep -c -F "$K" "$TMP" || true)
  if [ "$N" -lt 1 ]; then echo "FAIL: 缺特征 [$K]，线上未动"; rm -f "$TMP"; exit 1; fi
done
if [ "$(grep -c -F "objectFit='none'" "$TMP" || true)" != "0" ]; then
  echo "FAIL: 仍有 object-fit:none 残留，线上未动"; rm -f "$TMP"; exit 1
fi

chown --reference="$BAK" "$TMP" 2>/dev/null || true
chmod --reference="$BAK" "$TMP" 2>/dev/null || true
mv -f "$TMP" index.html
echo "DEPLOYED: index.html $(wc -c < index.html) bytes sha=$(sha256sum index.html | awk '{print $1}')"

echo "--- 自测 ---"
grep -c -F "objectFit='contain'" index.html
grep -c -F "max-height:min(78vh,720px)" index.html
curl -s -o /dev/null -w "site http=%{http_code} size=%{size_download}\n" "https://xn--ihq607bm0qvfs.cn/" || true
echo "UPDATE_DONE"
