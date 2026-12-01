#!/bin/bash
# 2026-12-01 夜 · 网页端第 6 批：公域对【所有登录用户 + 未登录访客】可见
#   · 新增 GET /api/hotspot/public（匿名只读，零 token / 零提权 / 零云端代读）
#   · 登录 pull 成功时把云端公域行投影进服务器本地只读镜像 _public/hotspot.json
#   · 冷启动回退随包 static/feed_public.json（52 条开发者同步批次）
#   · adapter.js 未登录不再 return []；登录 token 失效自动降级公域，绝不空白
# 用法：curl -fsSL <本脚本 URL> | bash
# 闸：sha256 → 正特征 → 负特征 → py_compile，任一不过线上不动。
set -u
SRC_SHA="134f707"
ROOT="/www/wwwroot/kbh/kbh-web"
WANT_INDEX="6b26653448ba491c154649fa93925a51c25494522f1beaa6e5db0f663cfade0c"
WANT_ADAPTER="d919f2b82fb02975f4afffea808a8fd42438d05c4176d09b83388b0c57aa6e01"
WANT_SERVER="7eed03282cfeb91f14deff6ef254dad6771c4306221c227581732891ec294dc0"
WANT_PUBLIC="b88ad7bf3d3223e09d157c9f6c2cca73d1e95e5ff0356d221abfe93f67d7302b"
TMP="/tmp/wf_fixf_$$"
mkdir -p "$TMP" || { echo "FAIL: 无法创建 $TMP"; exit 1; }

cd "$ROOT" || { echo "FAIL: $ROOT 不存在"; exit 1; }
for F in index.html web/adapter.js server.py; do
  [ -f "$F" ] || { echo "FAIL: 缺 $F"; exit 1; }
done
mkdir -p static

BAK="bak_fixf_$(date | tr ' :' '__')"
cp -a index.html "$BAK.index.html"
cp -a web/adapter.js "$BAK.adapter.js"
cp -a server.py "$BAK.server.py"
[ -f static/feed_public.json ] && cp -a static/feed_public.json "$BAK.feed_public.json"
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
  if curl -fsSL --max-time 60 --connect-timeout 8 -o "$TMP/index.html" "$B/index.html" 2>/dev/null \
     && curl -fsSL --max-time 60 --connect-timeout 8 -o "$TMP/adapter.js" "$B/adapter.js" 2>/dev/null \
     && curl -fsSL --max-time 60 --connect-timeout 8 -o "$TMP/server.py" "$B/server.py" 2>/dev/null \
     && curl -fsSL --max-time 60 --connect-timeout 8 -o "$TMP/feed_public.json" "$B/static/feed_public.json" 2>/dev/null ; then
    H_I=$(sha256sum "$TMP/index.html" | awk '{print $1}')
    H_A=$(sha256sum "$TMP/adapter.js" | awk '{print $1}')
    H_S=$(sha256sum "$TMP/server.py" | awk '{print $1}')
    H_P=$(sha256sum "$TMP/feed_public.json" | awk '{print $1}')
    if [ "$H_I" = "$WANT_INDEX" ] && [ "$H_A" = "$WANT_ADAPTER" ] \
       && [ "$H_S" = "$WANT_SERVER" ] && [ "$H_P" = "$WANT_PUBLIC" ] ; then
      DL_OK=1; echo "  got from: $B"; break
    else
      echo "  sha mismatch: I=$H_I A=$H_A S=$H_S P=$H_P"
    fi
  fi
done
[ "$DL_OK" = "1" ] || { echo "FAIL: 所有镜像都没拿到正确文件，线上未动"; rm -rf "$TMP"; exit 1; }

# ---------- 正特征 ----------
for K in 'function pullPublic()' '/api/hotspot/public?t=' '_HOTSPOT_CACHE.auth === auth' \
         'window.__wbPublicHotspots' 'return pullPublic().then(function (pub)'; do
  N=$(grep -c -F "$K" "$TMP/adapter.js" || true)
  if [ "$N" -lt 1 ]; then echo "FAIL: adapter.js 缺特征 [$K]，线上未动"; rm -rf "$TMP"; exit 1; fi
