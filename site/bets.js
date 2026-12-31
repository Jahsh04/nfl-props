"use strict";
// Bet tracker: a slip being built, and saved Sleeper entries graded from the daily stats. Everything stays on this device.
// Rules follow support.sleeper.com articles 9047931, 9261402 and 8674329.
const money = (n, sign) => { const a = Math.abs(n), t = "$" + a.toLocaleString("en-US", a % 1 ? {minimumFractionDigits: 2, maximumFractionDigits: 2} : {}); return n < 0 ? "−" + t : sign && n > 0 ? "+" + t : t; };
const num = t => { t = String(t ?? "").replace(/[$\s]/g, "").replace(/,(?=\d{3}\b)/g, "").replace(",", "."); return /^\d*\.?\d+$|^\d+\.$/.test(t) ? +t : null; };
const DAY = 864e5, SIDE = {more: "More", less: "Less"}, SAY = {win: "Hit", loss: "Missed", out: "Removed"};
const entries = () => store.get("entries", []);
function saveEntries(a) { store.set("entries", a); return JSON.stringify(entries()) === JSON.stringify(a); }
function draft() {                                    // picks for games that are over drop out of the slip
  const d = store.get("draft", {picks: []});
  d.picks = d.picks.filter(k => { const n = D.next[k.t]; return n && n.y === k.y && n.w === k.w; });
  return d;
}

let inBooks;                                          // "week-opponent" for every game whose stats have arrived
function gradeAll() {
  inBooks = new Set(); for (const p of D.players) for (const g of p.log) inBooks.add(g[0] + g[1]);
  const all = entries(); let changed = false;
  for (const e of all) for (const k of e.picks) {
    if (k.y !== D.season) continue;                   // an older season keeps the number saved at the time
    const p = byId.get(k.id), g = p?.log.find(g => g[0] === k.w && g[1] === k.opp), i = g ? col(p, k.s) : -1;
    if (i > 0 && k.x !== g[i]) { k.x = g[i]; changed = true; }
  }
  if (changed) saveEntries(all);
}
function result(k) {                                  // win, loss, out (removed), check (ask him) or wait
  if (k.ov) return k.ov;
  if (k.x != null) return k.x === k.line ? "out" : (k.x > k.line) === (k.side === "more") ? "win" : "loss";
  const t = Date.parse(k.at);
  // Someone can play and record nothing, so a missing row never counts as sitting out
  return k.y < D.season || (k.y === D.season && inBooks.has(k.w + k.opp)) || Date.now() > t + 4 * DAY ? "check" : "wait";
}
const misses = (mode, n) => mode !== "flex" || n < 3 ? 0 : n < 5 ? 1 : 2;
const teamsIn = a => new Set(a.map(k => k.t)).size;
function settle(e) {
  const r = e.picks.map(result), live = e.picks.filter((k, i) => r[i] !== "out"), known = e.picks.filter((k, i) => r[i] === "win" || r[i] === "loss");
  const lost = r.filter(x => x === "loss").length, open = live.length - known.length, dead = lost > misses(e.mode, live.length);
  if (live.length < 2 || teamsIn(live) < 2) return {is: "refund", paid: e.put, r};
  if (dead && known.length > 1 && teamsIn(known) > 1) return {is: "lost", paid: 0, r};
  if (open) return {is: r.includes("check") ? "check" : "wait", paid: null, r};
  const same = !lost && live.length === e.picks.length;   // otherwise Sleeper changes the payout, so ask
  return {is: "won", paid: e.paid ?? (same ? e.top : null), r};
}

