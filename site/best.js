"use strict";
// Best picks, how picks fit together, and whether a payout is worth it.
// Pick strength comes from the sportsbooks' prices. Our projection is only a second opinion, because its receiving numbers run under the books.
function fair(b) {                                    // chance of the over with the book's cut taken out
  const o = implied(b?.[1]), u = implied(b?.[2]);
  return o && u ? o / (o + u) : null;
}
function bookOver(p, s) {                             // {line, p}: DraftKings and FanDuel averaged when they agree on the line
  const b = bookLines(p, s), d = fair(b.dk), f = fair(b.fd);
  if (d != null && f != null && b.dk[0] === b.fd[0]) return {line: b.dk[0], p: (d + f) / 2, n: 2};
  return d != null ? {line: b.dk[0], p: d, n: 1} : f != null ? {line: b.fd[0], p: f, n: 1} : null;
}
function modelOver(pr, s, line) {                     // our own chance, leaving ties out because Sleeper removes them
  const over = chance(pr, s, line);
  if (SMOOTH.has(s) || line % 1) return over;
  const under = 1 - (line < 1 ? 1 : pr.c[line - 1] ?? 0.005);
  return over + under > 0 ? over / (over + under) : .5;
}
function overChance(p, s, line) {                     // best guess at any line: the books' chance, moved by our model when Sleeper's line differs
  const b = bookOver(p, s), pr = p.pr?.[s];
  if (b && b.line === line) return b.p;
  if (b && pr) return Math.min(.97, Math.max(.03, b.p + modelOver(pr, s, line) - modelOver(pr, s, b.line)));
  return pr ? modelOver(pr, s, line) : null;
}
const record = (v, line, side) => { const a = v.filter(x => x !== line); return [a.filter(x => side === "more" ? x > line : x < line).length, a.length]; };
const than = (side, line) => `${SIDE[side]} than ${line}`;
const doubt = p => { const [tag, note] = injury(p); return tag || (/^Did not/.test(note) ? "Missed practice" : /^Limited/.test(note) ? "Limited practice" : ""); };