done
for K in 'def _public_payload()' 'def _public_absorb(' 'def _public_clean(' \
         'PUBLIC_BASELINE' 'PUBLIC_MAX_ITEMS = 1000' 'BUILD_ID = "2026-12-01-public-anon"' ; do
  N=$(grep -c -F "$K" "$TMP/server.py" || true)
  if [ "$N" -lt 1 ]; then echo "FAIL: server.py 缺特征 [$K]，线上未动"; rm -rf "$TMP"; exit 1; fi
done
N=$(grep -c -F '"/api/hotspot/public"' "$TMP/server.py" || true)
[ "$N" -ge 1 ] || { echo "FAIL: server.py 没挂 /api/hotspot/public 路由"; rm -rf "$TMP"; exit 1; }
N=$(grep -c -F '_public_absorb(self._do_hotspot' "$TMP/server.py" || true)
[ "$N" -ge 1 ] || { echo "FAIL: pull 路由没接 _public_absorb"; rm -rf "$TMP"; exit 1; }
N=$(grep -c -F '主理人同步后所有访客都能看到' "$TMP/index.html" || true)
[ "$N" -ge 1 ] || { echo "FAIL: index.html 空态文案未更新"; rm -rf "$TMP"; exit 1; }

# ---------- 负特征（安全边界，必须为 0）----------
# ⚠️ 不要用裸词 service_role：注释里写了「绝不使用 service_role」会误判；
#    查带引号的字面量（= 真的把该角色当凭据用）。
for K in 'if (!tok) return Promise.resolve([])' 'CONTRIB_ENABLED = True' \
         '"service_role"' 'SUPABASE_SERVICE'; do
  N=$(grep -c -F "$K" "$TMP/adapter.js" "$TMP/server.py" 2>/dev/null | awk -F: '{s+=$NF} END{print s+0}')
  if [ "$N" != "0" ]; then echo "FAIL: 危险特征仍存在 [$K] x$N，线上未动"; rm -rf "$TMP"; exit 1; fi
done

# ---------- 语法闸 ----------
python3 -m py_compile "$TMP/server.py" || { echo "FAIL: server.py 语法错误，线上未动"; rm -rf "$TMP"; exit 1; }
rm -rf "$TMP/__pycache__"
python3 -c "import json,sys; d=json.load(open('$TMP/feed_public.json',encoding='utf-8')); n=len(d.get('items') or []); print('baseline rows',n); sys.exit(0 if n>=50 else 1)" \
  || { echo "FAIL: feed_public.json 条目不足"; rm -rf "$TMP"; exit 1; }

# ---------- 落盘 ----------
cp -f "$TMP/index.html" index.html
cp -f "$TMP/adapter.js" web/adapter.js
cp -f "$TMP/server.py" server.py
cp -f "$TMP/feed_public.json" static/feed_public.json
rm -rf "$TMP"
echo "DEPLOYED index.html $(wc -c < index.html) / web/adapter.js $(wc -c < web/adapter.js) / server.py $(wc -c < server.py) / static/feed_public.json $(wc -c < static/feed_public.json)"

echo "=== 重启会员站 ==="
systemctl restart kbh
sleep 6
systemctl is-active kbh || { echo "FAIL: kbh 没起来，请用备份 $BAK.* 回滚"; exit 1; }

echo "=== 本地自测 ==="
curl -s --max-time 10 http://127.0.0.1:8899/api/health | head -c 400; echo
echo "--- 匿名公域（应 ok:true，无 token）---"
curl -s --max-time 15 "http://127.0.0.1:8899/api/hotspot/public" | head -c 260; echo
echo "--- 匿名直接 pull（应仍 401，不放开）---"
curl -s --max-time 15 "http://127.0.0.1:8899/api/hotspot/sync/pull?since=0&limit=2" | head -c 200; echo
echo "--- contribute（应仍 503 DISABLED）---"
curl -s --max-time 15 -X POST -H "Content-Type: application/json" -d '{}' \
  "http://127.0.0.1:8899/api/hotspot/sync/contribute" | head -c 200; echo
echo "sha: $(sha256sum index.html | awk '{print $1}') | $(sha256sum web/adapter.js | awk '{print $1}') | $(sha256sum server.py | awk '{print $1}') | $(sha256sum static/feed_public.json | awk '{print $1}')"
echo "FIXF_DONE"
