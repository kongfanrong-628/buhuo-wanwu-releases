#!/usr/bin/env bash
# 2026-12-03 第 13 批：修复热点分类与首图显示（胜元：「重复修改了多次，还是有问题」）
#
#   🔴 根因（不判据，是数据）：
#      上游 coverUrl 有 129/599 条是 http://，而 image_host_allowed 只放行 https
#      → fetch_image 立刻返回空 → probe_cover_size 0 秒全失败 → except BaseException
#      静默吞掉 → 56% 条目 coverW/H=0 → 分类退化成猜字数（长文/贴图互串）
#      + 显示层无宽高走固定 4:3 框裁图。
#      实测：同一批 http 地址升级 https 后 8/8 探测成功。
#
#   改动：
#     ① redfox_feed.fetch_image / feed_classify.probe_cover_size：http→https 升级，
#        失败带 diag 原因（不再静默）；批量工具输出成功率与失败分布。
#     ② feed_classify v4：2.35 主判据不变，新增「非 2.35 封面但正文≥800字→长文」补救。
#     ③ server.py：PUBLIC_INT 补 cover_w/cover_h（原来漏了，网页端拿不到真实比例）；
#        快照不再覆盖本地分类（否则同步一次就把新标签盖回旧的）。
#     ④ static/feed_public.json：按修正后的库存重导 599 条（全部带封面宽高）。
#     ⑤ index.html：feedFormOf 只读后端 form，删掉「用首图比例覆盖后端」的二次判定。
#
# 安全：备份 → 下载 → sha256 闸门 → 正负特征断言 → 替换 → 重启 → 接口自验。
set -u
cd /www/wwwroot/kbh/kbh-web || { echo "FAIL: 目录不存在"; exit 1; }

SRC_SHA="cf7dc80ccfd5264ebb6d61fb07dfe683d45a2687"
WANT_INDEX="bf2a0f8f8efa28b400883fc8b82387f6529b2276f142a47af1d4eac5b3c54e2e"
WANT_SERVER="7114022ce50c25a6026e9a2a30a3a01677118820a9c10e8a81ae23b66483b506"
WANT_PUBLIC="aefa48fcf845dd68184eb9f25b3e845db0ffc582758dbe8ea69d9d745bb24072"

TMP="/tmp/wf_form_$$"
mkdir -p "$TMP/static"
echo "[1/6] 下载（commit $SRC_SHA）"
ok=0
for B in \
  "https://gcore.jsdelivr.net/gh/kongfanrong-628/buhuo-wanwu-releases@$SRC_SHA/kbh/patch" \
  "https://testingcf.jsdelivr.net/gh/kongfanrong-628/buhuo-wanwu-releases@$SRC_SHA/kbh/patch" \
  "https://raw.githubusercontent.com/kongfanrong-628/buhuo-wanwu-releases/$SRC_SHA/kbh/patch" ; do
  echo "  试 $B"
  curl -fsSL --max-time 120 "$B/index.html" -o "$TMP/index.html" \
   && curl -fsSL --max-time 120 "$B/server.py" -o "$TMP/server.py" \
   && curl -fsSL --max-time 180 "$B/static/feed_public.json" -o "$TMP/static/feed_public.json" \
   && { ok=1; break; }
done
[ "$ok" = "1" ] || { echo "FAIL: 三个文件下载失败，线上未动"; rm -rf "$TMP"; exit 1; }

echo "[2/6] sha256 闸门"
for pair in "index.html:$WANT_INDEX" "server.py:$WANT_SERVER" "static/feed_public.json:$WANT_PUBLIC"; do
  F="${pair%%:*}"; W="${pair##*:}"
  G=$(sha256sum "$TMP/$F" 2>/dev/null | awk '{print $1}')
  if [ "$G" != "$W" ]; then
    echo "FAIL: $F sha 不符"; echo "  want $W"; echo "  got  $G"; echo "线上未动"; rm -rf "$TMP"; exit 1
  fi
  echo "  OK $F"
done

