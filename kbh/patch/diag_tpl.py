import os, json
ROOT = "/www/wwwroot/kbh/kbh-web"
base = os.path.join(ROOT, "模板", "贴图")
print("BASE_EXISTS", os.path.isdir(base))
d = json.load(open(os.path.join(ROOT, "static", "data", "templates.json"), encoding="utf-8"))
first = d.get("first", [])
print("FIRST_COUNT", len(first))
for t in first[:3]:
    rel = t.get("file", "")
    f = os.path.join(base, *rel.split("/"))
    print("REL", repr(rel), "ISFILE", os.path.isfile(f), "PATH", repr(f))
# 列出首图下第一层
p1 = os.path.join(base, "首图")
if os.path.isdir(p1):
    print("首图_SUBDIRS", os.listdir(p1)[:8])
    for sub in os.listdir(p1)[:2]:
        p2 = os.path.join(p1, sub)
        if os.path.isdir(p2):
            print("  SUB", repr(sub), "FILES", os.listdir(p2)[:3])
