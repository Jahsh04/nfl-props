"""Stats loading and the projection model. Standard library only."""
import csv, io, math, os, statistics, urllib.request, urllib.error
from collections import defaultdict

BASE = "https://github.com/nflverse/nflverse-data/releases/download"
OFF = ["pass_yds","pass_td","cmp","att","int","rush_yds","car","rush_td","rec","rec_yds","tgt","rec_td"]
DEF = ["tkl","sack","dint","pd"]
KICK = ["fgm","fga","xpm","kpts"]
PUNT = ["punts","punt_yds","in20"]
STATS = OFF + DEF + KICK + PUNT + ["td","fp"]     # td = rushing + receiving + return TDs, fp = fantasy points
I = {s: i for i, s in enumerate(STATS)}
GROUPS = {"QB":"QB","RB":"RB","FB":"RB","HB":"RB","WR":"WR","TE":"TE","K":"K","P":"P",
          **{p:"DL" for p in ("DE","DT","NT","DL","EDGE")},
          **{p:"LB" for p in ("LB","OLB","ILB","MLB")},
          **{p:"DB" for p in ("CB","S","SAF","FS","SS","DB")}}
PROJECT = {"QB":["pass_yds","pass_td","cmp","att","int","rush_yds","car","td","fp"],
           "RB":["rush_yds","car","rec","rec_yds","tgt","td","fp"],
           "WR":["rec","rec_yds","tgt","td","fp"], "TE":["rec","rec_yds","tgt","td","fp"],
           "K":["fgm","xpm","kpts","fp"],
           "DL":["tkl","sack"], "LB":["tkl","sack"], "DB":["tkl","pd","dint"]}
COUNT_TD = {"td","pass_td","int","sack","dint"}   # rare events

# Chosen by scripts/backtest.py on the 2025 season, then checked on 2026.
PARAMS = {"half":5.0, "gap":0.35, "k":3.0, "k_td":4.0, "opp_k":8.0, "opp_w":0.6, "env":0.35, "qb_prior":2.0, "qb_prior_run":1.0, "role_up":0.4, "role_down":0.6}
QB_MIN_ATT = 10      # fewer throws than this is a relief appearance or an early exit, which says nothing about a start
QB_THROW = {"pass_yds","pass_td","cmp","att","int"}

def fetch(path, cache=None):
    if cache:
        p = os.path.join(cache, os.path.basename(path))
        if os.path.exists(p):
            return list(csv.DictReader(open(p, encoding="utf-8")))
    for attempt in range(3):
        try:
            with urllib.request.urlopen(f"{BASE}/{path}", timeout=90) as r:
                return list(csv.DictReader(io.StringIO(r.read().decode("utf-8"))))
        except urllib.error.HTTPError as e:
            if e.code == 404: return []
            if attempt == 2: raise
        except OSError:
            if attempt == 2: raise

def num(x):
    try: return float(x)
    except (TypeError, ValueError): return 0.0

def fantasy(g):
    """Sleeper's own scoring, full point per catch: support.sleeper.com article 6262990."""
    far = g("fg_made_40_49") + 2*(g("fg_made_50_59")+g("fg_made_60_"))          # 4 points from 40-49 yards, 5 from 50+
    return round(.04*g("passing_yards") + 4*g("passing_tds") - g("passing_interceptions") + .1*(g("rushing_yards")+g("receiving_yards")) + g("receptions")
        + 6*(g("rushing_tds")+g("receiving_tds")+g("special_teams_tds")+g("fumble_recovery_tds"))
        + 2*(g("passing_2pt_conversions")+g("rushing_2pt_conversions")+g("receiving_2pt_conversions")) - 2*g("fumbles_lost_total")
        + 3*g("fg_made") + far - g("fg_missed") - g("fg_blocked") + g("pat_made") - g("pat_missed") - g("pat_blocked"), 2)