function pickButtons(p, s, line, c) {                 // on the player page, under the lines
  const n = D.next[p.t]; if (!n || !gameOf(p.t)) return "";
  if (line == null) return `<p class="dim">Type Sleeper's line above to add this to your picks.</p>`;
  const on = draft().picks.find(k => k.id === p.id && k.s === s && k.line === line);
  return `<div class="ml">${["more", "less"].map(d => `<button data-pick="${d}" data-line="${line}" aria-pressed="${on?.side === d}">${SIDE[d]} than ${line}<small>${on?.side === d ? "On your slip" : "Add to my picks"}</small></button>`).join("")}</div>${c === "me" ? "" : `<p class="dim">Sleeper's number can be different. Type it in above first so your pick is graded right.</p>`}`;
}
function togglePick(p, s, side, line) {
  const d = draft(), g = gameOf(p.t), n = D.next[p.t], old = d.picks.findIndex(k => k.id === p.id);
  if (old >= 0 && d.picks[old].s === s && d.picks[old].side === side && d.picks[old].line === line) d.picks.splice(old, 1);
  else {
    const k = {id: p.id, n: p.n, t: p.t, s, line, side, y: n.y, w: n.w, opp: n.opp, at: g.at};
    if (old >= 0) d.picks[old] = k; else if (d.picks.length < 8) d.picks.push(k); else { flash("A Sleeper entry holds 8 picks at most."); return; }
  }
  store.set("draft", d);
}
function slipLine(p, s, n) {                          // typing Sleeper's line also corrects a pick already on the slip
  const d = draft(), k = d.picks.find(k => k.id === p.id && k.s === s); if (k) { k.line = n; store.set("draft", d); }
}
let flashT;
function flash(t) { const b = $("slip"); b.innerHTML = `<span>${esc(t)}</span>`; b.hidden = false; clearTimeout(flashT); flashT = setTimeout(() => { flashT = 0; slip(); }, 3000); }
function slip() {                                     // bar above the tabs while a slip is being built
  if (flashT) return;
  const b = $("slip"), n = draft().picks.length, show = n > 0 && last !== "picks";
  b.hidden = !show; if (show) b.innerHTML = `<a href="#picks"><b>${n} pick${n > 1 ? "s" : ""}</b><span>${n < 2 ? "Add at least one more" : "Finish this entry"}</span></a>`;
}

