#!/bin/bash
# 2026-12-01 网页端「抓取结果写共享库存」上线脚本
# 用法：curl -fsSL <本脚本 URL> | bash
# 三重闸：sha256 → 正向特征 → 负向特征，任一不过线上不动；末尾重启并自测。
set -u
SRC_SHA="cc5a0d2"
ROOT="/www/wwwroot/kbh/kbh-web"
WANT_SERVER="48f437c05e9453efdc3254ec3268bf3f77166652596f12c8f18fa24b858e8787"
WANT_ADAPTER="ffdbeb7cc48b09773df6a90339b8f0b3f87667f2b180c6a5e6c77e4eaab496b0"
WANT_INDEX="21e1e6181e4a408991b0cda3ba1b73bf1a64b02a89bd37932f1351dccee09d9e"
TMP_S="/tmp/wf_contrib_server_$$.py"
TMP_A="/tmp/wf_contrib_adapter_$$.js"
TMP_I="/tmp/wf_contrib_index_$$.html"

cd "$ROOT" || { echo "FAIL: $ROOT 不存在"; exit 1; }
[ -f server.py ] || { echo "FAIL: 当前目录没有 server.py"; exit 1; }
[ -f web/adapter.js ] || { echo "FAIL: 没有 web/adapter.js"; exit 1; }
[ -f index.html ] || { echo "FAIL: 没有 index.html"; exit 1; }

BAK="bak_contrib_$(date | tr ' :' '__')"
cp -a server.py "$BAK.server.py"
cp -a web/adapter.js "$BAK.adapter.js"
cp -a index.html "$BAK.index.html"
echo "backup: $BAK.*"

# 🔴 12-01 事故修复：jsDelivr 大文件会卡满 300s 超时，多镜像依次回退 + 单源 60s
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

for K in '/api/hotspot/sync/contribute' '_contrib_merge' '2026-12-01-cloud-contribute'; do
  N=$(grep -c -F "$K" "$TMP_S" || true)
  if [ "$N" -lt 1 ]; then echo "FAIL: server.py 缺特征 [$K]，线上未动"; exit 1; fi
done
for K in 'function wfContribute' 'function wfToPayload' 'wfProbeDims' '已写入云端共享库存'; do
  N=$(grep -c -F "$K" "$TMP_A" || true)
  if [ "$N" -lt 1 ]; then echo "FAIL: adapter.js 缺特征 [$K]，线上未动"; exit 1; fi
done
for K in '所有登录用户都能看到'; do
  N=$(grep -c -F "$K" "$TMP_I" || true)
  if [ "$N" -lt 1 ]; then echo "FAIL: index.html 缺特征 [$K]，线上未动"; exit 1; fi
done
if [ "$(grep -c -F '永久入库请用桌面端' "$TMP_I" || true)" != "0" ]; then
  echo "FAIL: index.html 仍有旧的本机库存文案，线上未动"; exit 1
fi

# 🔴 重启前先编译，语法错绝不覆盖（否则整个会员站会挂）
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
# 零副作用探针：无 token 必须 401 NOT_SIGNED_IN，空 items 不会写入任何数据
curl -s --max-time 10 -X POST http://127.0.0.1:8899/api/hotspot/sync/contribute \
  -H 'Content-Type: application/json' -d '{"items":[]}' | head -c 300; echo
echo "sha: $(sha256sum server.py | awk '{print $1}') $(sha256sum web/adapter.js | awk '{print $1}') $(sha256sum index.html | awk '{print $1}')"
echo "CONTRIB_DONE"
