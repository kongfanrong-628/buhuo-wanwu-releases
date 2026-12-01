#!/bin/bash
# 2026-12-02 · 网页端第 8 批（对应胜元 00:25 两条反馈）
#   ① 整套图 .feed-lb-img 由 aspect-ratio:3/4 + object-fit:cover 改为 contain + 高度自适应
#      —— 竖图/横图/超长图一律完整显示，不再裁切
#   ② 顶栏积分接真数据：新增 GET /api/cloud/credits（只读 kg_get_credits，不扣分）
#      adapter 把 /api/cloud/status、/api/image/billing 从静态假数据改为真查
# 用法：curl -fsSL <本脚本 URL> | bash
set -u
SRC_SHA="__SRC_SHA__"
ROOT="/www/wwwroot/kbh/kbh-web"
WANT_INDEX="0bec0633192246ab022a81f86b0be72cecca719296f6b6195624af4419868288"
WANT_ADAPTER="c6fe0a9d0dce59fb65562e2e0e33ce83515206883b174bd22a7482f35bb35f7a"
WANT_SERVER="8a74dab4531eb5a5ed261f507d23e320c53555f49e4b298e55dbb2c7904b8f4d"
TMP="/tmp/wf_fixh_$$"
mkdir -p "$TMP" || { echo "FAIL: 无法创建 $TMP"; exit 1; }

cd "$ROOT" || { echo "FAIL: $ROOT 不存在"; exit 1; }
for F in index.html web/adapter.js server.py; do
  [ -f "$F" ] || { echo "FAIL: 缺 $F"; exit 1; }
done

BAK="bak_fixh_$(date | tr ' :' '__')"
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
N=$(grep -c -F '.feed-lb-img{width:100%;height:auto;object-fit:contain' "$TMP/index.html" || true)
[ "$N" -ge 1 ] || { echo "FAIL: index.html 整套图未改为 contain，线上未动"; rm -rf "$TMP"; exit 1; }
# 只针对 feed 系列（热点广场首图 / 整套图 / 详情封面）。
# ⚠️ 贴图模板库那两处 aspect-ratio:3/4+cover 是设计上的统一缩略图，不是抓取内容，别误伤。
N=$(grep -c -E '\.(feed-lb-img|feed-cover|vp-cover img)[^{]*\{[^}]*object-fit:\s*cover' "$TMP/index.html" || true)
[ "$N" = "0" ] || { echo "FAIL: feed 系列仍有 object-fit:cover 裁切 x$N"; rm -rf "$TMP"; exit 1; }
for K in 'function cloudStatus()' 'path === "/api/cloud/status"' 'path === "/api/image/billing"' \
         '/api/cloud/credits' ; do
  N=$(grep -c -F "$K" "$TMP/adapter.js" || true)
  [ "$N" -ge 1 ] || { echo "FAIL: adapter.js 缺特征 [$K]，线上未动"; rm -rf "$TMP"; exit 1; }
done
N=$(grep -c -F '"/api/cloud/status": { logged_in: true' "$TMP/adapter.js" || true)
[ "$N" = "0" ] || { echo "FAIL: 静态假积分兜底仍在，线上未动"; rm -rf "$TMP"; exit 1; }
for K in 'def _do_cloud_credits' 'def _jwt_name' '"/api/cloud/credits"' \
         'BUILD_ID = "2026-12-02-credits-imgfull"' 'kg_get_credits' ; do
  N=$(grep -c -F "$K" "$TMP/server.py" || true)
  [ "$N" -ge 1 ] || { echo "FAIL: server.py 缺特征 [$K]，线上未动"; rm -rf "$TMP"; exit 1; }
done

# ---------- 负特征 ----------
for K in '"service_role"' 'CONTRIB_ENABLED = True' ; do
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
echo "--- 积分端点（无 token 应 logged_in:false，不报 404）---"
curl -s --max-time 15 "http://127.0.0.1:8899/api/cloud/credits" | head -c 200; echo
echo "sha: $(sha256sum index.html | awk '{print $1}') | $(sha256sum web/adapter.js | awk '{print $1}') | $(sha256sum server.py | awk '{print $1}')"
echo "FIXH_DONE"
