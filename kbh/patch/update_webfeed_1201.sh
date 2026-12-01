#!/bin/bash
# 网页端站内抓取上线（2026-12-01）
# 用法：curl -fsSL https://cdn.jsdelivr.net/gh/kongfanrong-628/buhuo-wanwu-releases@<commit>/kbh/patch/update_webfeed_1201.sh | bash
#
# 改了什么（详见 commit 350f910）：
#   · adapter.js：站内抓取（refresh-async/refresh-status → 同源 /api/redfox），
#     结果并入 /api/feed/library；撤销「抓取按钮隐藏」；补 __FU_WEB 标记
#   · index.html：贴图工具栏 + v4 热点广场 GRAB 控件 + 长文两个榜的抓取按钮，
#     抓取方式默认「指定赛道」
#
# 三道闸：sha256 必须一致 → 正向特征必须在 → 负向特征必须不在（防拉错版本）
set -e

ROOT="/www/wwwroot/kbh/kbh-web"
SRC_SHA="350f910"
BASE="https://cdn.jsdelivr.net/gh/kongfanrong-628/buhuo-wanwu-releases@${SRC_SHA}/kbh/patch"

WANT_INDEX="cc8570abc3f844b8d70f43ce5d1e90b6cec26ab3f93e317c5a3a32102eaed983"
WANT_ADAPTER="f443b2f2d8cf62c6733abedf1a430b56556a17f631d3279c6184005e290f8a4d"

TMP_I="/tmp/idx_wf_$$.html"
TMP_A="/tmp/adp_wf_$$.js"

cd "$ROOT" || { echo "FAIL: $ROOT 不存在"; exit 1; }
[ -f index.html ] || { echo "FAIL: 当前目录没有 index.html"; exit 1; }
[ -f web/adapter.js ] || { echo "FAIL: 没有 web/adapter.js（路径变了？）"; exit 1; }

BAK_TAG="bak_wf_$(date +%Y%m%d_%H%M%S)"
cp -a index.html "$BAK_TAG.index.html"
cp -a web/adapter.js "$BAK_TAG.adapter.js"
echo "backup: $BAK_TAG.index.html ($(wc -c < "$BAK_TAG.index.html") bytes) / $BAK_TAG.adapter.js ($(wc -c < "$BAK_TAG.adapter.js") bytes)"

echo "download ..."
# 🔴 2026-12-01 事故修复：原来只走 jsDelivr 单源 + --max-time 300。
# 服务器到 jsDelivr 的大文件通道被限速，1.65MB 的 index.html 卡满 299s 后 (28) 超时，
# 白白空等 5 分钟且必须重来。改成多镜像依次回退 + 单源限时 60s，第一个 sha 对上的就用。
DL_OK=0
for B in \
  "https://gh-proxy.com/https://raw.githubusercontent.com/kongfanrong-628/buhuo-wanwu-releases/$SRC_SHA/kbh/patch" \
  "$BASE" \
  "https://gcore.jsdelivr.net/gh/kongfanrong-628/buhuo-wanwu-releases@$SRC_SHA/kbh/patch" \
  "https://testingcf.jsdelivr.net/gh/kongfanrong-628/buhuo-wanwu-releases@$SRC_SHA/kbh/patch" \
  "https://raw.githubusercontent.com/kongfanrong-628/buhuo-wanwu-releases/$SRC_SHA/kbh/patch" ; do
  echo "  try $B"
  if curl -fsSL --max-time 60 --connect-timeout 8 -o "$TMP_I" "$B/index.html" 2>/dev/null \
     && curl -fsSL --max-time 60 --connect-timeout 8 -o "$TMP_A" "$B/adapter.js" 2>/dev/null ; then
    if [ "$(sha256sum "$TMP_I" | awk '{print $1}')" = "$WANT_INDEX" ] \
       && [ "$(sha256sum "$TMP_A" | awk '{print $1}')" = "$WANT_ADAPTER" ] ; then
      DL_OK=1; echo "  got from: $B"; break
    else
      echo "  sha mismatch, try next"
    fi
  fi