def line(r):
    g = lambda k: num(r.get(k))
    v = [g("passing_yards"),g("passing_tds"),g("completions"),g("attempts"),g("passing_interceptions"),
         g("rushing_yards"),g("carries"),g("rushing_tds"),g("receptions"),g("receiving_yards"),g("targets"),g("receiving_tds"),
         g("def_tackles_solo")+g("def_tackles_with_assist")+g("def_tackle_assists"),g("def_sacks"),g("def_interceptions"),g("def_pass_defended"),
         g("fg_made"),g("fg_att"),g("pat_made"),3*g("fg_made")+g("pat_made"),
         g("pt_att"),g("pt_yards"),g("pt_inside_20"),
         g("rushing_tds")+g("receiving_tds")+g("special_teams_tds"), fantasy(g)]
    return [int(x) if x == int(x) else x for x in v]

def load_season(year, cache=None):
    """Every game a player took part in, including games with no stats (from snap counts)."""
    rows = fetch(f"stats_player/stats_player_week_{year}.csv", cache)
    roster = fetch(f"rosters/roster_{year}.csv", cache)
    snaps = fetch(f"snap_counts/snap_counts_{year}.csv", cache)
    out, seen = [], set()
    for r in rows:
        if not r["player_id"]: continue
        out.append({"id":r["player_id"],"name":r["player_display_name"],"pos":r["position"],"y":year,"w":int(r["week"]),
                    "team":r["team"],"opp":r["opponent_team"],"v":line(r)})
        seen.add((r["player_id"], int(r["week"])))
    ids = {r["pfr_id"]: r for r in roster if r.get("pfr_id") and r.get("gsis_id")}
    weeks = {g["w"] for g in out}
    share = {(ids[s["pfr_player_id"]]["gsis_id"], int(s["week"])): num(s["offense_pct"]) for s in snaps if s["pfr_player_id"] in ids}
    for s in snaps:
        r = ids.get(s["pfr_player_id"])
        if not r or int(s["week"]) not in weeks or (r["gsis_id"], int(s["week"])) in seen: continue
        if num(s["offense_snaps"]) + num(s["defense_snaps"]) < 1: continue
        seen.add((r["gsis_id"], int(s["week"])))
        out.append({"id":r["gsis_id"],"name":r["full_name"],"pos":r["position"],"y":year,"w":int(s["week"]),
                    "team":s["team"],"opp":s["opponent"],"v":[0]*len(STATS)})
    for g in out: g["sp"] = share.get((g["id"], g["w"]))   # share of his team's offensive plays
    return out, roster

def implied(games):
    """(year, week, team) -> points the betting market expects the team to score."""
    d = {}
    for g in games:
        if g["spread_line"] in ("","NA") or g["total_line"] in ("","NA"): continue
        t, s = float(g["total_line"]), float(g["spread_line"])
        k = (int(g["season"]), int(g["week"]))
        d[k+(g["home_team"],)] = (t+s)/2
        d[k+(g["away_team"],)] = (t-s)/2
    return d

