"""Walk forward through past seasons, comparing projections with what happened.
Usage: python scripts/backtest.py CACHE_DIR [--tune]"""
import itertools, sys
from model import *
cache = sys.argv[1]
S = {y: load_season(y, cache)[0] for y in (2024, 2025, 2026)}
G = fetch("schedules/games.csv", cache); pts = implied(G)
qb = {(int(g["season"]),int(g["week"]),g[s+"_team"]): g[s+"_qb_id"] for g in G for s in ("home","away")}
KEY = {"QB":["pass_yds","pass_td","cmp","rush_yds","fp"],"RB":["rush_yds","car","rec","rec_yds","td","fp"],
       "WR":["rec","rec_yds","td","fp"],"TE":["rec","rec_yds","td","fp"],"K":["kpts","fp"],"LB":["tkl"],"DB":["tkl"]}
def run(year, params=None, start=4):
    m = Model(params); m.add(sorted(S[year-1], key=lambda g:g["w"]))
    out = []
    for w in range(1, max(g["w"] for g in S[year])+1):
        wk = [g for g in S[year] if g["w"]==w]
        if w >= start:
            for g in wk:
                grp = GROUPS.get(g["pos"])
                if grp == "QB" and qb.get((year,w,g["team"])) != g["id"]: continue
                for s in KEY.get(grp, []):
                    cur = [v[I[s]] for yy,_,v in m.hist.get(g["id"],[]) if yy==year]
                    if len(cur) < 3: continue
                    avg = sum(cur)/len(cur); l3 = sum(cur[-3:])/3
                    if avg < {"pass_yds":120,"cmp":12,"rush_yds":8,"car":4,"rec":1.5,"rec_yds":15,"tkl":3,"fp":5}.get(s,.1): continue
                    p = m.project(g["id"], grp, year, w, g["opp"], s, pts.get((year,w,g["team"])))
                    if p is None: continue
                    out.append((grp, s, g["v"][I[s]], p, avg, l3))
        m.add(wk)
    return out
def mae(o, j):                       # each stat scaled by its season-average error, then averaged
    d = {}
    for r in o: d.setdefault((r[0],r[1]),[]).append((abs(r[2]-r[j])if r[1] not in("td","pass_td")else (r[2]-r[j])**2, abs(r[2]-r[4])if r[1] not in("td","pass_td")else (r[2]-r[4])**2))
    return {k: (sum(a for a,_ in v)/sum(b for _,b in v), len(v)) for k,v in d.items()}
if "--tune" in sys.argv:
    best = []
    for h,k,ow,env,ktd in itertools.product((3,5,9),(1,3),(.3,.6,1),(.35,.7),(2,4)):
        p = dict(half=h,k=k,opp_w=ow,env=env,opp_k=8,k_td=ktd); r = mae(run(2025,p),3)
        best.append((sum(a for a,_ in r.values())/len(r), p))
    best.sort(key=lambda x:x[0]); print(*best[:4], sep="\n")
    PARAMS.update(best[0][1])
for y in (2025, 2026):
    o = run(y); a, l = mae(o,3), mae(o,5)
    print(y, "error relative to plain season average (lower is better): model %.3f, last-3 average %.3f" % (sum(x for x,_ in a.values())/len(a), sum(x for x,_ in l.values())/len(l)))
    if y == 2026:
        for k in sorted(a): print("  ", k, "%.3f n=%d" % a[k], "bias %.2f" % (sum(r[3]-r[2] for r in o if (r[0],r[1])==k)/a[k][1]))