echo "[3/6] 正特征断言"
for K in "if(f==='article'||f==='sticker') return f;" ; do
  N=$(grep -c -F "$K" "$TMP/index.html" || true)
  [ "$N" -ge 1 ] || { echo "FAIL: index.html 缺 [$K]（前端未改为只读后端），线上未动"; rm -rf "$TMP"; exit 1; }
done
for K in '"cover_w", "cover_h"' 'form_confidence' ; do
  N=$(grep -c -F "$K" "$TMP/server.py" || true)
  [ "$N" -ge 1 ] || { echo "FAIL: server.py 缺 [$K]，线上未动"; rm -rf "$TMP"; exit 1; }
done
N=$(grep -c -F 'LONG_ARTICLE_RESCUE_WORDS' "$TMP/index.html" || true)
[ "$N" -ge 1 ] || { echo "FAIL: index.html 缺 LONG_ARTICLE_RESCUE_WORDS，线上未动"; rm -rf "$TMP"; exit 1; }

echo "[4/6] 负特征断言（旧比例硬判必须只剩兜底那 1 处，且 feedFormOf 不再覆盖后端）"
N=$(grep -o -F "_fr>=2.25&&_fr<=2.45" "$TMP/index.html" | wc -l)
[ "$N" -le 1 ] || { echo "FAIL: index.html 仍有 $N 处首图比例硬判（应≤1，仅兜底分支），线上未动"; rm -rf "$TMP"; exit 1; }
echo "  首图比例硬判剩余 $N 处（兜底用）"

echo "[5/6] 数据自检（条数 / 封面宽高覆盖 / 分类分布）"
"$( command -v python3 )" - "$TMP/static/feed_public.json" <<'PY' || { echo "FAIL: feed_public.json 自检不过，线上未动"; rm -rf "$TMP"; exit 1; }
import json,sys,collections
d=json.load(open(sys.argv[1],encoding='utf-8'))
items=d.get('items') or []
dist=collections.Counter(str(i.get('form') or '空') for i in items)
wh=sum(1 for i in items if i.get('cover_w'))
print('  条数',len(items),'form',dict(dist),'cover_w覆盖',wh)
if len(items)<590: print('  FAIL 条数过少'); sys.exit(1)
if wh < len(items)*0.99: print('  FAIL 封面宽高覆盖不足'); sys.exit(1)
if 'unknown' in dist: print('  FAIL 仍有 unknown'); sys.exit(1)
PY

echo "[6/6] 备份 → 替换 → 重启 → 自验"
BAK="bak_form_$(date | tr ' :' '__')"
cp -f index.html "$BAK.index.html" 2>/dev/null || true
cp -f server.py "$BAK.server.py" 2>/dev/null || true
[ -f static/feed_public.json ] && cp -f static/feed_public.json "$BAK.feed_public.json" || true
echo "  备份前缀 $BAK"

cp -f "$TMP/index.html" index.html
cp -f "$TMP/server.py" server.py
cp -f "$TMP/static/feed_public.json" static/feed_public.json
echo "  已替换"

systemctl restart kbh
sleep 4
echo "  服务状态:"
systemctl is-active kbh

echo "  /api/hotspot/public 自验:"
curl -s --noproxy '*' --max-time 30 "http://127.0.0.1:8899/api/hotspot/public" -o /tmp/_verify_pub.json -w '   HTTP:%{http_code} SIZE:%{size_download}\n'
python3 - /tmp/_verify_pub.json <<'PY' || true
import json,sys,collections
try:
    d=json.load(open(sys.argv[1],encoding='utf-8'))
except Exception as e:
    print('   解析失败',e); raise SystemExit
items=d.get('items') or []
print('   条数',len(items))
print('   form',dict(collections.Counter(str(i.get('form') or '空') for i in items)))
print('   有 cover_w',sum(1 for i in items if i.get('cover_w')),'/',len(items))
PY

echo "installed sha:"
sha256sum index.html server.py static/feed_public.json
echo "DONE_1203_FORM"
rm -rf "$TMP"
