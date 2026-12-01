#!/bin/bash
# 2026-12-01 夜 · 网页端第 7 批（对应胜元 23:54 三条反馈）
#   ① 长文板块统计口径统一（全部=可见长文集，贴图单独提示）+ 新增赛道分类条
#   ② 公域视图改为「随包基线 ∪ 云端快照」，客户端历史 483 条恒在
#   ③ 服务端 build 升到 2026-12-01-history-merge
# 说明：红狐 Key 不在本脚本内（密钥不进版本库），单独一条命令落 _redfox.key
# 用法：curl -fsSL <本脚本 URL> | bash
set -u
SRC_SHA="3c52673"
ROOT="/www/wwwroot/kbh/kbh-web"
WANT_INDEX="9b287980b2e0d21cfe9c9a98a795abc84eb1581cfa8ad8f60012d75fc3df6916"
WANT_ADAPTER="f84f1162348462edf47b3ff654a87fa02ff701076be595f7a3946a80545e5c7a"
WANT_SERVER="c9192b3a069f3574e5079989f2771a70ac58012aeddc8d91c55e89bbe1dc589b"
WANT_PUBLIC="f153d72f19b7595b75ffde95c99a317c2af3986c4c79d44958957c769109702d"
TMP="/tmp/wf_fixg_$$"
mkdir -p "$TMP" || { echo "FAIL: 无法创建 $TMP"; exit 1; }

cd "$ROOT" || { echo "FAIL: $ROOT 不存在"; exit 1; }
for F in index.html web/adapter.js server.py; do
  [ -f "$F" ] || { echo "FAIL: 缺 $F"; exit 1; }
done
mkdir -p static

BAK="bak_fixg_$(date | tr ' :' '__')"
cp -a index.html "$BAK.index.html"
cp -a web/adapter.js "$BAK.adapter.js"
cp -a server.py "$BAK.server.py"
[ -f static/feed_public.json ] && cp -a static/feed_public.json "$BAK.feed_public.json"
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
     && curl -fsSL --max-time 90 --connect-timeout 8 -o "$TMP/server.py" "$B/server.py" 2>/dev/null \
     && curl -fsSL --max-time 90 --connect-timeout 8 -o "$TMP/feed_public.json" "$B/static/feed_public.json" 2>/dev/null ; then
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
for K in 'function pvRenderTracks' "data-pv-act=\"track\"" '_pvTrack' \
         'if(_pvTrack=='"'"'__none__'"'"')' '另有 ' ; do
  N=$(grep -c -F "$K" "$TMP/index.html" || true)
  if [ "$N" -lt 1 ]; then echo "FAIL: index.html 缺特征 [$K]，线上未动"; rm -rf "$TMP"; exit 1; fi
done
for K in 'function pullPublic()' '_HOTSPOT_CACHE.auth === auth' "r.source || '公域同步'"; do
  N=$(grep -c -F "$K" "$TMP/adapter.js" || true)
  if [ "$N" -lt 1 ]; then echo "FAIL: adapter.js 缺特征 [$K]，线上未动"; rm -rf "$TMP"; exit 1; fi
done
for K in 'BUILD_ID = "2026-12-01-history-merge"' 'PUBLIC_MAX_ITEMS = 2000' \
         '"from": ("baseline+snapshot" if ver else "baseline")' '公域历史'; do
  N=$(grep -c -F "$K" "$TMP/server.py" || true)
  if [ "$N" -lt 1 ]; then echo "FAIL: server.py 缺特征 [$K]，线上未动"; rm -rf "$TMP"; exit 1; fi
done

# ---------- 负特征（必须为 0）----------
for K in 'const cA=base.length' '_h10Items=runtime.length' 'if (!tok) return Promise.resolve([])' \
         '"service_role"' 'CONTRIB_ENABLED = True' ; do
  N=$(grep -c -F "$K" "$TMP/index.html" "$TMP/adapter.js" "$TMP/server.py" 2>/dev/null | awk -F: '{s+=$NF} END{print s+0}')
  if [ "$N" != "0" ]; then echo "FAIL: 旧/危险特征仍存在 [$K] x$N，线上未动"; rm -rf "$TMP"; exit 1; fi
done

# ---------- 语法闸 ----------
python3 -m py_compile "$TMP/server.py" || { echo "FAIL: server.py 语法错误，线上未动"; rm -rf "$TMP"; exit 1; }
rm -rf "$TMP/__pycache__"
python3 -c "
import json,sys
d=json.load(open('$TMP/feed_public.json',encoding='utf-8'))
its=d.get('items') or []
n=len(its)
dates=sorted({str(x.get('data_date') or '') for x in its})
print('baseline rows',n,'dates',len(dates))
sys.exit(0 if n>=400 and len(dates)>=6 else 1)
" || { echo "FAIL: feed_public.json 历史基线不达标"; rm -rf "$TMP"; exit 1; }

cp -f "$TMP/index.html" index.html
cp -f "$TMP/adapter.js" web/adapter.js
cp -f "$TMP/server.py" server.py
cp -f "$TMP/feed_public.json" static/feed_public.json
rm -rf "$TMP"
echo "DEPLOYED index.html $(wc -c < index.html) / web/adapter.js $(wc -c < web/adapter.js) / server.py $(wc -c < server.py) / static/feed_public.json $(wc -c < static/feed_public.json)"

systemctl restart kbh
sleep 6
systemctl is-active kbh || { echo "FAIL: kbh 没起来，请用备份 $BAK.* 回滚"; exit 1; }

echo "=== 本地自测 ==="
curl -s --max-time 10 http://127.0.0.1:8899/api/health | head -c 400; echo
echo "--- 匿名公域（应为 baseline+snapshot，400+ 条）---"
curl -s --max-time 20 "http://127.0.0.1:8899/api/hotspot/public" | head -c 220; echo
echo "--- redfox key 是否存在（true 才算抓取可用）---"
curl -s --max-time 10 http://127.0.0.1:8899/api/health | grep -o '"redfox": *[a-z]*'
echo "sha: $(sha256sum index.html | awk '{print $1}') | $(sha256sum web/adapter.js | awk '{print $1}') | $(sha256sum server.py | awk '{print $1}') | $(sha256sum static/feed_public.json | awk '{print $1}')"
echo "FIXG_DONE"