done
[ "$DL_OK" = "1" ] || { echo "FAIL: 所有镜像都没拿到正确文件，线上未动"; rm -f "$TMP_I" "$TMP_A"; exit 1; }

GOT_I=$(sha256sum "$TMP_I" | awk '{print $1}')
GOT_A=$(sha256sum "$TMP_A" | awk '{print $1}')
echo "got index=$GOT_I ($(wc -c < "$TMP_I") bytes)"
echo "got adapt=$GOT_A ($(wc -c < "$TMP_A") bytes)"

if [ "$GOT_I" != "$WANT_INDEX" ]; then echo "FAIL: index.html SHA 不匹配，线上未动"; rm -f "$TMP_I" "$TMP_A"; exit 1; fi
if [ "$GOT_A" != "$WANT_ADAPTER" ]; then echo "FAIL: adapter.js SHA 不匹配，线上未动"; rm -f "$TMP_I" "$TMP_A"; exit 1; fi

# ── 正向特征：缺一个就说明拉到的不是这一版 ──
for K in 'id="pv-pmode"' 'id="pv-ptrack"' 'onclick="pvGrabFeed()"' 'id="feed-pmode"' \
         'data-h10-act="h10-refresh" data-h10-mode="original"' 'window.pvGrabFeed = pvGrabFeed'; do
  N=$(grep -c -F "$K" "$TMP_I" || true)
  if [ "$N" -lt 1 ]; then echo "FAIL: index.html 缺特征 [$K]，线上未动"; rm -f "$TMP_I" "$TMP_A"; exit 1; fi
done
for K in '__WEB_FEED_FETCH_1201__' 'function wfStartJob' 'wfLibraryWithExtra' 'window.__FU_WEB = true'; do
  N=$(grep -c -F "$K" "$TMP_A" || true)
  if [ "$N" -lt 1 ]; then echo "FAIL: adapter.js 缺特征 [$K]，线上未动"; rm -f "$TMP_I" "$TMP_A"; exit 1; fi
done

# ── 负向特征：这些必须已经不在（否则是旧版/回退）──
if [ "$(grep -c -F '热点广场的「抓取/刷新」按钮：网页端只读，去掉' "$TMP_A" || true)" != "0" ]; then
  echo "FAIL: adapter.js 仍在隐藏抓取按钮（旧版），线上未动"; rm -f "$TMP_I" "$TMP_A"; exit 1
fi

chown --reference=index.html "$TMP_I" 2>/dev/null || true
chmod --reference=index.html "$TMP_I" 2>/dev/null || true
chown --reference=web/adapter.js "$TMP_A" 2>/dev/null || true
chmod --reference=web/adapter.js "$TMP_A" 2>/dev/null || true
mv -f "$TMP_I" index.html
mv -f "$TMP_A" web/adapter.js

echo "DEPLOYED index.html $(wc -c < index.html) bytes sha=$(sha256sum index.html | awk '{print $1}')"
echo "DEPLOYED web/adapter.js $(wc -c < web/adapter.js) bytes sha=$(sha256sum web/adapter.js | awk '{print $1}')"

echo "--- 线上自测 ---"
curl -s -o /dev/null -w "index http=%{http_code} size=%{size_download}\n" "https://xn--ihq607bm0qvfs.cn/"
curl -s -o /dev/null -w "adapter http=%{http_code} size=%{size_download}\n" "https://xn--ihq607bm0qvfs.cn/web/adapter.js"
curl -s "https://xn--ihq607bm0qvfs.cn/web/adapter.js" | grep -c -F "__WEB_FEED_FETCH_1201__" || true
curl -s "https://xn--ihq607bm0qvfs.cn/" | grep -c -F 'id="pv-pmode"' || true
echo "WEBFEED_DONE"