class Model:
    """Uses only games fed to add(), so a backtest can walk forward week by week."""
    def __init__(self, params=None):
        self.p = {**PARAMS, **(params or {})}
        self.hist = defaultdict(list)                      # player -> [(year, week, values)]
        self.pos_sum = defaultdict(lambda:[0.0]*len(STATS)); self.pos_n = defaultdict(int)
        self.allowed = defaultdict(lambda:[0.0]*len(STATS)) # (defence, group, year) -> totals
        self.dgames = defaultdict(set); self.lg = defaultdict(lambda:[0.0]*len(STATS)); self.lgames = defaultdict(set)
        self.share = {}                                    # (player, year, week) -> snap share
        self.qb_games = []                                  # recent games by quarterbacks in a real role
    def add(self, games):
        for g in games:
            grp = GROUPS.get(g["pos"])
            self.hist[g["id"]].append((g["y"], g["w"], g["v"]))
            if g.get("sp") is not None: self.share[g["id"],g["y"],g["w"]] = g["sp"]
            if not grp: continue
            if grp == "QB" and g["v"][I["att"]] >= QB_MIN_ATT: self.qb_games.append(g["v"])
            a, l, s = self.allowed[g["opp"],grp,g["y"]], self.lg[grp,g["y"]], self.pos_sum[grp]
            for i, x in enumerate(g["v"]): a[i]+=x; l[i]+=x; s[i]+=x
            self.pos_n[grp]+=1
            self.dgames[g["opp"],g["y"]].add(g["w"]); self.lgames[g["y"]].add((g["opp"],g["w"]))
    def opp_factor(self, opp, grp, y, stat):
        n, ln = len(self.dgames[opp,y]), len(self.lgames[y])
        avg = self.lg[grp,y][I[stat]]/ln if ln else 0
        if not n or avg <= 0: return 1.0
        k = self.p["opp_k"]
        r = (self.allowed[opp,grp,y][I[stat]] + k*avg)/(n+k)/avg
        return max(r, .05)**self.p["opp_w"]       # a negative yardage total would break the power
    def past(self, pid, grp):
        """Games that say something about the next one. Quarterbacks are projected as the starter."""
        h = self.hist.get(pid, [])
        return [g for g in h if g[2][I["att"]] >= QB_MIN_ATT] if grp == "QB" else h
    def role(self, pid, h):
        """How far to lean on the last two games, when a runner or catcher's playing time has clearly changed."""
        if len(h) < 5: return 0
        sh = [self.share.get((pid,y,w)) for y,w,_ in h[-8:]]
        if None in sh: return 0
        old, new = statistics.median(sh[:-2]), sh[-2:]
        if min(new) >= max(.3, 1.5*old): return self.p["role_up"]
        return self.p["role_down"] if old >= .3 and max(new) <= .6*old else 0
    def project(self, pid, grp, y, w, opp, stat, pts=None):
        h = self.past(pid, grp)
        if not h: return None
        if stat == "fp" and grp != "K":             # adding up the separate projections tested better than projecting the total
            q = lambda s: self.project(pid, grp, y, w, opp, s, pts)
            m = .1*(q("rush_yds")+q("rec_yds")) + q("rec") + 6*q("td")
            return m + (.04*q("pass_yds")+4*q("pass_td")-q("int") if grp == "QB" else 0)
        i, p = I[stat], self.p
        num_, den, last = 0.0, 0.0, None
        for n, (gy, gw, v) in enumerate(reversed(h)):
            wt = 0.5**(n/p["half"]) * p["gap"]**(y-gy)
            num_ += wt*v[i]; den += wt
        # Pull small samples toward a steadier number: the position average for rare
        # touchdown-type events, the player's own long-run average for volume and yards.
        if stat in COUNT_TD:
            base, k = self.pos_sum[grp][i]/max(1,self.pos_n[grp]), p["k_td"]
        else:
            ws = [p["gap"]**(y-gy) for gy,_,_ in h]
            base, k = sum(a*v[i] for a,(_,_,v) in zip(ws,h))/sum(ws), p["k"]
        m = (num_ + k*base)/(den + k)
        if grp == "QB" and stat != "td":            # a few starts say little, so lean on a typical starter until there are more
            have, q, recent = sum(p["gap"]**(y-gy) for gy,_,_ in h), p["qb_prior" if stat in QB_THROW else "qb_prior_run"], self.qb_games[-400:]
            m = (m*have + q*sum(v[i] for v in recent)/len(recent))/(have + q)
        if grp in ("RB","WR","TE") and stat != "td":
            b = self.role(pid, h)
            if b: m += b*((h[-1][2][i]+h[-2][2][i])/2 - m)
        m *= self.opp_factor(opp, grp, y, stat)
        if pts and stat in ("td","pass_td","pass_yds","rec_yds","kpts","xpm","fp"):
            m *= (pts/22.5)**(p["env"]*(2 if stat in("td","pass_td","xpm") else .5))
        return max(m, 0.0)
