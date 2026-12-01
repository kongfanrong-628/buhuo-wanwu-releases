#!/bin/bash
# 2026-12-02 第 9 批：① 对外文案清除「红狐」字眼 ② 空榜自动回退日期 + 失败留痕
#   ① 可见文案全部改成「数据通道 / 上游榜单 / 原文」，注释保留（用户看不到）
#   ② 上游 code=3203（该日期无数据）→ 不再当失败：服务端回 empty + 友好提示 + 退分；
#      前端自动往更早日期回退（最多 3 天，空榜上游不收费），全空才提示试过哪几天
#   ③ REDFOX_FAIL / REDFOX_CHARGE_FAIL 写 stderr，抓取失败在服务端可查
# 用法：curl -fsSL <本脚本 URL> | bash
set -u
SRC_SHA="f755bd2"
ROOT="/www/wwwroot/kbh/kbh-web"
WANT_INDEX="87c424bc11412dae8e348c5dab898f456c038d9f5c105de55e97149dfa7a1e7a"
WANT_ADAPTER="ede8640918f0499836755e2fa00e2c6ca7c1d724af29bc25cc7808f4b2bbf71b"
WANT_SERVER="106bd22a169ed6305578e7580cfb82d705c15899d628b6b458df3dd905be4dd9"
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

# ---------- 负特征：可见文案里不得再出现「红狐」----------
# 只查会被渲染出来的片段（按钮/标题/toast/confirm/hint 等），注释不计。
N=$(grep -n "红狐" "$TMP/index.html" | grep -vE ":\s*(//|/\*|\*)" | grep -vE "红狐上游不返回|红狐没抓到正文|红狐榜单约三成|唯一能拿到真图的通道是红狐" | wc -l)
[ "$N" = "0" ] || { echo "FAIL: index.html 仍有可见「红狐」文案 x$N"; grep -n "红狐" "$TMP/index.html" | grep -vE ":\s*(//|/\*|\*)" | head -5; rm -rf "$TMP"; exit 1; }
N=$(grep -n "红狐" "$TMP/adapter.js" | grep -vE ":\s*(//|/\*|\*)" | grep -v "拿红狐原始 data" | grep -v "不做站内红狐抓取" | wc -l)
[ "$N" = "0" ] || { echo "FAIL: adapter.js 仍有可见「红狐」文案 x$N"; rm -rf "$TMP"; exit 1; }
N=$(grep -c '红狐' "$TMP/server.py" || true)
# server.py 里红狐只应出现在注释与内部函数名说明中；对外 message 不得含
N=$(python3 - "$TMP/server.py" <<'PY'
import io,sys,re
s=io.open(sys.argv[1],encoding='utf-8').read()
bad=[]
for m in re.finditer(r'"[^"\n]*红狐[^"\n]*"', s):
    t=m.group(0)
    # 允许出现在 docstring/注释引号内的情况无法区分，这里只看是否像对外 message
    if any(k in t for k in ('没响应','返回了错误','余额的硬闸','没给图','详情里也')):
        bad.append(t)
print(len(bad))
PY
)
[ "$N" = "0" ] || { echo "FAIL: server.py 仍有对外 message 含「红狐」x$N"; rm -rf "$TMP"; exit 1; }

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
