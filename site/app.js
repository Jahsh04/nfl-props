"use strict";
const TEAMS = {ARI:["Arizona Cardinals","#97233f"],ATL:["Atlanta Falcons","#a71930"],BAL:["Baltimore Ravens","#241773"],BUF:["Buffalo Bills","#00338d"],CAR:["Carolina Panthers","#00699b"],CHI:["Chicago Bears","#0b162a"],CIN:["Cincinnati Bengals","#c33a0c"],CLE:["Cleveland Browns","#4a2a12"],DAL:["Dallas Cowboys","#003594"],DEN:["Denver Broncos","#c03c0a"],DET:["Detroit Lions","#0069a6"],GB:["Green Bay Packers","#203731"],HOU:["Houston Texans","#03202f"],IND:["Indianapolis Colts","#002c5f"],JAX:["Jacksonville Jaguars","#00606f"],KC:["Kansas City Chiefs","#c4122f"],LA:["Los Angeles Rams","#003594"],LAC:["Los Angeles Chargers","#0068a8"],LV:["Las Vegas Raiders","#1c1c1c"],MIA:["Miami Dolphins","#00727a"],MIN:["Minnesota Vikings","#4f2683"],NE:["New England Patriots","#002244"],NO:["New Orleans Saints","#6d5a30"],NYG:["New York Giants","#0b2265"],NYJ:["New York Jets","#125740"],PHI:["Philadelphia Eagles","#004c54"],PIT:["Pittsburgh Steelers","#26292b"],SEA:["Seattle Seahawks","#002244"],SF:["San Francisco 49ers","#aa0000"],TB:["Tampa Bay Buccaneers","#b00a0a"],TEN:["Tennessee Titans","#0c2340"],WAS:["Washington Commanders","#5a1414"]};
const S = {pass_yds:["Pass yards","passing yards"],pass_td:["Pass TDs","passing touchdowns"],cmp:["Completions","completions"],att:["Pass attempts","pass attempts"],int:["Interceptions","interceptions thrown"],rush_yds:["Rush yards","rushing yards"],car:["Carries","carries"],rush_td:["Rush TDs","rushing touchdowns"],rec:["Receptions","receptions"],rec_yds:["Rec yards","receiving yards"],tgt:["Targets","targets"],rec_td:["Rec TDs","receiving touchdowns"],td:["Anytime TD","touchdowns"],tkl:["Tackles","tackles + assists"],sack:["Sacks","sacks"],dint:["Interceptions","interceptions"],pd:["Pass breakups","passes defended"],fgm:["Field goals","field goals made"],fga:["FG attempts","field goal attempts"],xpm:["Extra points","extra points made"],kpts:["Kicking points","kicking points"],punts:["Punts","punts"],punt_yds:["Punt yards","punt yards"],in20:["Inside 20","punts inside the 20"],fp:["Fantasy points","fantasy points"]};
const PROPS = {QB:["pass_yds","fp","pass_td","cmp","att","int","rush_yds","car","td"],RB:["rush_yds","fp","car","rec","rec_yds","tgt","td"],WR:["rec_yds","fp","rec","tgt","td"],TE:["rec_yds","fp","rec","tgt","td"],K:["kpts","fp","fgm","xpm"],DL:["tkl","sack"],LB:["tkl","sack"],DB:["tkl","pd","dint"],P:["punts","punt_yds","in20"]};
const YARDS = new Set(["pass_yds","rush_yds","rec_yds"]), SMOOTH = new Set([...YARDS, "fp"]), ONE = new Set(["td","pass_td","int","sack","dint"]);
const LEAD = {"Fantasy points":"fp","Rec yards":"rec_yds","Rush yards":"rush_yds","Pass yards":"pass_yds","Receptions":"rec","Touchdowns":"td","Tackles":"tkl","Sacks":"sack","Interceptions":"dint","Kicking":"kpts"};
const BOOK = {dk:"DraftKings", fd:"FanDuel"};
const $ = id => document.getElementById(id), view = $("view");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const abbr = t => t === "LA" ? "LAR" : t, tname = t => (TEAMS[t] || [t])[0], color = t => (TEAMS[t] || [0,"#333333"])[1];
const POP = {ARI:"#ff4766",ATL:"#ff3d4f",BAL:"#a78bff",BUF:"#3f8cff",CAR:"#22b5ff",CHI:"#ff6a1f",CIN:"#ff6a1f",CLE:"#ff6a26",DAL:"#5aa2ff",DEN:"#ff6a26",DET:"#2fa8ff",GB:"#ffc72e",HOU:"#ff3b55",IND:"#4f94ff",JAX:"#18c7d6",KC:"#ff3b52",LA:"#ffcf24",LAC:"#2fb4ff",LV:"#c9d1d6",MIA:"#14d3da",MIN:"#ffc72c",NE:"#ff4459",NO:"#e6c98a",NYG:"#5a8cff",NYJ:"#2fd07f",PHI:"#25d0b4",PIT:"#ffc42e",SEA:"#7ee32d",SF:"#ff4a4a",TB:"#ff4636",TEN:"#5db2ff",WAS:"#ffc02e"};
const pop = t => POP[t] || "#4f94ff";
const logo = (t, cls = "") => `<i class="lg ${cls}"${TEAMS[t] ? ` style="--l:url(logos/${t}${cls === "big" ? "-big" : ""}.png);--d:url(logos/${t}${cls === "big" ? "-big" : "-d"}.png)"` : ""}></i>`;
const fmt = (v, s) => s === "fp" ? v.toFixed(1) : ONE.has(s) ? (Number.isInteger(v) ? v : v.toFixed(v < 1 ? 2 : 1)) : YARDS.has(s) ? Math.round(v) : (Number.isInteger(v) ? v : v.toFixed(1));
const store = {get(k, d) { try { return JSON.parse(localStorage.getItem("nfl." + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem("nfl." + k, JSON.stringify(v)); } catch {} }};
let D, L = {at: null, lines: {}}, byId = new Map(), loaded = 0, lead = "Rec yards", shown = 40, query = "";

const when = (iso, o) => new Date(iso).toLocaleString([], o);
const gameOf = t => D.slate.find(g => (g.home === t || g.away === t));
const col = (p, s) => { const i = (D.cols[p.g] || []).indexOf(s); return i < 0 ? -1 : i + 3; };
const vals = (p, s) => { const i = col(p, s); return i < 0 ? [] : p.log.map(g => g[i]); };
const QB_MIN = 10;                                     // quarterbacks: a game with fewer throws was relief work or an early exit
const real = p => { const i = p.g === "QB" ? col(p, "att") : -1, a = i < 0 ? p.log : p.log.filter(g => g[i] >= QB_MIN); return a.length ? a : p.log; };
const form = (p, s) => { const i = col(p, s); return i < 0 ? [] : real(p).map(g => g[i]); };   // games worth judging a prop on
const starts = p => p.g !== "QB" || (D.players_by_team[p.t].some(q => q.g === "QB" && L.lines[q.id]?.pass_yds) ? !!L.lines[p.id]?.pass_yds : !!p.qb1);   // sportsbooks know a change of starter first
const sum = a => a.reduce((x, y) => x + y, 0), avg = a => a.length ? sum(a) / a.length : 0;
const mainStat = p => (PROPS[p.g] || [])[0];
const bookLines = (p, s) => { const l = L.lines[p.id]; return l && l[s] && (!l.at || Date.parse(l.at) > Date.now() - 4 * 36e5) ? l[s] : {}; };
const weekKey = p => { const n = D.next[p.t]; return n ? `${n.y}-${n.w}` : "off"; };
const mine = (p, s) => { const m = store.get("mine", {})[p.id + s]; return m && m.k === weekKey(p) ? m.v : null; };
function chance(pr, s, line) {                        // chance of finishing above the line
  const c = pr.c;
  if (!SMOOTH.has(s)) return c[Math.floor(line)] ?? 0.005;
  if (line <= c[0]) return .97; if (line >= c[20]) return .03;
  const i = c.findIndex(x => x > line), a = c[i-1], b = c[i];
  return 1 - (i - 1 + (line - a) / (b - a || 1)) / 20;
}
const pct = x => x < .03 ? "<3%" : x > .97 ? ">97%" : Math.round(x * 100) + "%";
const implied = o => { o = +o; return !o ? null : o > 0 ? 100 / (o + 100) : -o / (-o + 100); };
const signed = o => o == null ? "" : +o > 0 && !String(o).startsWith("+") ? "+" + o : String(o);

function injury(p) {
  if (p.st === "RES") return ["Injured reserve", "On injured reserve, so no projection."];
  if (p.st === "CUT") return ["Not on a team", "Not on an active roster."];
  const [st, why0, prac] = p.inj || [], part = (why0 || "").replace(/^not injury related - /i, "");
  if (st) return [st, `${st} for the next game${part ? " (" + part.toLowerCase() + ")" : ""}.`];
  if (prac && !/^Full/.test(prac)) return ["", `${/^Did/.test(prac) ? "Did not practice" : "Limited in practice"}${part ? " (" + part.toLowerCase() + ")" : ""}. No game status yet.`];
  return ["", ""];
}
function missed(p) {                                  // weeks since the player last appeared
  const w = Math.max(0, ...D.players_by_team[p.t].map(q => q.log.length ? q.log.at(-1)[0] : 0));
  return w - (p.log.length ? p.log.at(-1)[0] : 0);
}
function row(p, s = mainStat(p), right) {
  const pr = p.pr?.[s], tag = injury(p)[0];
  if (!right) {
    const b = bookLines(p, s), l = b.dk || b.fd, m = mine(p, s);
    right = pr ? `${fmt(pr.v, s)}<small>${esc(S[s][0].toLowerCase())}${m != null ? `<br>your line ${m}` : l ? `<br>line ${l[0]}` : ""}</small>` : `<small>${tag ? "" : "No projection"}</small>`;
  }
  return `<a class="pl" style="--tc:${color(p.t)};--pop:${pop(p.t)}" href="#p-${esc(p.id)}">${logo(p.t)}<span><b>${esc(p.n)}</b><span class="dim">${esc(p.p)} · ${esc(abbr(p.t))}${tag ? ` · <span class="tag">${esc(tag)}</span>` : ""}</span></span><span class="val">${right}</span></a>`;
}
const names = p => { const [first, ...rest] = p.n.split(" "); return [first, rest.join(" ")]; };
const longest = n => Math.max(7, ...n.split(/(?<=-)| /).map(w => w.length));   // letters in the longest unbreakable piece
const face = (p, w) => /^\d+$/.test(p.img) ? `<img class="cut" loading="lazy" src="https://a.espncdn.com/combiner/i?img=/i/headshots/nfl/players/full/${p.img}.png&w=${w}&h=${Math.round(w * .727)}" alt="">` : "";
function photoCard(p) {                               // swipeable card: photo, projection and line side by side
  const s = mainStat(p), pr = p.pr[s], {line, c} = pick(p, s), tag = injury(p)[0];
  return `<a class="pc" style="--tc:${color(p.t)};--pop:${pop(p.t)}" href="#p-${esc(p.id)}"><span class="ph">${logo(p.t, "big")}${face(p, 350)}</span><b><small>${esc(names(p)[0])}</small>${esc(names(p)[1])}</b><span class="dim">${esc(p.p)} · ${esc(S[s][0].toLowerCase())}${tag ? ` · <span class="tag">${esc(tag)}</span>` : ""}</span><span class="two"><span><strong>${fmt(pr.v, s)}</strong>projection</span><span><strong>${line ?? "–"}</strong>${c === "me" ? "your line" : line != null ? "line" : "no line"}</span></span></a>`;
}
const rail = ps => ps.length ? `<div class="rail">${ps.map(photoCard).join("")}</div>` : "";
function keyPlayers(t, limits) {                             // likely contributors for a team, most involved first
  const out = [];
  for (const [g, n] of limits) out.push(...D.players_by_team[t].filter(p => p.g === g && p.pr?.[mainStat(p)] && +fmt(p.pr[mainStat(p)].v, mainStat(p)) > 0)
    .map(p => [p, p.pr[mainStat(p)].v * .5 ** missed(p) * (L.lines[p.id] ? 4 : 1) * (starts(p) ? 1 : .05)]).sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]));
  return out;
}
function gameCard(g) {
  const tm = (t, pts) => `<span class="tm">${logo(t)}${esc(tname(t).split(" ").pop())}${pts != null ? `<small>proj. ${pts}</small>` : ""}</span>`;
  const ago = Date.now() - Date.parse(g.at);
  return `<div class="card gm" style="--a:${color(g.away)};--b:${color(g.home)}"><a class="game" href="#g-${esc(g.id)}">${tm(g.away, g.pa)}<span class="when"><b>${when(g.at, {weekday:"short", month:"short", day:"numeric"})}</b>${ago > 4 * 36e5 ? "Finished" : ago > 0 ? "Under way" : g.tbd ? "Time to come" : when(g.at, {hour:"numeric", minute:"2-digit"})}</span>${tm(g.home, g.ph)}</a></div>`;
}
function freshness() {
  const t = D.through;
  return `Stats through ${abbr(t.away)} at ${abbr(t.home)}, ${when(t.at, {weekday:"short", month:"short", day:"numeric"})}. ${L.at ? "Lines from " + when(L.at, {weekday:"short", hour:"numeric", minute:"2-digit"}) + "." : "Sportsbook lines aren't connected yet."}`;
}
const standalone = () => navigator.standalone || matchMedia("(display-mode: standalone)").matches;

