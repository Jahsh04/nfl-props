"""Build site/data/app.json (stats + projections). Usage: python scripts/build.py [--cache DIR]"""
import bisect, datetime as dt, json, os, sys
from collections import defaultdict
from zoneinfo import ZoneInfo
from model import *

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = sys.argv[sys.argv.index("--cache")+1] if "--cache" in sys.argv else None
ET = ZoneInfo("America/New_York")
COLS = {"QB":["cmp","att","pass_yds","pass_td","int","car","rush_yds","td","fp"],
        "RB":["car","rush_yds","rush_td","tgt","rec","rec_yds","rec_td","td","fp"],
        "WR":["tgt","rec","rec_yds","rec_td","car","rush_yds","td","fp"],
        "K":["fgm","fga","xpm","kpts","fp"],"P":["punts","punt_yds","in20"],"DL":DEF,"LB":DEF,"DB":DEF}
COLS["TE"] = COLS["WR"]
YARDS = {"pass_yds","rush_yds","rec_yds","fp"}       # spread out smoothly, not in whole steps
NEIGH = 400

def kickoff(g):
    d = dt.datetime.fromisoformat(g["gameday"]+"T"+(g["gametime"] or "13:00"))
    return d.replace(tzinfo=ET).astimezone(dt.timezone.utc)

def starters(games):
    """(year, week, team) -> the quarterback who started. Upcoming games repeat the last starter."""
    return {(int(g["season"]),int(g["week"]),g[s+"_team"]): g.get(s+"_qb_id","") for g in games for s in ("home","away")}

def walk(years, seasons, pts, first, qb):
    """Replay past weeks: what the model would have said beforehand vs. what happened."""
    m, seen = Model(), defaultdict(list)
    for y in years:
        by = defaultdict(list)
        for g in seasons[y]: by[g["w"]].append(g)
        for w in sorted(by):
            if y >= first:
                for g in by[w]:
                    grp = GROUPS.get(g["pos"])
                    if grp == "QB" and qb.get((y,w,g["team"])) != g["id"]: continue   # judge quarterbacks on their starts
                    if len(m.past(g["id"],grp)) < (1 if grp == "QB" else 3): continue
                    for s in PROJECT.get(grp,()):
                        p = m.project(g["id"],grp,y,w,g["opp"],s,pts.get((y,w,g["team"])))
                        if p: seen[grp,s].append((p, g["v"][I[s]], y))
            m.add(by[w])
    for v in seen.values(): v.sort(key=lambda r: r[0])
    return m, seen