function bestList() {
  const out = [];
  for (const id in L.lines) {
    const p = byId.get(id), g = p && gameOf(p.t); if (!g || Date.parse(g.at) <= Date.now() || ["Out", "Injured reserve", "Not on a team"].includes(injury(p)[0])) continue;
    for (const s in L.lines[id]) {
      if (s === "at" || !S[s]) continue;
      const b = bookOver(p, s); if (!b) continue;
      const pr = p.pr?.[s], m = mine(p, s), line = m != null && (pr || m === b.line) ? m : b.line, o = overChance(p, s, line), side = o >= .5 ? "more" : "less";   // chance, side and reason all belong to the line shown
      out.push({p, s, g, side, line, book: b.line, ch: Math.max(o, 1 - o), n: b.n, our: pr ? side === "more" ? modelOver(pr, s, line) : 1 - modelOver(pr, s, line) : null, agree: pr ? (modelOver(pr, s, line) >= .5) === (side === "more") : null});
    }
  }
  return out;
}
function reason({p, s, side, line, n}) {
  const v = form(p, s), [k, all] = record(v, line, side), [k5, n5] = record(v.slice(-5), line, side), o = (p.pr?.[s]?.o ?? 1) - 1, dir = side === "more" ? 1 : -1, W = side === "more" ? "Over" : "Under";
  if (all >= 4 && k / all >= .55) return `${W} ${line} in ${k} of ${all} games this season.`;
  if (n5 === 5 && k5 >= 4) return `${W} ${line} in ${k5} of the last 5 games.`;
  if (o * dir > .04) return `${abbr(D.next[p.t].opp)} usually gives up ${dir > 0 ? "more" : "less"} than most teams.`;
  return all >= 4 ? k / all < .5 ? `Only ${W.toLowerCase()} in ${k} of ${all} games, but the sportsbooks expect it.` : `${W} ${line} in ${k} of ${all} games this season.` : `${n > 1 ? "Both sportsbooks lean" : "The sportsbook leans"} this way.`;
}
const BF = () => ({stat: "all", sort: "best", fav: false, agree: false, ...store.get("bestf", {})});
let bestShown = 25;
function bestRow(x, picks) {
  const {p, s, side, line, book, agree, ch, our} = x, on = picks.some(k => k.id === p.id && k.s === s && k.side === side), pr = p.pr?.[s], d = doubt(p);
  const better = line !== book ? (line < book) === (side === "more") : null;
  return `<div class="bp" style="--pop:${pop(p.t)}"><a href="#p-${esc(p.id)}" data-open="${esc(p.id)}" data-st="${s}" data-sd="${side}">${logo(p.t)}<span><b>${esc(p.n)}</b><span class="what">${than(side, line)} ${esc(S[s][1])}</span></span><span class="ch"><strong>${pct(ch)}</strong>sportsbooks${our == null ? `<em>–</em>our app` : `<em class="${our >= .55 ? "good" : our <= .45 ? "bad" : ""}">${pct(our)}</em>our app`}</span></a>
    <div class="because"><span>${d ? `<em class="tag">${esc(d)}.</em> ` : ""}${esc(reason(x))} ${agree == null ? "He hasn't played enough for our app to give a chance." : agree ? `Our projection agrees (${fmt(pr.v, s)}).` : `Our projection leans the other way (${fmt(pr.v, s)}).`}${our != null && Math.abs(our - ch) >= .25 ? " We're far apart here, so check for news: sportsbooks often hear about injuries and new roles first." : ""}${better == null ? "" : ` Sleeper's line ${better ? "helps" : "hurts"} this pick. Sportsbooks have ${book}.`}</span><button data-add="${esc(p.id)}" data-st="${s}" data-sd="${side}" data-line="${line}" aria-pressed="${on}" aria-label="${on ? "Take off" : "Add"} ${esc(p.n)}, ${than(side, line)} ${esc(S[s][1])}">${on ? "✓" : "+"}</button></div></div>`;
}
const select = (key, val, opts, label) => `<label class="sel"><span>${label}</span><select data-set="${key}">${opts.map(([v, t]) => `<option value="${v}"${v === val ? " selected" : ""}>${t}</option>`).join("")}</select></label>`;
const toggleBtn = (key, on, t) => `<button class="tgl" data-flip="${key}" aria-pressed="${!!on}">${t}</button>`;
V.best = () => {
  const f = BF(), all = bestList(), fav = store.get("teams", []), picks = draft().picks;
  let h = `<h1>Best picks</h1>`;
  if (!all.length) return h + `<div class="card note"><b>No fresh lines right now</b>${D.slate.some(g => Date.parse(g.at) > Date.now()) ? "Sportsbooks may not have posted them yet. The app checks three times a day, so look again in a few hours." : "There are no games left to bet on right now."}<div class="row"><a class="btn go" href="#players">Look up a player</a></div></div>`;
  const stats = Object.keys(S).filter(s => all.some(x => x.s === s));
  if (!fav.length) f.fav = false; if (f.stat !== "all" && !stats.includes(f.stat)) f.stat = "all";   // never stay stuck on a filter that is no longer on screen
  let a = all.filter(x => (f.stat === "all" || x.s === f.stat) && (!f.fav || fav.includes(x.p.t)) && (!f.agree || x.agree));
  const by = {best: (x, y) => Math.round(y.ch * 100) - Math.round(x.ch * 100) || (y.our ?? 0) - (x.our ?? 0), both: (x, y) => Math.min(y.ch, y.our ?? 0) - Math.min(x.ch, x.our ?? 0), time: (x, y) => Date.parse(x.g.at) - Date.parse(y.g.at) || y.ch - x.ch, name: (x, y) => x.p.n.localeCompare(y.p.n) || y.ch - x.ch};
  a.sort(by[f.sort] || by.best);
  h += `<p class="dim">Strongest first, from DraftKings and FanDuel prices. ${L.at ? `Lines from ${when(L.at, {weekday: "short", hour: "numeric", minute: "2-digit"})}.` : ""}</p>
  <div class="chips"><button data-best="all" aria-pressed="${f.stat === "all"}">All</button>${stats.map(s => `<button data-best="${s}" aria-pressed="${f.stat === s}">${S[s][0]}</button>`).join("")}</div>
  <div class="tools">${select("bestf.sort", f.sort, [["best", "Strongest"], ["both", "Both agree most"], ["time", "Game time"], ["name", "Player name"]], "Sort")}${fav.length ? toggleBtn("bestf.fav", f.fav, "My teams") : ""}${toggleBtn("bestf.agree", f.agree, "App agrees")}</div>`;
  if (YARDS.has(f.stat)) h += `<p class="dim">Sportsbooks pick yardage lines that are close to a coin flip, so theirs all sit near 50%. That's normal. Our app's number shows where we see it differently.</p>`;
  if (!a.length) return h + `<p class="empty">Nothing matches. Turn off a filter to see more.</p>`;
  const show = a.slice(0, bestShown), list = x => `<div class="card">${x.map(y => bestRow(y, picks)).join("")}</div>`;
  if (f.sort === "best") { const good = show.filter(x => x.ch >= .58), rest = show.filter(x => x.ch < .58); h += (good.length ? `<h2>Looks good</h2>` + list(good) : "") + (rest.length ? `<h2>Closer to a coin flip</h2>` + list(rest) : ""); }
  else h += list(show);
  if (a.length > bestShown) h += `<button class="more" data-do="moreBest">Show more</button>`;
  return h + `<p class="dim">A 60% pick still misses 4 times in 10. Sleeper's line and payout can differ from these, so check them before you bet.</p>`;
};