const V = {
  games() {
    const fav = store.get("teams", []), isF = g => fav.includes(g.home) || fav.includes(g.away);
    let h = `<div class="bnr" aria-hidden="true"></div><h1>${D.slate.length ? ({REG:"Week " + D.slate[0].w, WC:"Wild card round", DIV:"Divisional round", CON:"Conference championships", SB:"Super Bowl"}[D.slate[0].type] || "Next games") : "Season over"}</h1><p class="dim">${esc(freshness())}</p>`;
    const ios = /iPhone|iPad/.test(navigator.userAgent), tip = ios && !standalone() && !store.get("tip", 0);
    if (tip) h += `<div class="card note"><b>Put this on your Home Screen</b>Tap Share, then Add to Home Screen. It opens full screen with its own icon. Do this before you pick teams, because the app keeps its own settings.<div class="row"><button class="btn plain" data-do="tip">Got it</button></div></div>`;
    if (!tip && !fav.length) h += `<div class="card note"><b>Which teams come first?</b>Pick your teams and their games go to the top. This phone remembers them.<div class="row"><a class="btn" href="#teams">Pick teams</a></div></div>`;
    const f = D.slate.filter(isF), r = D.slate.filter(g => !isF(g));
const KEY = [["QB",1],["RB",1],["WR",2],["TE",1]], stars = store.get("saved", []).map(i => byId.get(i)).filter(p => p?.pr?.[mainStat(p)]);
    if (stars.length) h += `<h2>Your players</h2>` + rail(stars);
    for (const g of f) h += [g.away, g.home].filter(t => fav.includes(t)).map(t => `<h2 class="th">${logo(t)}${esc(tname(t))}</h2>` + rail(keyPlayers(t, KEY))).join("") + gameCard(g);
    if (r.length) h += `<h2>${f.length ? "Other games" : "All games"}</h2>` + r.map(g => gameCard(g)).join("");
    if (!D.slate.length) h += `<p class="empty">No games are scheduled right now. You can still look up every player's ${D.season} stats under Players.</p>`;
    return h;
  },
  players() {
    return `<h1>Players</h1><input id="q" type="search" placeholder="Search any player" aria-label="Search any player" autocomplete="off" autocorrect="off" spellcheck="false" value="${esc(query)}"><div id="res"></div>`;
  },
  saved(teamsFirst) {
    const ids = store.get("saved", []).map(i => byId.get(i)).filter(Boolean), fav = store.get("teams", []), mine = `<h2>Players</h2>` + (ids.length ? `<div class="rail wrap">${ids.map(p => p.pr?.[mainStat(p)] ? photoCard(p) : "").join("")}</div>` + (ids.some(p => !p.pr?.[mainStat(p)]) ? `<p class="dim">Not projected this week</p><div class="card">${ids.filter(p => !p.pr?.[mainStat(p)]).map(p => row(p)).join("")}</div>` : "") : `<p class="empty">Tap the star on a player to keep them here. Their stats and lines keep updating.</p>`);
    const teams = `<h2>Teams</h2><p class="dim">Games for these teams go first. Saved on this device only.</p><div class="teams">${Object.keys(TEAMS).map(t => `<button data-team="${t}" aria-pressed="${fav.includes(t)}">${logo(t)}${esc(tname(t))}</button>`).join("")}</div>`;
    return `<h1>Favorites</h1>` + (teamsFirst ? teams + mine : mine + teams) + `
    <h2>How the numbers work</h2><div class="card note"><p>Projections use each player's games this season, with recent ones counting more, and adjust for the opponent and how many points the team is expected to score. The projection is the middle outcome: about half of similar players finished above it.</p><p>The chance is based on how similar projections turned out in past games. It can't see everything a sportsbook can, such as late injury news, so a big gap from the line is often a reason to look closer, not a sure thing.</p><p>Best picks are ranked by what DraftKings and FanDuel charge, with their cut taken out. When Sleeper's line is different, the entry builder adjusts that chance with our own numbers.</p><p>Expect receiving projections to land under the sportsbook's line more often than over it. Books mostly post lines for players about to have a bigger role, which past games don't show.</p><p class="dim">${esc(freshness())} Stats come from nflverse and lines from SportsGameOdds. Stats update each morning, and Sleeper's lines aren't available for free, so type those in yourself.</p></div>
    <p class="dim">If betting stops being fun, call or text 1-800-GAMBLER. It's free and confidential.</p>`;
  },
  teams() { return V.saved(true); }
};
const plain = s => s.normalize("NFKD").toLowerCase().replace(/[^a-z -]/g, "").replace(/[ -]+/g, " ").trim();
function nameHit(name, q) {                          // any word of the name, with or without spaces, dots and hyphens
  const words = plain(name).split(" "), want = plain(q).replace(/ /g, "");
  return want !== "" && words.some((w, i) => words.slice(i).join("").startsWith(want));
}
function results() {
  const box = $("res"); if (!box) return;
  const q = plain(query);
  let list, right = () => undefined, h = "";
  if (q) {
    const use = p => p.log.length + (p.pr ? 20 : 0);
    list = D.players.filter(p => nameHit(p.n, query)).sort((a, b) => use(b) - use(a));
    if (!list.length) h = `<p class="empty">No player matches “${esc(query)}”.</p>`;
  } else {
    const s = LEAD[lead], isF = s === "fp", o = {sort: "total", fav: false, pos: "all", ...store.get("playf", {})}, fav = store.get("teams", []);
    const by = {total: p => sum(vals(p, s)), avg: p => avg(vals(p, s)), proj: p => starts(p) ? p.pr?.[s]?.v ?? 0 : 0}, val = by[o.sort] || by.total;
    h = `<div class="chips">${Object.keys(LEAD).map(k => `<button data-lead="${k}" aria-pressed="${k === lead}">${k}</button>`).join("")}</div><div class="tools">${select("playf.sort", o.sort, [["total", "Season total"], ["avg", "Per game"], ["proj", "Next projection"], ["name", "Player name"]], "Sort")}${isF ? select("playf.pos", o.pos, [["all", "All players"], ["QB", "QB"], ["RB", "RB"], ["WR", "WR"], ["TE", "TE"], ["K", "K"]], "Position") : ""}${fav.length ? toggleBtn("playf.fav", o.fav, "My teams") : ""}</div>`;
    const most = Math.max(0, ...D.players.map(p => p.log.length)), only = o.fav && fav.length;
    list = D.players.filter(p => col(p, s) > 0 && (!only || fav.includes(p.t)) && (!isF || o.pos === "all" || p.g === o.pos) && val(p) > 0 && (o.sort !== "avg" || p.log.length >= most / 3));   // one big game shouldn't top the per-game list
    list.sort(o.sort === "name" ? (x, y) => x.n.localeCompare(y.n) : (x, y) => val(y) - val(x));
    const each = p => fmt(avg(vals(p, s)), "rec");
    right = p => o.sort === "proj" ? `${fmt(p.pr[s].v, s)}<small>projected</small>` : o.sort === "avg" ? `${each(p)}<small>a game</small>` : `${isF ? fmt(sum(vals(p, s)), s) : sum(vals(p, s))}<small>${each(p)} a game${isF && fpRank().has(p.id) ? `<br>${p.g} ${fpRank().get(p.id)[0]}` : ""}</small>`;
    if (!list.length) h += `<p class="empty">No one to show here.</p>`;
  }
  if (list.length) h += `<div class="card">${list.slice(0, shown).map(p => row(p, undefined, right(p))).join("")}${list.length > shown ? `<button class="more" data-do="more">Show more</button>` : ""}</div>`;
  box.innerHTML = h;
}
function gameView(id) {
  const g = D.slate.find(x => x.id === id); if (!g) return `<p class="empty">That game has been played. <a href="#games">See what's next</a></p>`;
  const lim = [["QB",1],["RB",3],["WR",5],["TE",2],["K",1]], def = [["LB",4],["DB",4],["DL",3]];
  const fav = store.get("teams", []), order = fav.includes(g.home) && !fav.includes(g.away) ? [g.home, g.away] : [g.away, g.home];
  const line = g.spread == null ? "" : `${g.spread === 0 ? "Even game" : `${abbr(g.spread > 0 ? g.home : g.away)} favored by ${Math.abs(g.spread)}`}${g.total == null ? "" : ` · total ${g.total}`}`;
  return `<div class="hero vs" style="--tc:${color(g.away)};--tc2:${color(g.home)};--pop:${pop(order[0])}"><div class="bar"><button data-do="back"><svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>Back</button></div><div class="duo">${logo(g.away, "big")}<span>at</span>${logo(g.home, "big")}</div><h1>${esc(tname(g.away).split(" ").pop())} at ${esc(tname(g.home).split(" ").pop())}</h1><p>${when(g.at, {weekday:"long", month:"short", day:"numeric", ...(g.tbd ? {} : {hour:"numeric", minute:"2-digit"})})}<br>${line}</p></div>` +
    order.map(t => `<h2 class="th">${logo(t)}${esc(tname(t))}</h2><div class="card">${keyPlayers(t, lim).map(p => row(p)).join("")}</div><h2>${esc(tname(t).split(" ").pop())} defense</h2><div class="card">${keyPlayers(t, def).map(p => row(p)).join("")}</div>`).join("");
}
let stat = {}, src = {};
function playerView(id) {
  const p = byId.get(id); if (!p) return `<p class="empty">That player isn't in this season's list. <a href="#players">Search again</a></p>`;
  const g = gameOf(p.t), [, note] = injury(p), props = (PROPS[p.g] || []), s = stat[id] && props.includes(stat[id]) ? stat[id] : props[0];
  const saved = store.get("saved", []).includes(id), gone = missed(p);
  const [first, rest] = names(p);
  let h = `<div class="pg" style="--tc:${color(p.t)};--pop:${pop(p.t)}"><div class="hero me"><div class="mv l1">${logo(p.t, "big")}</div><div class="mv l2">${face(p, 600)}</div><div class="bar"><button data-do="back"><svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg>Back</button><button data-do="save" data-id="${esc(id)}" aria-pressed="${saved}" aria-label="Save player"><svg viewBox="0 0 24 24"><path d="m12 3.500 2.600 5.500 6 .800-4.400 4.200 1.100 6L12 17.100 6.700 20l1.100-6L3.400 9.800l6-.800z"/></svg></button></div>
  <div class="who"><h1 style="--n:${longest(rest)}"><small>${esc(first)}</small>${esc(rest)}</h1><p>${esc(p.p)}${p.j ? " · #" + esc(p.j) : ""} · ${esc(tname(p.t))}</p><p>${g ? `${g.home === p.t ? "vs" : "at"} ${esc(abbr(g.home === p.t ? g.away : g.home))} · ${when(g.at, {weekday:"short", month:"short", day:"numeric", ...(g.tbd ? {} : {hour:"numeric", minute:"2-digit"})})}` : "No game scheduled"}</p></div></div>`;
  const msg = note || (p.pr && !starts(p) ? "Not expected to start. The projection is for if he does." : "") || (p.pr && gone > 0 && p.log.length ? `Last played in week ${p.log.at(-1)[0]}. The projection assumes a normal role.` : "");
  if (msg) h += `<div class="status">${esc(msg)}</div>`;
  if (s) h += `<div class="chips">${props.map(k => `<button data-stat="${k}" aria-pressed="${k === s}">${S[k][0]}</button>`).join("")}</div>` + propBlock(p, s) + why(p, s);
  h += seasonBlock(p) + `</div>`;
  return h;
}
function pick(p, s) {
  const b = bookLines(p, s), m = mine(p, s), k = p.id + s;
  let c = src[k]; if (!c || (c === "me" ? m == null : !b[c])) c = m != null ? "me" : b.dk ? "dk" : b.fd ? "fd" : null;
  return {b, m, c, line: c === "me" ? m : c ? b[c][0] : null};
}
const sideOf = {};                                    // More or Less, remembered per stat while the app is open
function propBlock(p, s) {
  const pr = p.pr?.[s], v = form(p, s), {b, m, c, line} = pick(p, s), ln = line ?? (s === "td" ? .5 : null), sd = sideOf[p.id + s] || "more", less = sd === "less";
  const short = p.log.length - real(p).length, last = real(p).slice(-10), xs = v.slice(-10), max = Math.max(1, ...xs, ln || 0, pr ? pr.v : 0) * 1.15, H = x => Math.max(0, x) / max * 100;
  const hit = x => less ? x < ln : x > ln, over = pr && ln != null ? modelOver(pr, s, ln) : null, ch = over == null ? null : less ? 1 - over : over;
  let say = "";
  if (pr && ln != null && !ONE.has(s)) { const d = pr.v - ln, x = Math.abs(d); say = x < .05 ? "Projection matches the line." : `Projection is ${x.toFixed(1)} ${d > 0 ? "above" : "below"} the line, which leans ${d > 0 ? "More" : "Less"}.`; }
  const bk = bookOver(p, s), same = bk && bk.line === ln, raw = c && c !== "me" && !less ? implied(b[c][1]) : null, price = same ? (less ? 1 - bk.p : bk.p) : raw;
  let h = `<section class="field">${ln != null ? `<div class="seg" role="group" aria-label="Which side">${["more", "less"].map(x => `<button data-look="${x}" aria-pressed="${sd === x}">${SIDE[x]}</button>`).join("")}</div>` : ""}<div class="trio"><div><strong>${pr ? fmt(pr.v, s) : "–"}</strong>Projection</div><div class="ln"><strong>${ln ?? "–"}</strong>${c === "me" ? "Your line" : c ? BOOK[c] : s === "td" ? "To score" : "No line yet"}</div><div class="ring"><strong>${ch == null ? "–" : less && ch > .03 && ch < .97 ? 100 - Math.round(over * 100) + "%" : pct(ch)}</strong>Our chance of ${s === "td" && ln === .5 ? (less ? "no touchdown" : "a touchdown") : less ? "going under" : "going over"}</div></div>
  ${price ? `<div class="vs2"><strong>${Math.round(price * 100)}%</strong><span><b>${same ? "The sportsbooks' chance" : `${BOOK[c]}${c === "dk" ? "'" : "'s"} chance`}</b>${YARDS.has(s) && Math.abs(price - .5) < .04 ? "They pick yardage lines close to a coin flip, so about 50% is normal." : ""}</span></div>` : ""}${say ? `<p class="say">${say}</p>` : ""}${s === "fp" && ln == null ? `<p class="say">DraftKings and FanDuel don't post this one. Type Sleeper's number below to see our chance.</p>` : ""}`;
  if (xs.length) {
    const all = record(v, ln, sd), five = record(v.slice(-5), ln, sd), ties = v.length - all[1];
    h += `<div class="plot" role="img" aria-label="${esc(S[s][1])} by game: ${last.map((g, i) => `week ${g[0]} ${s === "fp" ? fmt(xs[i], s) : xs[i]}`).join(", ")}"><div class="bars">${xs.map((x, i) => `<div class="${ln != null && hit(x) ? "hit" : ""}" style="--i:${i};height:${H(x)}%"><span>${s === "fp" ? fmt(x, s) : x}</span></div>`).join("")}${pr ? `<div class="pj" style="height:${H(pr.v)}%"><span>${fmt(pr.v, s)}</span></div>` : ""}</div>${ln != null ? `<div class="fl" style="bottom:${H(ln)}%"></div>` : ""}</div><div class="xs">${last.map(g => `<span>${esc(abbr(g[1]))}<br>${g[0]}</span>`).join("")}${pr ? `<span>Next</span>` : ""}</div>
  ${ln != null ? `<p class="say">${less ? "Under" : "Over"} ${ln} in ${five[0]} of the last ${five[1]}, and ${all[0]} of ${all[1]} this season.${ties ? ` ${ties} tie${ties > 1 ? "s" : ""} left out.` : ""}</p>` : ""}${short ? `<p class="dim">Leaves out ${short} game${short > 1 ? "s" : ""} with fewer than ${QB_MIN} passes, like coming off the bench.</p>` : ""}`;
  } else h += `<p class="say">No games played this season.</p>`;
  h += `</section><div class="src">${["dk","fd"].filter(k => b[k]).map(k => `<button data-src="${k}" class="${c === k ? "on" : ""}">${BOOK[k]}<strong>${b[k][0]}</strong>${esc([b[k][1] && "Over " + signed(b[k][1]), b[k][2] && "under " + signed(b[k][2])].filter(Boolean).join(", "))}</button>`).join("")}<label class="wide ${c === "me" ? "on" : ""}">Sleeper's line<input id="mine" inputmode="decimal" enterkeyhint="done" placeholder="Type it in to compare" autocomplete="off" value="${m ?? ""}"></label></div>` + pickButton(p, s, ln, c, sd);
  return h;
}
function why(p, s) {
  const v = form(p, s), pr = p.pr?.[s]; if (!v.length) return "";
  const f = x => fmt(x, YARDS.has(s) ? "rec" : s), fp = s === "fp", n = D.next[p.t];
  const d = pr ? Math.round((pr.o - 1) * 100) : 0, rows = [["Season average", f(avg(v))], ["Last 3 games", f(avg(v.slice(-3)))], ["Season high", fp ? f(Math.max(...v)) : Math.max(...v)]];
  if (fp && fpRank().has(p.id)) { const [k, of] = fpRank().get(p.id); rows.unshift(["Season rank", `${p.g} ${k} of ${of}`]); }
  if (p.rc) rows.push(["Playing time, last 2 games", p.rc > 0 ? "Way up" : "Way down"]);
  if (pr && n) rows.push([`${abbr(n.opp)} defense effect`, d ? `${d > 0 ? "+" : "−"}${Math.abs(d)}%` : "None"]);
  return `<h2>Behind the number</h2><dl class="card">${rows.map(r => `<div><dt>${esc(r[0])}</dt><dd>${r[1]}</dd></div>`).join("")}</dl>${fp ? points(p) : ""}`;
}
let ranks = null;
function fpRank() {                                  // id -> [place, how many], by season total within a position
  if (ranks?.of === D) return ranks.m;
  const m = new Map(), by = {};
  for (const p of D.players) if (col(p, "fp") > 0 && p.log.length) (by[p.g] ||= []).push([p.id, cents(sum(vals(p, "fp")))]);
  for (const g in by) { const a = by[g].filter(x => x[1] > 0).sort((x, y) => y[1] - x[1]); a.forEach(x => m.set(x[0], [a.findIndex(y => y[1] === x[1]) + 1, a.length])); }
  ranks = {of: D, m}; return m;
}
function points(p) {                                  // where the points come from, per game
  const k = s => avg(vals(p, s)), all = k("fp"), parts = p.g === "K" ? [["Extra points made", k("xpm")], ["Field goals, minus misses", all - k("xpm")]]
    : [...(p.g === "QB" ? [["Passing yards", k("pass_yds") * .04]] : [["Catches", k("rec")]]), [p.g === "QB" ? "Rushing yards" : "Yards", (k("rush_yds") + k("rec_yds")) * .1], ["Touchdowns", k("pass_td") * 4 + k("td") * 6]];
  if (p.g !== "K") parts.push([p.g === "QB" ? "Interceptions, fumbles, other" : "Fumbles, 2-pointers, other", all - sum(parts.map(x => x[1]))]);
  return `<h2>Where the points come from</h2><dl class="card">${parts.map(([t, x]) => `<div><dt>${t}</dt><dd>${(Math.abs(x) < .05 ? 0 : x).toFixed(1).replace("-", "−")}</dd></div>`).join("")}<div><dt><b>Points per game</b></dt><dd>${all.toFixed(1)}</dd></div></dl><p class="dim">${p.g === "K" ? "Sleeper's scoring: a field goal is 3 points, 4 from 40 yards, 5 from 50. An extra point is 1. A miss takes 1 away." : "Sleeper's scoring: 1 point a catch, 1 for every 10 rushing or receiving yards, 1 for every 25 passing yards, 6 a touchdown, 4 a passing touchdown. An interception takes away 1 and a lost fumble 2."}</p>`;
}
const cents = x => Math.round(x * 100) / 100;
function seasonBlock(p) {
  const c = D.cols[p.g] || [];
  if (!p.log.length) return `<h2>${D.season} season</h2><p class="empty">No games played yet this season.</p>`;
  if (!c.length) return `<h2>${D.season} season</h2><p class="empty">${p.log.length} games played. The league doesn't keep prop-type stats for this position.</p>`;
  const n = p.log.length, label = k => k === "td" ? "All TDs" : S[k][0];
  return `<h2>${D.season} season, ${n} game${n > 1 ? "s" : ""}</h2><div class="card scroll"><table><thead><tr><th>Week</th>${c.map(k => `<th>${label(k)}</th>`).join("")}</tr></thead><tbody>${[...p.log].reverse().map(g => `<tr><th>${g[0]} ${g[2] ? "vs" : "at"} ${esc(abbr(g[1]))}</th>${g.slice(3).map((x, i) => `<td>${c[i] === "fp" ? fmt(x, "fp") : x}</td>`).join("")}</tr>`).join("")}</tbody><tfoot><tr><th>Total</th>${c.map(k => `<td>${k === "fp" ? fmt(sum(vals(p, k)), k) : sum(vals(p, k))}</td>`).join("")}</tr><tr><th>Per game</th>${c.map(k => `<td>${avg(vals(p, k)).toFixed(1)}</td>`).join("")}</tr></tfoot></table></div>`;
}

