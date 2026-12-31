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