const pickName = k => `${SIDE[k.side]} than ${k.line} ${esc(S[k.s][1])}`;
function draftBlock() {
  const d = draft(); if (!d.picks.length) return "";
  const n = d.picks.length, flex = d.mode === "flex" && n > 2;
  return `<h2>New entry</h2><section class="card slipcard">${d.picks.map((k, i) => `<div class="pk" style="--pop:${pop(k.t)}">${logo(k.t)}<span><b>${esc(k.n)}</b><span class="dim">${esc(S[k.s][0])} · ${esc(abbr(k.t))} vs ${esc(abbr(k.opp))}</span></span><button class="x" data-drop="${i}" aria-label="Take ${esc(k.n)} off">✕</button>
    <span class="edit"><span class="seg">${["more", "less"].map(x => `<button data-side="${x}" data-i="${i}" aria-pressed="${k.side === x}">${SIDE[x]}</button>`).join("")}</span><label>Sleeper's line<input inputmode="decimal" autocomplete="off" data-dl="${i}" value="${k.line}"></label></span></div>`).join("")}
    <div class="form"><span class="seg"><button data-mode="max" aria-pressed="${!flex}">Max<small>Every pick must hit</small></button><button data-mode="flex" aria-pressed="${flex}" ${n < 3 ? "disabled" : ""}>Flex<small>${n < 3 ? "Needs 3 picks" : n < 5 ? "Can miss 1" : "Can miss 2"}</small></button></span>
    <div class="two-in"><label>You put in<input inputmode="decimal" autocomplete="off" placeholder="$10" data-df="put" value="${esc(d.put ?? "")}"></label><label>Sleeper pays<input inputmode="decimal" autocomplete="off" placeholder="$30" data-df="top" value="${esc(d.top ?? "")}"></label></div>
    <p class="dim">Copy the full payout Sleeper shows, including your own money back.</p><p class="err" id="err" role="alert"></p>
    <button class="btn go" data-do="log">Save this entry</button></div></section>`;
}
function logEntry() {
  const d = draft(), err = t => { $("err").textContent = t; }, put = num(d.put), top = num(d.top);
  if (d.picks.length < 2) return err("Add at least 2 picks. Open a player and tap More or Less.");
  if (teamsIn(d.picks) < 2) return err("Sleeper needs players from at least 2 different teams.");
  const bad = d.picks.find(k => !(typeof k.line === "number")); if (bad) return err(`Type a line for ${bad.n}.`);
  if (put == null) return err("Type how much you put in. Use 0 if it was free.");
  if (!top) return err("Type the payout Sleeper shows.");
  if (top < put) return err("The payout should be at least what you put in.");
  const e = {id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), made: Date.now(), mode: d.mode === "flex" && d.picks.length > 2 ? "flex" : "max", put, top, paid: null, picks: d.picks};
  if (!saveEntries([e, ...entries()])) return err("This phone wouldn't save it. Check that you aren't in private browsing.");
  store.set("draft", {picks: []}); navigator.storage?.persist?.().catch(() => {}); gradeAll(); render(); window.scrollTo(0, 0);
}

let fixing = null, sure = null;
const HEAD = {won: "Won", lost: "Lost", refund: "Refunded", wait: "Still going", check: "Needs you"};
function entryCard(e) {
  const t = settle(e), ask = t.is === "won" && t.paid == null, fix = fixing === e.id, net = t.paid != null ? t.paid - e.put : null;
  const word = (k, r) => r === "wait" ? (Date.now() < Date.parse(k.at) ? when(k.at, {weekday: "short", hour: "numeric", minute: "2-digit"}) : "Waiting for stats") : r === "check" ? "Check this one" : SAY[r];
  return `<section class="card en ${t.is}"><div class="top"><b>${HEAD[t.is]}</b><strong>${net != null ? money(net, 1) : ask ? "?" : ""}</strong></div>
  ${e.picks.map((k, i) => { const r = t.r[i]; return `<div class="pk" style="--pop:${pop(k.t)}">${logo(k.t)}<span><b>${esc(k.n)}</b><span class="dim">${pickName(k)}</span></span><span class="res ${r}">${k.x != null ? `<strong>${k.x}</strong>` : ""}${word(k, r)}</span>
    ${fix || r === "check" ? `<span class="edit"><span class="seg">${Object.keys(SAY).map(o => `<button data-ov="${o}" data-e="${esc(e.id)}" data-i="${i}" aria-pressed="${k.ov === o}">${SAY[o]}</button>`).join("")}</span></span>` : ""}</div>`; }).join("")}
  ${t.r.includes("check") ? `<p class="hint">The stats don't show ${t.r.filter(x => x === "check").length > 1 ? "these players" : "this player"} for that game. Look at your Sleeper entry, then tap what it says. Removed means Sleeper took the pick out.</p>` : ""}
  ${ask || (fix && t.is === "won") ? `<label class="paid">What did Sleeper pay you?<input inputmode="decimal" autocomplete="off" placeholder="$0" data-paid="${esc(e.id)}" value="${t.paid ?? ""}"></label>${ask ? `<p class="hint">A miss or a removed pick changes the payout, so copy it from Sleeper.</p>` : ""}` : ""}
  ${fix ? `<p class="hint">Use this if Sleeper graded a pick differently, like when a player got hurt early. Tap a choice again to go back to the stats.</p>` : ""}
  <div class="foot"><span class="dim">${e.mode === "flex" ? "Flex" : "Max"} · ${money(e.put)} in · pays ${money(e.top)}</span><span>${fix ? `<button data-del="${esc(e.id)}">${sure === e.id ? "Tap again to delete" : "Delete"}</button>` : ""}<button data-fix="${esc(e.id)}">${fix ? "Done" : "Fix"}</button></span></div></section>`;
}
function totals(all) {
  const s = {net: 0, put: 0, won: 0, lost: 0, side: {more: [0, 0], less: [0, 0]}, stat: {}};
  for (const e of all) {
    const t = settle(e);
    e.picks.forEach((k, i) => { if (t.r[i] !== "win" && t.r[i] !== "loss") return; const w = +(t.r[i] === "win"); for (const b of [s.side[k.side], s.stat[S[k.s][0]] ||= [0, 0]]) { b[0] += w; b[1]++; } });
    if (t.is === "won") s.won++; if (t.is === "lost") s.lost++;
    if (t.paid != null && t.is !== "refund") { s.put += e.put; s.net += t.paid - e.put; }
  }
  s.net = Math.round(s.net * 100) / 100; s.put = Math.round(s.put * 100) / 100;
  return s;
}
let allShown = 20;
V.picks = () => {
  const all = entries(), s = totals(all), open = [], done = [];
  for (const e of all) { const t = settle(e); (t.paid == null ? open : done).push(e); }
  const rate = ([w, n]) => `${w} of ${n} (${Math.round(w / n * 100)}%)`, rates = [["More picks", s.side.more], ["Less picks", s.side.less], ...Object.entries(s.stat).sort((a, b) => b[1][1] - a[1][1])].filter(r => r[1][1]);
  let h = `<h1>My picks</h1>`;
  if (all.length) h += `<section class="field sum" style="--pop:#4f94ff"><div class="big ${s.net < 0 ? "neg" : s.net > 0 ? "pos" : ""}"><strong>${money(s.net, 1)}</strong>${s.net < 0 ? "You're down" : s.net > 0 ? "You're up" : "Even"} so far</div><div class="trio"><div><strong>${s.won}</strong>Won</div><div><strong>${s.lost}</strong>Lost</div><div><strong>${money(s.put)}</strong>Put in</div></div></section>`;
  h += draftBlock();
  if (!all.length && !draft().picks.length) h += `<div class="card note"><b>Keep score of your Sleeper entries</b>Open a player, then tap More or Less under the line. Add 2 to 8 picks and save the entry here. The next morning, the app checks the stats and marks what hit.<div class="row"><a class="btn go" href="#games">Find a player</a></div></div>`;
  if (open.length) h += `<h2>Still open</h2>` + open.map(entryCard).join("");
  if (done.length) h += `<h2>Finished</h2>` + done.slice(0, allShown).map(entryCard).join("") + (done.length > allShown ? `<button class="more" data-do="moreEntries">Show more</button>` : "");
  if (rates.length) h += `<h2>How often your picks hit</h2><dl class="card">${rates.map(([n, r]) => `<div><dt>${esc(n)}</dt><dd>${rate(r)}</dd></div>`).join("")}</dl>`;
  h += `<h2>Backup</h2><div class="card note">Your picks live only on this phone. Deleting the app from your Home Screen can erase them, so save a copy now and then.<div class="row">${all.length ? `<button class="btn go" data-do="backup">Save a copy</button>` : ""}<label class="btn plain">Load a copy<input type="file" id="restore" accept=".json,application/json"></label></div><p id="bk" role="status"></p></div>
  <p class="dim">If betting stops being fun, call or text 1-800-GAMBLER. It's free and confidential.</p>`;
  return h;
};
async function backup() {
  const text = JSON.stringify({app: "nfl-props", v: 1, entries: entries(), teams: store.get("teams", []), saved: store.get("saved", [])});
  const f = new File([text], `nfl-props-picks-${new Date().toLocaleDateString("en-CA")}.json`, {type: "application/json"});
  if (navigator.canShare?.({files: [f]})) { try { await navigator.share({files: [f]}); return; } catch (x) { if (x.name === "AbortError") return; } }
  const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
}
function clean(e) {                                   // a copy comes from a file, so trust nothing in it
  const n = v => typeof v === "number" && isFinite(v) && v >= 0, has = (o, k) => typeof k === "string" && Object.hasOwn(o, k);
  if (!e || typeof e.id !== "string" || !/^[a-z0-9]{4,24}$/.test(e.id) || !n(e.put) || !n(e.top) || !Array.isArray(e.picks) || e.picks.length < 2 || e.picks.length > 8) return null;
  const picks = e.picks.map(k => k && typeof k.id === "string" && typeof k.n === "string" && has(TEAMS, k.t) && has(TEAMS, k.opp) && has(S, k.s) && n(k.line) && has(SIDE, k.side) && n(k.y) && n(k.w) && !isNaN(Date.parse(k.at))
    ? {id: k.id.slice(0, 20), n: k.n.slice(0, 60), t: k.t, s: k.s, line: k.line, side: k.side, y: k.y, w: k.w, opp: k.opp, at: String(k.at), ...(typeof k.x === "number" && isFinite(k.x) ? {x: k.x} : {}), ...(has(SAY, k.ov) ? {ov: k.ov} : {})} : null);
  return picks.includes(null) ? null : {id: e.id, made: n(e.made) ? e.made : 0, mode: e.mode === "flex" ? "flex" : "max", put: e.put, top: e.top, paid: n(e.paid) ? e.paid : null, picks};
}
async function restore(file) {
  const tell = t => { $("bk").textContent = t; };
  let j; try { j = JSON.parse(await file.text()); } catch { return tell("That file isn't a copy from this app."); }
  if (j?.app !== "nfl-props" || !Array.isArray(j.entries)) return tell("That file isn't a copy from this app.");
  const have = entries(), ids = new Set(have.map(e => e.id)), add = j.entries.map(clean).filter(e => e && !ids.has(e.id) && ids.add(e.id)), bad = j.entries.filter(e => !clean(e)).length;
  if (!saveEntries([...have, ...add].sort((a, b) => b.made - a.made))) return tell("This phone wouldn't save it.");
  const join = (k, ok) => { if (Array.isArray(j[k])) store.set(k, [...new Set([...store.get(k, []), ...j[k].filter(ok)])]); };
  join("teams", t => typeof t === "string" && Object.hasOwn(TEAMS, t)); join("saved", i => typeof i === "string" && byId.has(i));
  gradeAll(); keep(() => {}); tell(`Added ${add.length} ${add.length === 1 ? "entry" : "entries"}.${bad ? ` ${bad} couldn't be read.` : add.length < j.entries.length ? " The rest were already here." : ""}`);
}

const editEntry = (id, f) => keep(() => { const a = entries(), e = a.find(x => x.id === id); if (e) { f(e); saveEntries(a); } });
const editDraft = f => { const d = draft(); f(d); store.set("draft", d); };
document.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b || !D) return; const d = b.dataset;
  if (d.pick) { const p = byId.get(last.slice(2)); keep(() => togglePick(p, stat[p.id] || mainStat(p), d.pick, +d.line)); }
  else if (d.drop) keep(() => editDraft(x => x.picks.splice(+d.drop, 1)));
  else if (d.side) keep(() => editDraft(x => { x.picks[+d.i].side = d.side; }));
  else if (d.mode) keep(() => editDraft(x => { x.mode = d.mode; }));
  else if (d.do === "log") logEntry();
  else if (d.fix) keep(() => { fixing = fixing === d.fix ? null : d.fix; sure = null; });
  else if (d.ov) { fixing = d.e; editEntry(d.e, x => { const k = x.picks[+d.i]; if (k.ov === d.ov) delete k.ov; else k.ov = d.ov; x.paid = null; }); }
  else if (d.del) keep(() => { if (sure === d.del) { saveEntries(entries().filter(x => x.id !== d.del)); sure = fixing = null; } else sure = d.del; });
  else if (d.do === "moreEntries") keep(() => { allShown += 40; });
  else if (d.do === "backup") backup();
});
document.addEventListener("input", e => {             // save while typing, without redrawing under the keyboard
  const d = e.target.dataset;
  if (d.df) editDraft(x => { x[d.df] = e.target.value; });
  else if (d.dl) editDraft(x => { x.picks[+d.dl].line = num(e.target.value); });
});
document.addEventListener("change", e => {
  if (e.target.id === "restore") { const f = e.target.files[0]; e.target.value = ""; if (f) restore(f); }
  else if (e.target.dataset.paid) { const v = num(e.target.value); editEntry(e.target.dataset.paid, x => { x.paid = v; }); }
});
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches("[data-dl],[data-df],[data-paid]")) e.target.blur(); });