let last = "", scrolls = {}, bounce = false, step = history.state?.step ?? 0;   // step: how many pages deep, so Back never leaves the app
history.scrollRestoration = "manual"; history.replaceState({step}, "");
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const photo = p => `https://a.espncdn.com/combiner/i?img=/i/headshots/nfl/players/full/${p.img}.png&w=600&h=436`;
function preload(p) {                                 // on touch, before the page opens
  if (/^\d+$/.test(p.img)) new Image().src = photo(p);
  new Image().src = `logos/${p.t}-big.png`;
}
async function intro(p) {                             // once, when a player opens
  const hero = view.querySelector(".hero.me"), stats = view.querySelector(".field");
  if (!hero) return countUp();
  if (calm() || !hero.animate) return;
  const parts = [[".l1", "translate3d(48px,0,0) scale(1.08)", 0], [".l2", "translate3d(72px,0,0)", 90], [".who h1", "translate3d(-36px,0,0)", 140], [".who p", "translate3d(-28px,0,0)", 210], [".who p + p", "translate3d(-28px,0,0)", 260]]
    .map(([q, from, wait]) => [hero.querySelector(q), from, wait]).filter(x => x[0]);
  parts.forEach(([el]) => el.style.opacity = 0); stats?.classList.add("hold");
  // Start only when the photo and logo are ready to paint, so nothing pops in halfway
  const big = new Image(); big.src = `logos/${p.t}-big.png`; const cut = hero.querySelector(".cut");
  await Promise.race([Promise.allSettled([big.decode(), cut ? cut.decode() : 0]), new Promise(f => setTimeout(f, 700))]);
  await new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f)));
  if (!hero.isConnected) return;
  for (const [el, from, delay] of parts) {
    el.animate([{opacity: 0, transform: from}, {opacity: 1, offset: .55}, {opacity: 1, transform: "none"}], {duration: 950, delay, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards"});
    el.style.opacity = "";
  }
  setTimeout(() => { if (stats?.isConnected) { stats.classList.remove("hold"); countUp(); } }, 380);
}
function countUp() {                                  // roll the big numbers up when a player or stat opens
  if (calm()) return;
  view.querySelectorAll(".trio strong").forEach(el => {
    const end = el.textContent, m = end.match(/^(\d+(?:\.(\d+))?)(%?)$/); if (!m) return;
    const t0 = performance.now(), step = t => {
      const k = Math.min(1, (t - t0) / 600); el.textContent = k < 1 ? (m[1] * (1 - (1 - k) ** 3)).toFixed(m[2]?.length || 0) + m[3] : end;
      if (k < 1 && el.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
function render() {
  const h = decodeURIComponent(location.hash.slice(1)) || "games";
  if (last !== h) scrolls[last] = window.scrollY;
  const head = last === h && h.startsWith("p-") && view.querySelector(".hero.me");
  if (head) {                                         // same player: leave the name and photo alone, redraw the stats
    const t = document.createElement("template"); t.innerHTML = playerView(h.slice(2)); const next = t.content.querySelector(".hero.me");
    head.querySelector("[data-do=save]").setAttribute("aria-pressed", next.querySelector("[data-do=save]").getAttribute("aria-pressed"));
    while (head.nextSibling) head.nextSibling.remove();
    while (next.nextSibling) head.parentNode.append(next.nextSibling);
  } else view.innerHTML = h.startsWith("p-") ? playerView(h.slice(2)) : h.startsWith("g-") ? gameView(h.slice(2)) : (V[h] || V.games)();
  view.querySelectorAll(".cut").forEach(i => i.onerror = () => i.remove());
  if (h === "players") results();
  document.querySelectorAll("#tabs a").forEach(a => a.dataset.tab === (h === "teams" ? "saved" : h) ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
  view.classList.toggle("enter", last !== h || bounce); const opened = last !== h && h.startsWith("p-") && byId.get(h.slice(2));
  if (opened) intro(opened); else if (bounce) countUp(); bounce = false;
  if (last !== h) { window.scrollTo(0, /^[pg]-/.test(h) && !returning ? 0 : scrolls[h] || 0); last = h; }
  slip();
}
const keep = f => { const y = scrollY, x = view.querySelector(".chips")?.scrollLeft; f(); render(); scrollTo(0, y); const c = view.querySelector(".chips"); if (c && x) c.scrollLeft = x; };
const toggle = (k, v) => { const a = store.get(k, []); store.set(k, a.includes(v) ? a.filter(x => x !== v) : [...a, v]); };
document.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b || !D) return; const d = b.dataset, id = last.slice(2);
  if (d.team) keep(() => toggle("teams", d.team));
  else if (d.stat) keep(() => { stat[id] = d.stat; bounce = true; });
  else if (d.look) keep(() => { sideOf[id + (stat[id] || mainStat(byId.get(id)))] = d.look; });
  else if (d.src) keep(() => { const s = stat[id] || mainStat(byId.get(id)); src[id + s] = d.src; });
  else if (d.lead) { lead = d.lead; shown = 40; const x = b.parentNode.scrollLeft; results(); view.querySelector(".chips").scrollLeft = x; }
  else if (d.do === "more") { shown += 60; results(); }
  else if (d.do === "tip") keep(() => store.set("tip", 1));
  else if (d.do === "save") keep(() => toggle("saved", d.id));
  else if (d.do === "back") step > 0 ? history.back() : location.hash = "games";
});
document.addEventListener("input", e => { if (e.target.id === "q") { query = e.target.value; shown = 40; results(); } });
document.addEventListener("change", e => {
  if (e.target.id !== "mine") return;
  const id = last.slice(2), p = byId.get(id), s = stat[id] || mainStat(p), all = store.get("mine", {}), t = e.target.value.trim().replace(",", "."), n = parseFloat(t);
  if (t === "") delete all[id + s]; else if (n >= 0 && n < 1000) all[id + s] = {v: n, k: weekKey(p)};
  const live = new Set(Object.values(D.next).map(n => `${n.y}-${n.w}`)); for (const k in all) if (all[k].k !== "off" && !live.has(all[k].k)) delete all[k];
  src[id + s] = "me"; if (n >= 0 && n < 1000) slipLine(p, s, n); keep(() => store.set("mine", all));
});
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "mine") e.target.blur(); });
document.addEventListener("pointerdown", e => { const l = e.target.closest?.('a[href^="#p-"]'), p = l && byId.get(l.getAttribute("href").slice(3)); if (p) preload(p); }, {passive: true});
let returning = false;
addEventListener("hashchange", () => {
  const seen = history.state?.step; returning = seen != null;
  step = seen ?? step + 1; if (!returning) history.replaceState({step}, "");
  if (D) render(); returning = false;
});
addEventListener("scroll", () => document.body.classList.toggle("moved", scrollY > 12), {passive: true});

async function load() {
  const get = f => fetch(f, {cache: "no-cache"}).then(r => { if (!r.ok) throw Error(r.status); return r.json(); });
  const [a, l] = await Promise.all([get("data/app.json"), get("data/lines.json").catch(() => L)]);
  const fresh = !D || a.built !== D.built || l.at !== L.at; loaded = Date.now(); if (!fresh) return;
  D = a; L = l; byId = new Map(D.players.map(p => [p.id, p])); D.players_by_team = {}; for (const t in TEAMS) D.players_by_team[t] = [];
  for (const p of D.players) (D.players_by_team[p.t] ||= []).push(p);
  gradeAll();
  if (document.activeElement?.tagName !== "INPUT") { const y = scrollY; render(); scrollTo(0, y); }
}
addEventListener("DOMContentLoaded", () => load().catch(() => { view.innerHTML = `<p class="empty">Couldn't load the stats. Check your connection, then open the app again.</p>`; }));   // after bets.js is in
document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - loaded > 15 * 6e4) load().catch(() => {}); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
