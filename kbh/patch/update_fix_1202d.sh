#!/bin/bash
# 2026-12-02 第 11 批（胜元 17:37 反馈「生图BUG」截图）
#   截图报 ⚠️ rpc_error：会员账号 token 2h 过期 → 扣费 RPC 401 invalid_grant，
#   前端只显示机器码、把 d.message 人话吞了；批量还误判成「生图 Key 没配」。
#   → 识别 need_login 给可执行重登按钮；所有生图回执显示人话；不误导填不存在的 Key。
# 用法：curl -fsSL <本脚本 URL> | bash
set -u
SRC_SHA="b78476d156e9948ef1a02ef71205b07d63befc12"
ROOT="/www/wwwroot/kbh/kbh-web"
WANT_INDEX="83a8c8b18b0fc3a6ed975024eb35b901e5ac3fc122165fca3e92db0a7e7d153a"
WANT_ADAPTER="cd64bb07a5562a72bbc52100fc2bbe4199d12e5e4ee42e4616efc095c77c4fe5"
WANT_WBGEN="ef4aa9b4a884d750ad171e74cec14592cedc6f22d27a4cff8751c50ff959be5a"
TMP="/tmp/wf_fixk_$$"
mkdir -p "$TMP" || { echo "FAIL: 无法创建 $TMP"; exit 1; }

cd "$ROOT" || { echo "FAIL: $ROOT 不存在"; exit 1; }
for F in index.html web/adapter.js web/wbgen.js; do
  [ -f "$F" ] || { echo "FAIL: 缺 $F"; exit 1; }
done

BAK="bak_fixk_$(date | tr ' :' '__')"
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
for K in 'error: "need_login", need_login: true' '扣费服务暂时不可用' 'need_login: !!p.need_login' ; do
  N=$(grep -c -F "$K" "$TMP/wbgen.js" || true)
  [ "$N" -ge 1 ] || { echo "FAIL: wbgen.js 缺 [$K]，线上未动"; rm -rf "$TMP"; exit 1; }
done
for K in 'window.__wbOpenLogin = open_' ; do
  N=$(grep -c -F "$K" "$TMP/adapter.js" || true)
  [ "$N" -ge 1 ] || { echo "FAIL: adapter.js 缺 [$K]，线上未动"; rm -rf "$TMP"; exit 1; }
done
for K in 'id="rwregen-relogin"' 'data-rwb-relogin="1"' 'const loginLike=f=>' 'd.message||d.error' ; do
  N=$(grep -c -F "$K" "$TMP/index.html" || true)
  [ "$N" -ge 1 ] || { echo "FAIL: index.html 缺 [$K]，线上未动"; rm -rf "$TMP"; exit 1; }
done

# ---------- 负特征 ----------
for F in index.html adapter.js wbgen.js; do
  N=$(grep -c "红狐" "$TMP/$F" || true)
  [ "$N" = "0" ] || { echo "FAIL: $F 仍含「红狐」x$N，线上未动"; rm -rf "$TMP"; exit 1; }
done
N=$(grep -c -F "out.innerHTML='<div style=\"font-size:.72rem;color:#dc2626\">⚠️ '+escapeHtml(d.error||'生成失败')" "$TMP/index.html" || true)
[ "$N" = "0" ] || { echo "FAIL: 单张面板仍只显示裸机器码 x$N，线上未动"; rm -rf "$TMP"; exit 1; }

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
echo "DONE_1202D"
rm -rf "$TMP"
