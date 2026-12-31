"""Build site/data/lines.json: DraftKings and FanDuel player props from SportsGameOdds.

Needs SGO_API_KEY. Each game returned uses 1 of the free plan's 2,500 monthly objects.
Without a key, or if the service fails, the last published lines are kept (PREVIOUS_LINES_URL)."""
import datetime as dt, json, os, re, sys, unicodedata, urllib.error, urllib.parse, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = f"{ROOT}/site/data/lines.json"
BOOKS = {"draftkings":"dk","fanduel":"fd"}
STAT = {"passing_yards":"pass_yds","passing_touchdowns":"pass_td","passing_completions":"cmp","passing_attempts":"att",
        "passing_interceptions":"int","rushing_yards":"rush_yds","rushing_attempts":"car","receiving_receptions":"rec",
        "receiving_yards":"rec_yds","touchdowns":"td","fieldGoals_made":"fgm","extraPoints_kicksMade":"xpm","kicking_totalPoints":"kpts",
        "defense_combinedTackles":"tkl","defense_sacks":"sack","defense_interceptions":"dint"}
TEAM = {"JAC":"JAX","LAR":"LA","WSH":"WAS","ARZ":"ARI","BLT":"BAL","CLV":"CLE","HST":"HOU"}

def norm(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii","ignore").decode().lower()
    s = re.sub(r"\b(jr|sr|ii|iii|iv|v)\b\.?", "", s.replace(".","").replace("'",""))
    return re.sub(r"[^a-z]", "", s)

def short(s):
    """First initial + last surname, to pair "Cameron Ward" with "Cam Ward"."""
    w = [x for x in re.split(r"[\s-]+", re.sub(r"\b(jr|sr|ii|iii|iv|v)\b\.?", "", s.lower())) if norm(x)]
    return (norm(w[0])[:1], norm(w[-1])) if len(w) > 1 else None

def get(url, headers=None):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent":"nfl-props", **(headers or {})}), timeout=60) as r:
        return json.load(r)

def parse(events, players):
    """-> {player id: {stat: {book: [line, over price, under price]}}}"""
    by_team, by_name, by_short = {}, {}, {}
    for p in players:
        by_short.setdefault((short(p["n"]), p["t"]), []).append(p["id"])
        by_team[norm(p["n"]), p["t"]] = p["id"]; by_name.setdefault(norm(p["n"]), []).append(p["id"])
    out, missed = {}, set()
    for e in events:
        if (e.get("status") or {}).get("started"): continue
        abbr = {}
        for side in ("home","away"):
            t = (e.get("teams") or {}).get(side) or {}
            a = (t.get("names") or {}).get("short","")
            abbr[t.get("teamID")] = TEAM.get(a, a)
        start = (e.get("status") or {}).get("startsAt")
        info = e.get("players") or {}
        for o in (e.get("odds") or {}).values():
            stat, pid = STAT.get(o.get("statID")), o.get("playerID") or o.get("statEntityID")
            if not stat or pid not in info or o.get("periodID") != "game": continue
            kind, side = o.get("betTypeID"), o.get("sideID")
            if stat == "td":
                if (kind, side) not in (("yn","yes"),("ou","over")): continue
            elif kind != "ou" or side not in ("over","under"): continue
            who = info[pid]; nm = who.get("name") or f"{who.get('firstName','')} {who.get('lastName','')}"
            ids = by_name.get(norm(nm), [])
            me = by_team.get((norm(nm), abbr.get(who.get("teamID")))) or (ids[0] if len(ids)==1 else None)
            if not me:
                near = by_short.get((short(nm), abbr.get(who.get("teamID"))), [])
                me = near[0] if len(near) == 1 else None
            if not me: missed.add(nm); continue
            for book, b in (o.get("byBookmaker") or {}).items():
                if book not in BOOKS or not b.get("available", True): continue
                line = b.get("overUnder") if kind == "ou" else 0.5
                try: line = float(line)
                except (TypeError, ValueError): continue
                if stat == "td" and line != 0.5: continue
                out.setdefault(me,{})["at"] = start
                row = out[me].setdefault(stat,{}).setdefault(BOOKS[book],[line,None,None])
                if row[0] != line: continue
                row[2 if side=="under" else 1] = b.get("odds")
    return out, missed

def main():
    now = dt.datetime.now(dt.timezone.utc); key = os.environ.get("SGO_API_KEY","").strip()
    result = {"at":None,"lines":{}}
    prev = os.environ.get("PREVIOUS_LINES_URL")
    if prev:
        try: result = get(prev)
        except (OSError, ValueError): pass
    # Publishing code changes shouldn't use up the free plan, so reuse lines from the last 3 hours
    recent = result.get("at") and now - dt.datetime.strptime(result["at"], "%Y-%m-%dT%H:%MZ").replace(tzinfo=dt.timezone.utc) < dt.timedelta(hours=3)
    if recent and os.environ.get("GITHUB_EVENT_NAME") == "push": print(f"Lines from {result['at']} are recent, so they were kept.")
    elif key:
        try:
            q = {"leagueID":"NFL","oddsAvailable":"true","bookmakerID":",".join(BOOKS),"limit":25,
                 "startsAfter":now.strftime("%Y-%m-%dT%H:%M:%SZ"),"startsBefore":(now+dt.timedelta(days=7)).strftime("%Y-%m-%dT%H:%M:%SZ")}
            events, cur = [], None
            for _ in range(4):
                r = get("https://api.sportsgameodds.com/v2/events?"+urllib.parse.urlencode({**q, **({"cursor":cur} if cur else {})}), {"x-api-key":key})
                events += r.get("data") or []; cur = r.get("nextCursor")
                if not cur: break
            players = json.load(open(f"{ROOT}/site/data/app.json"))["players"]
            lines, missed = parse(events, players)
            result = {"at":now.strftime("%Y-%m-%dT%H:%MZ"),"lines":lines}
            print(f"{len(events)} games, lines for {len(lines)} players, {len(missed)} names not matched: {sorted(missed)[:15]}")
        except urllib.error.HTTPError as e:
            print(f"::warning::Prop lines not refreshed: the odds service answered {e.code}. Keeping the last ones.")
        except (OSError, ValueError) as e:
            print(f"::warning::Prop lines not refreshed ({type(e).__name__}). Keeping the last ones.")
    else: print("::notice::SGO_API_KEY is not set, so no new prop lines were fetched.")
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(result, open(OUT,"w"), separators=(",",":"))
if __name__ == "__main__": main()
