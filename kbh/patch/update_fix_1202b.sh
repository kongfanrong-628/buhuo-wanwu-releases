#!/bin/bash
# 2026-12-02 第 9 批：① 对外文案清除「红狐」字眼 ② 空榜自动回退日期 + 失败留痕
#   ① 可见文案全部改成「数据通道 / 上游榜单 / 原文」，注释保留（用户看不到）
#   ② 上游 code=3203（该日期无数据）→ 不再当失败：服务端回 empty + 友好提示 + 退分；
#      前端自动往更早日期回退（最多 3 天，空榜上游不收费），全空才提示试过哪几天
#   ③ REDFOX_FAIL / REDFOX_CHARGE_FAIL 写 stderr，抓取失败在服务端可查
# 用法：curl -fsSL <本脚本 URL> | bash
set -u
SRC_SHA="__SRC_SHA__"
ROOT="/www/wwwroot/kbh/kbh-web"
WANT_INDEX="1c85559151b3b8ba50b5d4cf4239af242ccd7108d3741d83dea08942c5373a66"
WANT_ADAPTER="90b15ac59605ab3a93b0c08e2232b2de72875611c5fe49e025c808265baad182"
WANT_SERVER="94c5b1eff7e115fc355a0f1f30a2b49d6ab9cd09f94e125d736737fe81f75fdb"
TMP="/tmp/wf_fixi_$$"
mkdir -p "$TMP" || { echo "FAIL: 无法创建 $TMP"; exit 1; }

cd "$ROOT" || { echo "FAIL: $ROOT 不存在"; exit 1; }
for F in index.html web/adapter.js server.py; do
  [ -f "$F" ] || { echo "FAIL: 缺 $F"; exit 1; }
done

BAK="bak_fixi_$(date | tr ' :' '__')"
cp -a index.html "$BAK.index.html"
cp -a web/adapter.js "$BAK.adapter.js"
cp -a server.py "$BAK.server.py"
echo "backup: $BAK.*"

DL_OK=0
for B in \
  "https://gh-proxy.com/https://raw.githubusercontent.com/kongfanrong-628/buhuo-wanwu-releases/$SRC_SHA/kbh/patch" \
  "https://cdn.jsdelivr.net/gh/kongfanrong-628/buhuo-wanwu-releases@$SRC_SHA/kbh/patch" \
  "https://gcore.jsdelivr.net/gh/kongfanrong-628/buhuo-wanwu-releases@$SRC_SHA/kbh/patch" \
  "https://testingcf.jsdelivr.net/gh/kongfanrong-628/buhuo-wanwu-releases@$SRC_SHA/kbh/patch" \
  "https://raw.githubusercontent.com/kongfanrong-628/buhuo-wanwu-releases/$SRC_SHA/kbh/patch" ; do
  echo "  try $B"
  if curl -fsSL --max-time 90 --connect-timeout 8 -o "$TMP/index.html" "$B/index.html" 2>/dev/null \
     && curl -fsSL --max-time 90 --connect-timeout 8 -o "$TMP/adapter.js" "$B/adapter.js" 2>/dev/null \
     && curl -fsSL --max-time 90 --connect-timeout 8 -o "$TMP/server.py" "$B/server.py" 2>/dev/null ; then
    H_I=$(sha256sum "$TMP/index.html" | awk '{print $1}')
    H_A=$(sha256sum "$TMP/adapter.js" | awk '{print $1}')
    H_S=$(sha256sum "$TMP/server.py" | awk '{print $1}')
    if [ "$H_I" = "$WANT_INDEX" ] && [ "$H_A" = "$WANT_ADAPTER" ] && [ "$H_S" = "$WANT_SERVER" ] ; then
      DL_OK=1; echo "  got from: $B"; break
    else
      echo "  sha mismatch: I=$H_I A=$H_A S=$H_S"
    fi
  fi
done
[ "$DL_OK" = "1" ] || { echo "FAIL: 所有镜像都没拿到正确文件，线上未动"; rm -rf "$TMP"; exit 1; }

# ---------- 正特征 ----------
for K in 'function wfRankOnce' 'function wfDayOffset' '已自动试过' '上游这几天都没有数据'; do
  N=$(grep -c -F "$K" "$TMP/adapter.js" || true)
  [ "$N" -ge 1 ] || { echo "FAIL: adapter.js 缺特征 [$K]，线上未动"; rm -rf "$TMP"; exit 1; }
done
for K in 'REDFOX_FAIL action=' 'REDFOX_CHARGE_FAIL' '"error": "empty"' 'BUILD_ID = "2026-12-02-nobrand-fallback"'; do
  N=$(grep -c -F "$K" "$TMP/server.py" || true)
  [ "$N" -ge 1 ] || { echo "FAIL: server.py 缺特征 [$K]，线上未动"; rm -rf "$TMP"; exit 1; }
done
for K in '上游榜单本身不带' '数据通道抓取' '榜单字段直出' '图片取自原文'; do
  N=$(grep -c -F "$K" "$TMP/index.html" || true)
  [ "$N" -ge 1 ] || { echo "FAIL: index.html 缺新文案 [$K]，线上未动"; rm -rf "$TMP"; exit 1; }
done

# ---------- 负特征：三个文件一律不得出现「红狐」（注释也清）----------
for F in index.html adapter.js server.py; do
  N=$(grep -c "红狐" "$TMP/$F" || true)
  [ "$N" = "0" ] || { echo "FAIL: $F 仍含「红狐」x$N，线上未动"; grep -n "红狐" "$TMP/$F" | head -3; rm -rf "$TMP"; exit 1; }
done
for K in '"service_role"' 'CONTRIB_ENABLED = True'; do
  N=$(grep -c -F "$K" "$TMP/server.py" || true)
  [ "$N" = "0" ] || { echo "FAIL: 危险特征 [$K] x$N，线上未动"; rm -rf "$TMP"; exit 1; }
done

python3 -m py_compile "$TMP/server.py" || { echo "FAIL: server.py 语法错误"; rm -rf "$TMP"; exit 1; }
rm -rf "$TMP/__pycache__"

cp -f "$TMP/index.html" index.html
cp -f "$TMP/adapter.js" web/adapter.js
cp -f "$TMP/server.py" server.py
rm -rf "$TMP"
echo "DEPLOYED index.html $(wc -c < index.html) / web/adapter.js $(wc -c < web/adapter.js) / server.py $(wc -c < server.py)"

systemctl restart kbh
sleep 6
systemctl is-active kbh || { echo "FAIL: kbh 没起来，用备份 $BAK.* 回滚"; exit 1; }

echo "=== 自测 ==="
curl -s --max-time 10 http://127.0.0.1:8899/api/health | head -c 300; echo
echo "sha: $(sha256sum index.html | awk '{print $1}') | $(sha256sum web/adapter.js | awk '{print $1}') | $(sha256sum server.py | awk '{print $1}')"
echo "FIXI_DONE"
