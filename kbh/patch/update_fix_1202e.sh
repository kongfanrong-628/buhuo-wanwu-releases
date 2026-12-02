#!/bin/bash
# 2026-12-02 第 12 批（生图模型升级 gpt-image-2.6-sunburst）
#   真正决定出图模型的是服务端 KG-API（已单独重发布、health 有 image_model 指纹）。
#   本脚本同步网页端显示/兜底/AIGC 元数据，避免界面仍写 GPT-Image-2 造成误导。
# 用法：curl -fsSL <本脚本 URL> | bash
set -u
SRC_SHA="a0112e9338a55d6cb2dacb847d978ee50a648498"
ROOT="/www/wwwroot/kbh/kbh-web"
WANT_INDEX="829090b9aac11f85a8eb28ea01a795beaed2bf3beb818ff9e0ba78bc9977c035"
WANT_ADAPTER="8a6ca19a303c04ea65cd4099500bc88dd888526a8ae1f40edfcd28e4ffeb6326"
WANT_WBGEN="982fec92a021939fbb9dee77a6c15d41ac9d97af27d1371641a36cc159f426b5"
TMP="/tmp/wf_model_$$"
mkdir -p "$TMP" || { echo "FAIL: 无法创建 $TMP"; exit 1; }

cd "$ROOT" || { echo "FAIL: $ROOT 不存在"; exit 1; }
for F in index.html web/adapter.js web/wbgen.js; do
  [ -f "$F" ] || { echo "FAIL: 缺 $F"; exit 1; }
done

BAK="bak_model_$(date | tr ' :' '__')"
cp -a index.html "$BAK.index.html"
cp -a web/adapter.js "$BAK.adapter.js"
cp -a web/wbgen.js "$BAK.wbgen.js"
echo "backup: $BAK.*"

DL_OK=0
for B in \
  "https://cdn.jsdelivr.net/gh/kongfanrong-628/buhuo-wanwu-releases@$SRC_SHA/kbh/patch" \
  "https://gcore.jsdelivr.net/gh/kongfanrong-628/buhuo-wanwu-releases@$SRC_SHA/kbh/patch" \
  "https://testingcf.jsdelivr.net/gh/kongfanrong-628/buhuo-wanwu-releases@$SRC_SHA/kbh/patch" \
  "https://gh-proxy.com/https://raw.githubusercontent.com/kongfanrong-628/buhuo-wanwu-releases/$SRC_SHA/kbh/patch" \
  "https://raw.githubusercontent.com/kongfanrong-628/buhuo-wanwu-releases/$SRC_SHA/kbh/patch" ; do
  echo "  try $B"
  if curl -fsSL --max-time 90 --connect-timeout 8 -o "$TMP/index.html" "$B/index.html" 2>/dev/null \
     && curl -fsSL --max-time 90 --connect-timeout 8 -o "$TMP/adapter.js" "$B/adapter.js" 2>/dev/null \
     && curl -fsSL --max-time 90 --connect-timeout 8 -o "$TMP/wbgen.js" "$B/wbgen.js" 2>/dev/null ; then
    H_I=$(sha256sum "$TMP/index.html" | awk '{print $1}')
    H_A=$(sha256sum "$TMP/adapter.js" | awk '{print $1}')
    H_W=$(sha256sum "$TMP/wbgen.js" | awk '{print $1}')
    if [ "$H_I" = "$WANT_INDEX" ] && [ "$H_A" = "$WANT_ADAPTER" ] && [ "$H_W" = "$WANT_WBGEN" ] ; then
      DL_OK=1; echo "  got from: $B"; break
    else
      echo "  sha mismatch: I=$H_I A=$H_A W=$H_W"
    fi
  fi
done
[ "$DL_OK" = "1" ] || { echo "FAIL: 所有镜像都没拿到正确文件，线上未动"; rm -rf "$TMP"; exit 1; }

# ---------- 正特征 ----------
for K in 'gpt-image-2.6-sunburst' ; do
  N=$(grep -c -F "$K" "$TMP/wbgen.js" || true)
  [ "$N" -ge 1 ] || { echo "FAIL: wbgen.js 缺 [$K]，线上未动"; rm -rf "$TMP"; exit 1; }
done
for K in 'gpt-image-2.6-sunburst' ; do
  N=$(grep -c -F "$K" "$TMP/adapter.js" || true)
  [ "$N" -ge 1 ] || { echo "FAIL: adapter.js 缺 [$K]，线上未动"; rm -rf "$TMP"; exit 1; }
done
for K in 'gpt-image-2.6-sunburst' 'GPT-Image-2.6-Sunburst' ; do
  N=$(grep -c -F "$K" "$TMP/index.html" || true)
  [ "$N" -ge 1 ] || { echo "FAIL: index.html 缺 [$K]，线上未动"; rm -rf "$TMP"; exit 1; }
done
# 上一批 need_login 修复不能被回退
for K in 'error: "need_login", need_login: true' 'need_login: !!p.need_login' ; do
  N=$(grep -c -F "$K" "$TMP/wbgen.js" || true)
  [ "$N" -ge 1 ] || { echo "FAIL: wbgen.js 回退了 need_login [$K]，线上未动"; rm -rf "$TMP"; exit 1; }
done
for K in 'id="rwregen-relogin"' 'data-rwb-relogin="1"' 'const loginLike=f=>' ; do
  N=$(grep -c -F "$K" "$TMP/index.html" || true)
  [ "$N" -ge 1 ] || { echo "FAIL: index.html 回退了重登修复 [$K]，线上未动"; rm -rf "$TMP"; exit 1; }
done

# ---------- 负特征 ----------
for F in index.html adapter.js wbgen.js; do
  N=$(grep -c "红狐" "$TMP/$F" || true)
  [ "$N" = "0" ] || { echo "FAIL: $F 仍含「红狐」x$N，线上未动"; rm -rf "$TMP"; exit 1; }
done
for F in index.html adapter.js wbgen.js; do
  N=$(grep -oE 'gpt-image-2([^.]|$)' "$TMP/$F" | wc -l)
  [ "$N" = "0" ] || { echo "FAIL: $F 仍含旧模型名 x$N，线上未动"; rm -rf "$TMP"; exit 1; }
done

# 线上不一定装 node（实测没有）；sha256 闸门才是主保险，node 只是有则加验。
if command -v node >/dev/null 2>&1 ; then
  node --check "$TMP/wbgen.js" || { echo "FAIL: wbgen.js 语法错误"; rm -rf "$TMP"; exit 1; }
  node --check "$TMP/adapter.js" || { echo "FAIL: adapter.js 语法错误"; rm -rf "$TMP"; exit 1; }
else
  echo "  note: node 未安装，跳过 JS 语法检查（sha256 闸门已通过）"
fi

cp -f "$TMP/index.html" index.html
cp -f "$TMP/adapter.js" web/adapter.js
cp -f "$TMP/wbgen.js" web/wbgen.js

echo "installed sha:"
sha256sum index.html web/adapter.js web/wbgen.js
echo "health:"
curl -s --noproxy '*' http://127.0.0.1:8899/api/health | head -c 300
echo
echo "DONE_1202E"
rm -rf "$TMP"
