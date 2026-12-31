"""Download see-through team logos into site/logos (T.png small, T-big.png; -d for dark backgrounds)."""
import os, urllib.request
from concurrent.futures import ThreadPoolExecutor
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "site", "logos")
TEAMS = "ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LA LAC LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS".split()
SLUG = {"LA":"lar","WAS":"wsh"}
def one(job):
    t, dark, size, name = job
    for _ in range(3):
        try:
            u = f"https://a.espncdn.com/combiner/i?img=/i/teamlogos/nfl/500{'-dark' if dark else ''}/{SLUG.get(t, t.lower())}.png&w={size}&h={size}"
            with urllib.request.urlopen(u, timeout=20) as r: b = r.read()
            if b[:4] == b"\x89PNG":
                open(f"{OUT}/{name}.png", "wb").write(b); return True
        except OSError: pass
    return False
os.makedirs(OUT, exist_ok=True)
jobs = [j for t in TEAMS for j in ((t,0,132,t),(t,1,132,t+"-d"),(t,1,500,t+"-big"))]
ok = list(ThreadPoolExecutor(8).map(one, jobs))
print(f"{sum(ok)} of {len(jobs)} logos")
if not all(ok): print("::warning::Some team logos could not be downloaded.")