// How two picks move together, from 2023 to 2026 games measured against each player's usual game. Labels only: never part of the chance.
function fits(picks) {
  const out = [], top = (t, g) => D.players_by_team[t].filter(p => p.g === g && p.pr?.rec_yds).sort((a, b) => b.pr.rec_yds.v - a.pr.rec_yds.v)[0]?.id;
  const last = k => k.n.split(" ").slice(1).join(" ") || k.n;
  picks.forEach((x, i) => picks.slice(i + 1).forEach(y => {
    const add = (is, t) => out.push([is, `${last(x)} and ${last(y)}`, t]);
    const [a, b] = byId.get(x.id)?.g === "QB" ? [x, y] : [y, x], ga = byId.get(a.id)?.g, gb = byId.get(b.id)?.g, same = a.side === b.side, both = same && a.side === "more";
    if (ga === "QB" && a.s === "pass_yds") {
      if (a.t === b.t && b.s === "rec_yds" && (gb === "WR" || gb === "TE") && top(b.t, gb) === b.id) same ? add("helps", "When the quarterback has a big day, his top target usually does too.") : add("hurts", "These usually go up or down together, so picking opposite ways works against you.");
      else if (a.t === b.t && gb === "RB" && b.s === "rush_yds" && both) add("hurts", "A little. More passing usually means less running.");
      else if (gb === "QB" && b.s === "pass_yds" && a.opp === b.t && both) add("helps", "A little. When one team throws a lot, the other often has to as well.");
    } else if (a.t === b.t && ga === "WR" && gb === "WR" && a.s === "rec_yds" && b.s === "rec_yds") add("no link", "Two receivers on one team don't really affect each other.");
  }));
  return out;
}
function odds(picks) {                                // [chance of 0 hits, 1 hit, …], or the players we can't rate
  const ch = picks.map(k => { const p = byId.get(k.id), o = p && typeof k.line === "number" ? overChance(p, k.s, k.line) : null; return o == null ? null : k.side === "more" ? o : 1 - o; });
  let d = [1]; for (const c of ch) if (c != null) d = [...d, 0].map((x, i) => x * (1 - c) + (d[i - 1] || 0) * c);
  return {ch, d, bad: picks.filter((k, i) => ch[i] == null)};
}
const small = x => x < .01 ? "under 1%" : Math.round(x * 100) + "%";
function worth(d) {                                   // the "is it worth it" box in the builder
  const n = d.picks.length, put = num(d.put), pays = num(d.top), flex = d.mode === "flex" && n > 2; if (n < 2) return "";
  const {d: dist, bad} = odds(d.picks); let h = "";
  if (bad.length) h = `<p class="say">We can't work out a chance for ${esc(bad.map(k => k.n).join(" and "))}, so there's no estimate for this entry.</p>`;
  else {
    const all = dist[n], verdict = (got, x) => { const r = put > 0 ? x / put : 2; return r >= 1.05 ? ["good", "Looks worth it"] : r >= .95 ? ["even", "About even"] : ["bad", "Not worth it at this payout"]; };
    if (!flex) {
      const need = put > 0 && pays ? put / pays : null, v = need ? verdict(all, all * pays) : null;
      h = `<div class="odds"><div><strong>${small(all)}</strong>Chance all ${n} hit</div><div><strong>${need ? small(need) : "–"}</strong>Needed to break even</div></div>` +
        (v ? `<p class="verdict ${v[0]}">${v[1]}</p><p class="dim">${v[0] === "good" ? "Over many entries like this, you'd come out ahead if the estimate is right." : `Sleeper would need to pay about ${money(Math.ceil(put / all))} for this to be a fair bet.`}</p>` : `<p class="dim">Type what you put in and what Sleeper pays to see if it's worth it.</p>`);
    } else {
      const m = [pays, num(d.m1), num(d.m2)].slice(0, misses("flex", n) + 1), full = put > 0 && m.every(x => x != null), ev = full ? m.reduce((t, x, i) => t + x * dist[n - i], 0) : 0, v = full ? verdict(0, ev) : null;
      h = `<div class="odds">${m.map((_, i) => `<div><strong>${small(dist[n - i])}</strong>${i ? `${i} miss${i > 1 ? "es" : ""}` : `All ${n} hit`}</div>`).join("")}<div><strong>${small(dist.slice(0, n - m.length + 1).reduce((a, b) => a + b, 0))}</strong>Pays nothing</div></div>` +
        (v ? `<p class="verdict ${v[0]}">${v[1]}</p>` : `<p class="dim">Type every payout above to see if it's worth it.</p>`);
    }
    h += `<p class="dim">This is an estimate that treats each pick as separate.</p>`;
  }
  const b = store.get("budget", null), over = b != null && put != null ? spent() + put - b : 0;
  if (over > 0) h += `<p class="verdict bad">This goes ${money(over)} over your weekly budget</p>`;
  return h;
}

function setPath(path, v) { const [k, f] = path.split("."); store.set(k, {...store.get(k, {}), [f]: v}); }
document.addEventListener("click", e => {
  if (!D) return;
  const a = e.target.closest("a[data-open]"); if (a) { stat[a.dataset.open] = a.dataset.st; sideOf[a.dataset.open + a.dataset.st] = a.dataset.sd; return; }
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  if (d.best) keep(() => { setPath("bestf.stat", d.best); bestShown = 25; });
  else if (d.add) keep(() => togglePick(byId.get(d.add), d.st, d.sd, +d.line));
  else if (d.flip) keep(() => { const [k, f] = d.flip.split("."); setPath(d.flip, !store.get(k, {})[f]); });
  else if (d.do === "moreBest") keep(() => { bestShown += 40; });
});
document.addEventListener("change", e => { if (e.target.dataset?.set) { const t = e.target; keep(() => setPath(t.dataset.set, t.value)); } });
