"""Download the team logos nflverse hosts into site/logos. Missing ones fall back to a color."""
import os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "site", "logos")
TEAMS = "ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LA LAC LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS".split()
def one(t):
    for _ in range(3):
        try:
            with urllib.request.urlopen(f"https://raw.githubusercontent.com/nflverse/nflverse-pbp/master/squared_logos/{t}.png", timeout=20) as r: b = r.read()
            if b[:4] == b"\x89PNG":
                open(f"{OUT}/{t}.png", "wb").write(b); return True
        except OSError: pass
    return False
os.makedirs(OUT, exist_ok=True)
ok = list(ThreadPoolExecutor(8).map(one, TEAMS))
print(f"{sum(ok)} of 32 logos")
if not all(ok): print("::warning::Some team logos could not be downloaded.")
