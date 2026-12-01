#!/bin/bash
# 2026-12-02 第 10 批（胜元 00:55 反馈）
#   ① 抓取成功但列表不自动更新 → 任务完成时强制失效热点缓存 + 失效后重拉 + 补一次重绘
#   ② 「18 条最后只剩 12 条」→ 其余按首图规格进了「贴图号」板块，UI 必须明说去向
#   ③ build 升到 2026-12-02-autorefresh
# 用法：curl -fsSL <本脚本 URL> | bash
set -u
SRC_SHA="d9f973e"
ROOT="/www/wwwroot/kbh/kbh-web"
WANT_INDEX="e870356138b737d6118468ded8ee25d554af0be683c7617ed6fe20bbf907fa4f"
WANT_ADAPTER="e881c37862858f630f6c05f93348f97cb6b80cab2ef73b3c6d60612e7975f461"
WANT_SERVER="c6c67265f3b3b0adb684c1f5e55bb2285f5ab3acc85c137b2342ee26b30d8183"
TMP="/tmp/wf_fixj_$$"
mkdir -p "$TMP" || { echo "FAIL: 无法创建 $TMP"; exit 1; }

cd "$ROOT" || { echo "FAIL: $ROOT 不存在"; exit 1; }
for F in index.html web/adapter.js server.py; do
  [ -f "$F" ] || { echo "FAIL: 缺 $F"; exit 1; }
done

BAK="bak_fixj_$(date | tr ' :' '__')"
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
for K in 'window.__wbInvalidateHotspots = function' 'function finish(msg)' ; do
  N=$(grep -c -F "$K" "$TMP/adapter.js" || true)
  [ "$N" -ge 1 ] || { echo "FAIL: adapter.js 缺特征 [$K]，线上未动"; rm -rf "$TMP"; exit 1; }
done
N=$(grep -c -F '__wbInvalidateHotspots' "$TMP/adapter.js" || true)
[ "$N" -ge 2 ] || { echo "FAIL: adapter 失效调用点不足 x$N"; rm -rf "$TMP"; exit 1; }
N=$(grep -c -F '__wbInvalidateHotspots' "$TMP/index.html" || true)
[ "$N" -ge 2 ] || { echo "FAIL: index 两条抓取路径未接失效 x$N"; rm -rf "$TMP"; exit 1; }
for K in '按首图规格归到「贴图号」板块' '按首图规格归到「热点广场」长文板块' 'setTimeout(repaint' ; do
  N=$(grep -c -F "$K" "$TMP/index.html" || true)
  [ "$N" -ge 1 ] || { echo "FAIL: index.html 缺 [$K]，线上未动"; rm -rf "$TMP"; exit 1; }
done
N=$(grep -c -F 'BUILD_ID = "2026-12-02-autorefresh"' "$TMP/server.py" || true)
[ "$N" -ge 1 ] || { echo "FAIL: BUILD_ID 未升，线上未动"; rm -rf "$TMP"; exit 1; }

# ---------- 负特征 ----------
for F in index.html adapter.js server.py; do
  N=$(grep -c "红狐" "$TMP/$F" || true)
  [ "$N" = "0" ] || { echo "FAIL: $F 仍含「红狐」x$N，线上未动"; rm -rf "$TMP"; exit 1; }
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
echo "FIXJ_DONE"
