"""Stop a bad refresh from replacing a good site."""
import json, os
D = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "site", "data")
a = json.load(open(f"{D}/app.json")); l = json.load(open(f"{D}/lines.json"))
P = {p["id"]: p for p in a["players"]}
assert len(P) == len(a["players"]) > 1000, "too few players"
assert sum(len(p["log"]) for p in P.values()) > 200, "too few games"
for p in P.values():
    n = 3 + len(a["cols"].get(p["g"], []))
    assert all(len(g) == n for g in p["log"]), p["n"]
    for s, v in p.get("pr", {}).items():
        assert 0 <= v["v"] < 700 and v["c"], (p["n"], s)
assert isinstance(l["lines"], dict)
print("ok")

# How the projections sit against the books: near 1.00 and near 50% means no built-in tilt.
import statistics
by = {}
for i, l1 in l["lines"].items():
    for s, b in l1.items():
        v = P.get(i, {}).get("pr", {}).get(s)
        if s != "at" and v and s not in ("td","pass_td","int","sack","dint"):
            ln = (b.get("dk") or b.get("fd"))[0]
            if ln: by.setdefault(s, []).append(v["v"]/ln)
for s, r in sorted(by.items()):
    print(f"{s}: {len(r)} lines, projection/line median {statistics.median(r):.2f}, above the line {sum(x > 1 for x in r)/len(r):.0%}")
none = [P[i]["n"] for i in l["lines"] if i in P and "pr" not in P[i]]
print(f"{len(none)} players have a line but no projection: {sorted(none)[:12]}")
if os.environ.get("PRINT_LINES"):   # manual runs only: the lines as one compressed log row, for testing pages against real ones
    import base64, zlib
    print("LINES64 " + base64.b64encode(zlib.compress(open(f"{D}/lines.json","rb").read(), 9)).decode())