def spread(samples, p, stat):
    """How results actually fell in the past games with the closest projections.
    Yards: 21 evenly spaced percentiles. Counts: chance of more than 0, 1, 2, ..."""
    if len(samples) < 100: return None
    i = bisect.bisect_left(samples, (p,)); n = min(NEIGH, len(samples)//2)
    lo = max(0, min(i-n//2, len(samples)-n)); near = samples[lo:lo+n]
    if stat in YARDS:
        r = sorted(a/q*p for q,a,_ in near)
        return [round(r[min(n-1,int(k/20*(n-1)))],1) for k in range(21)]
    out, k = [], 0
    scale = p/(sum(q for q,_,_ in near)/n)         # nudge edges where neighbours sit to one side
    while k < 80:
        c = sum(a*scale > k+.5 for _,a,_ in near)/n
        if c < .01: break
        out.append(round(c,3)); k += 1
    return out or [0]

def middle(c, stat):
    """The 50/50 point, which is what a prop line tries to be. An average would sit too
    high, because a few huge games pull it up."""
    if stat in YARDS: return c[10]
    x, prev = -.5, 1.0
    for k, v in enumerate(c+[0]):
        if v < .5: return max(0, x+(prev-.5)/(prev-v))
        x, prev = k+.5, v

def main():
    now = dt.datetime.now(dt.timezone.utc)
    games = fetch("schedules/games.csv", CACHE)
    if not games: sys.exit("No schedule available; leaving the current site as it is.")
    latest = max(int(g["season"]) for g in games)
    seasons, roster, season = {}, [], None
    for y in range(latest, latest-3, -1):
        s, r = load_season(y, CACHE)
        if s and season is None: season = y
        if r and not roster and any(x["gsis_id"] for x in r): roster = r
        if s: seasons[y] = s
        if season and y == season-2: break
    if not season or len(seasons[season]) < 200: sys.exit("No player stats available; leaving the current site as it is.")
    years = sorted(y for y in seasons if y >= season-2); pts = implied(games); qb = starters(games)
    model, samples = walk(years, seasons, pts, first=max(years[0], season-1), qb=qb)

    upcoming = [g for g in games if g["result"] in ("","NA") and kickoff(g) > now-dt.timedelta(hours=5)]
    upcoming.sort(key=kickoff)
    nxt = {}
    for g in upcoming:
        for a,b,h in ((g["home_team"],g["away_team"],1),(g["away_team"],g["home_team"],0)):
            nxt.setdefault(a, {"y":int(g["season"]),"w":int(g["week"]),"opp":b,"home":h})
    slate = []
    if upcoming:
        y0, w0 = upcoming[0]["season"], upcoming[0]["week"]
        for g in upcoming:
            if (g["season"],g["week"]) != (y0,w0) and not any(nxt[t]["w"]==int(g["week"]) and nxt[t]["y"]==int(g["season"]) for t in (g["home_team"],g["away_team"])): continue
            if kickoff(g) > now+dt.timedelta(days=9) and (g["season"],g["week"]) != (y0,w0): continue
            k = (int(g["season"]),int(g["week"]))
            slate.append({"id":g["game_id"],"w":k[1],"type":g["game_type"],"at":kickoff(g).strftime("%Y-%m-%dT%H:%MZ"),
                "away":g["away_team"],"home":g["home_team"],"pa":pts.get(k+(g["away_team"],)),"ph":pts.get(k+(g["home_team"],)),
                "spread":float(g["spread_line"]) if g["spread_line"] not in("","NA") else None,
                "total":float(g["total_line"]) if g["total_line"] not in("","NA") else None,"tbd":not g["gametime"]})
    inj = {}
    if upcoming:
        for r in fetch(f"injuries/injuries_{upcoming[0]['season']}.csv", CACHE) or []:
            n = nxt.get(r["team"])
            if n and int(r["week"]) == n["w"]:
                inj[r["gsis_id"]] = [r["report_status"], r["report_primary_injury"] or r["practice_primary_injury"], r["practice_status"]]

    gid = {}
    for g in games:
        if int(g["season"]) == season:
            gid[int(g["week"]),g["home_team"]] = 1; gid[int(g["week"]),g["away_team"]] = 0
    logs = defaultdict(list)
    for g in seasons[season]: logs[g["id"]].append(g)
    people = {}
    for r in roster:
        if r["gsis_id"] and (r["status"] in ("ACT","RES","INA","EXE") or r["gsis_id"] in logs): people[r["gsis_id"]] = r
    names = {i: g[-1] for i,g in logs.items()}
    out = []
    for pid in set(people)|set(logs):
        r, last = people.get(pid), names.get(pid)
        gl = sorted(logs.get(pid,[]), key=lambda g:g["w"])
        pos = (gl[-1]["pos"] if gl else r["position"]) or (r or {}).get("position",""); grp = GROUPS.get(pos)
        cols = COLS.get(grp, [])
        st = r["status"] if r else "CUT"
        team = r["team"] if r else last["team"]
        rec = {"id":pid,"n":last["name"] if last else r["full_name"],"p":pos,"g":grp,"t":team,
               "j":(r or {}).get("jersey_number","").split(".")[0],"img":(r or {}).get("espn_id","").split(".")[0],"st":st,
               "log":[[g["w"],g["opp"],gid.get((g["w"],g["team"]),0)]+[g["v"][I[c]] for c in cols] for g in gl]}
        if pid in inj and any(inj[pid]): rec["inj"] = inj[pid]
        n = nxt.get(team); out_now = st in ("RES","CUT","RET") or inj.get(pid,[""])[0]=="Out"
        if n and not out_now and grp in PROJECT and len(model.past(pid,grp)) >= (1 if grp == "QB" else 2):
            pr = {}
            for s in PROJECT[grp]:
                v = model.project(pid,grp,n["y"],n["w"],n["opp"],s,pts.get((n["y"],n["w"],team)))
                sp = spread(samples[grp,s], v, s)
                if sp: pr[s] = {"v":round(v,2) if s in COUNT_TD else round(middle(sp,s),1),"c":sp}
                if s in pr: pr[s]["o"] = round(model.opp_factor(n["opp"],grp,n["y"],s),3)
            if pr: rec["pr"] = pr
            if pr and grp in ("RB","WR","TE"):
                b = model.role(pid, model.hist[pid])
                if b: rec["rc"] = 1 if b == model.p["role_up"] else -1     # playing time has clearly gone up or down
            if pr and grp == "QB" and qb.get((n["y"],n["w"],team)) == pid: rec["qb1"] = 1
        out.append(rec)
    out.sort(key=lambda p:p["n"])
    done = [g for g in games if int(g["season"])==season and g["result"] not in ("","NA")]
    have = {(g["w"],g["team"]) for g in seasons[season]}
    done = [g for g in done if (int(g["week"]),g["home_team"]) in have]
    lastg = max(done, key=kickoff)
    data = {"built":now.strftime("%Y-%m-%dT%H:%MZ"),"season":season,"through":{"w":int(lastg["week"]),"away":lastg["away_team"],"home":lastg["home_team"],"at":kickoff(lastg).strftime("%Y-%m-%dT%H:%MZ")},
            "cols":COLS,"slate":slate,"next":nxt,"players":out}
    os.makedirs(f"{ROOT}/site/data", exist_ok=True)
    json.dump(data, open(f"{ROOT}/site/data/app.json","w"), separators=(",",":"), allow_nan=False)
    print(f"{season}: {len(out)} players, {sum('pr' in p for p in out)} projected, {len(slate)} games ahead, stats through week {data['through']['w']}")
if __name__ == "__main__": main()
