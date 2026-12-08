// Writes how-it-works-light.svg and how-it-works-dark.svg beside this file: the README's
// diagram of the factory's flow. Run with `node docs/how-it-works.mjs` after changing it.
//
// The SVGs animate with SMIL only, because GitHub shows a README's images without running
// scripts. A reader who asks for reduced motion sees the still final frame instead.
// `--at <seconds>` writes a preview frozen at that moment of the loop, for screenshots.

import { writeFileSync } from "node:fs";
import { join } from "node:path";

const atIndex = process.argv.indexOf("--at");
const AT = atIndex > 0 ? Number(process.argv[atIndex + 1]) : null;
const OUT_DIR = AT === null ? import.meta.dirname : process.argv[atIndex + 2] ?? import.meta.dirname;

const W = 1200;
const H = 690;

const THEMES = {
  light: {
    card: "#f6f8fa", cardLine: "#d0d7de", lane: "#ffffff", laneLine: "#d8dee4",
    text: "#1f2328", muted: "#59636e", faint: "#c8d1da", station: "#ffffff", stationLine: "#afb8c1",
    accent: "#0969da", accentFill: "#ddf4ff", green: "#1a7f37", greenFill: "#dafbe1",
    red: "#cf222e", redFill: "#ffebe9", lock: "#9a6700", lockFill: "#fff8c5", halo: 0.18,
  },
  dark: {
    card: "#161b22", cardLine: "#30363d", lane: "#0d1117", laneLine: "#21262d",
    text: "#e6edf3", muted: "#9198a1", faint: "#3d444d", station: "#0d1117", stationLine: "#3d444d",
    accent: "#4493f8", accentFill: "#0d2847", green: "#3fb950", greenFill: "#0f2d18",
    red: "#f85149", redFill: "#3a1418", lock: "#d29922", lockFill: "#2e2309", halo: 0.28,
  },
};

// Three lanes, one per actor. Stations sit in seven columns.
const LANES = [
  { id: "you", name: "You", sub: "approve, answer", y: 76, h: 124 },
  { id: "agents", name: "Agents (LLM)", sub: "propose, never clear", y: 212, h: 124 },
  { id: "lean", name: "Lean", sub: "decides", y: 348, h: 124 },
];
const mid = (lane) => LANES.find((l) => l.id === lane).y + 62;
const C0 = 252;
const STEP = 140;
const col = (i) => C0 + STEP * i;
const SW = 124; // station width
const SH = 84; // station height
const HALF = STEP / 2;

const STATIONS = {
  s1: { n: "1", lane: "you", c: 0, title: ["Goals in", "plain words"], sub: "goals.md", mono: true },
  s2: { n: "2", lane: "agents", c: 1, title: ["Goals in Lean"], sub: "Spec.lean", mono: true },
  s3: { n: "3", lane: "agents", c: 2, title: ["Read back by a", "fresh reader"], sub: "never saw step 1" },
  s4: { n: "4", lane: "lean", c: 3, title: ["Decides rows", "of behaviour"], sub: "rows.json", mono: true },
  s4y: { n: "4", lane: "you", c: 3, title: ["Answer each", "row, blind"], sub: "allow · forbid", mono: true },
  s5: { n: "5", lane: "you", c: 4, title: ["Approve and", "freeze"], sub: "frozen.sha256", mono: true },
  s6: { n: "6", lane: "agents", c: 5, title: ["Code and", "proofs"], sub: "probed first" },
  s7: { n: "7", lane: "lean", c: 6, title: ["The gate"], sub2: ["builds, audits,", "checks again"] },
};
const centre = (s) => [col(STATIONS[s].c), mid(STATIONS[s].lane)];
const rectOf = (s) => { const [x, y] = centre(s); return { x: x - SW / 2, y: y - SH / 2, w: SW, h: SH }; };

// The token's route, through each station's centre, then the red loop and the second pass.
const ROUTE = [];
const stopAt = {}; // route index of each visit
function visit(key, s) { ROUTE.push(centre(s)); stopAt[key] = ROUTE.length - 1; }
function drop(fromCol, toLane) { const x = col(fromCol) + HALF; ROUTE.push([x, ROUTE.at(-1)[1]], [x, mid(toLane)]); }
visit("s1", "s1");
drop(0, "agents"); visit("s2", "s2");
visit("s3", "s3");
drop(2, "lean"); visit("s4", "s4");
drop(3, "you"); visit("s5", "s5");
drop(4, "agents"); visit("s6", "s6");
drop(5, "lean"); visit("s7red", "s7");
const LOOP_Y = 490;
const loopStart = ROUTE.length - 1;
ROUTE.push([col(6), LOOP_Y], [col(5), LOOP_Y]); visit("s6again", "s6");
const loopEnd = ROUTE.length - 1;
drop(5, "lean"); visit("s7green", "s7");

// A polyline with rounded corners, its SVG path and the distance along it of every vertex.
function rounded(points, radius) {
  const dist = [0];
  let d = `M${points[0][0]} ${points[0][1]}`;
  let length = 0;
  let at = points[0];
  for (let i = 1; i < points.length; i += 1) {
    const p = points[i];
    const next = points[i + 1];
    const u = unit(at, p);
    const segment = Math.hypot(p[0] - at[0], p[1] - at[1]);
    const w = next ? unit(p, next) : null;
    const turns = w && Math.abs(u[0] * w[1] - u[1] * w[0]) > 0.5;
    if (!turns) {
      d += ` L${p[0]} ${p[1]}`;
      length += segment;
      dist.push(length);
      at = p;
      continue;
    }
    const r = radius;
    const a = [p[0] - u[0] * r, p[1] - u[1] * r];
    const b = [p[0] + w[0] * r, p[1] + w[1] * r];
    const sweep = u[0] * w[1] - u[1] * w[0] > 0 ? 1 : 0;
    d += ` L${fmt(a[0])} ${fmt(a[1])} A${r} ${r} 0 0 ${sweep} ${fmt(b[0])} ${fmt(b[1])}`;
    length += segment - r;
    dist.push(length + (Math.PI * r) / 4); // the corner's midpoint stands for the vertex
    length += (Math.PI * r) / 2;
    at = b;
  }
  return { d, dist, length };
}
function unit(a, b) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }
const fmt = (v) => Number(v.toFixed(2));

const route = rounded(ROUTE, 7);
const loopRoute = rounded(ROUTE.slice(loopStart, loopEnd + 1), 10);
const mainRoute = rounded(ROUTE.slice(0, loopStart + 1), 7);

// The timeline: a pause at each visit, a constant speed between them.
const SPEED = 330; // units per second
const PAUSE = { s1: 1.1, s2: 0.9, s3: 1.0, s4: 1.8, s5: 1.4, s6: 1.0, s7red: 1.3, s6again: 0.9, s7green: 3.6 };
const order = ["s1", "s2", "s3", "s4", "s5", "s6", "s7red", "s6again", "s7green"];
const keyTimes = [];
const keyPoints = [];
const arrive = {};
const leave = {};
let t = 0;
order.forEach((key, i) => {
  const at = route.dist[stopAt[key]] / route.length;
  if (i > 0) t += (route.dist[stopAt[key]] - route.dist[stopAt[order[i - 1]]]) / SPEED;
  arrive[key] = t;
  keyTimes.push(t); keyPoints.push(at);
  t += PAUSE[key];
  leave[key] = t;
  keyTimes.push(t); keyPoints.push(at);
});
const FADE_OUT = 0.6;
const T = Number((t + FADE_OUT + 0.3).toFixed(2));
keyTimes.push(T); keyPoints.push(1);

// Where the token is at time s, for its visibility and for the time it reaches a station's edge.
function pointAt(s) {
  let i = 1;
  while (i < keyTimes.length && keyTimes[i] < s) i += 1;
  const t0 = keyTimes[i - 1];
  const t1 = keyTimes[i] ?? T;
  const f = t1 > t0 ? (s - t0) / (t1 - t0) : 0;
  const p = keyPoints[i - 1] + ((keyPoints[i] ?? 1) - keyPoints[i - 1]) * f;
  return alongPolyline(p * route.length);
}
function alongPolyline(distance) {
  let i = 1;
  while (i < route.dist.length - 1 && route.dist[i] < distance) i += 1;
  const a = ROUTE[i - 1];
  const b = ROUTE[i];
  const span = route.dist[i] - route.dist[i - 1];
  const f = span > 0 ? Math.min(1, Math.max(0, (distance - route.dist[i - 1]) / span)) : 0;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}
const inside = ([x, y]) => Object.keys(STATIONS).some((s) => { const r = rectOf(s); return x > r.x + 2 && x < r.x + r.w - 2 && y > r.y + 2 && y < r.y + r.h - 2; });

// The first moment after `from` the token enters a station: when the station lights.
function entersAt(from, to) {
  for (let s = from; s <= to; s += 0.01) if (inside(pointAt(s))) return Number(s.toFixed(2));
  return to;
}
const lit = {};
order.forEach((key, i) => { lit[key] = i === 0 ? 0 : entersAt(leave[order[i - 1]], arrive[key]); });

// A discrete visibility schedule for the token: hidden inside a station.
const tokenVis = [];
let last = null;
for (let s = 0; s < T; s += 0.01) {
  const v = inside(pointAt(s)) ? 0 : 1;
  if (v !== last) { tokenVis.push([Number(s.toFixed(2)), v]); last = v; }
}

// SMIL helpers. Every animation has the same duration and repeats, so they stay in step.
const begin = AT === null ? "0s" : `${-AT}s`;
const kt = (times) => times.map((s) => Number((s / T).toFixed(4))).join(";");
// An opacity that is 0 until `on`, fades in, holds, and fades out before the loop restarts.
function fadeIn(on, off = T - FADE_OUT - 0.3, rise = 0.3) {
  const times = [0, on, Math.min(on + rise, off - 0.01), off, Math.min(off + FADE_OUT, T - 0.01), T];
  return `<animate attributeName="opacity" dur="${T}s" begin="${begin}" repeatCount="indefinite" keyTimes="${kt(times)}" values="0;0;1;1;0;0"/>`;
}
function steps(points) {
  // points: [[time, value], ...] starting at time 0, held until the next.
  const times = points.map(([s]) => s);
  const values = points.map(([, v]) => v);
  return `<animate attributeName="opacity" dur="${T}s" begin="${begin}" repeatCount="indefinite" calcMode="discrete" keyTimes="${kt(times)}" values="${values.join(";")}"/>`;
}
function reveal(from, to, off = T - FADE_OUT - 0.3) {
  const times = [0, from, to, off, Math.min(off + FADE_OUT, T - 0.01), T];
  return `<animate attributeName="stroke-dashoffset" dur="${T}s" begin="${begin}" repeatCount="indefinite" keyTimes="${kt(times)}" values="1;1;0;0;0;1"/>`
    + `<animate attributeName="opacity" dur="${T}s" begin="${begin}" repeatCount="indefinite" keyTimes="${kt(times)}" values="1;1;1;1;0;0"/>`;
}

function esc(text) { return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

function render(theme) {
  const c = THEMES[theme];
  const out = [];
  const add = (s) => out.push(s);
  add(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="t d">`);
  add(`<title id="t">How the factory turns a sentence into a green verdict</title>`);
  add(`<desc id="d">Three lanes: you, the agents, and Lean. 1, you write the goals in plain words. 2, an agent writes them in Lean. 3, a fresh reader that never saw your words reads the Lean back. 4, Lean decides rows of behaviour and you answer the same rows blind; they must agree. 5, you approve and the goals freeze. 6, agents write the code and the proofs. 7, the gate builds, audits and has Lean's kernel check again. A red verdict goes back to the agents; a green verdict says, in the model: every goal proved as approved, only three standard axioms, checked again by Lean's kernel, your rows decided as you answered.</desc>`);
  add(`<style>
text{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;fill:${c.text}}
.mono{font-family:ui-monospace,SFMono-Regular,"SF Mono",Menlo,Consolas,monospace}
.muted{fill:${c.muted}}
.s{display:none}
@media (prefers-reduced-motion:reduce){.a{display:none}.s{display:inline}}
</style>`);
  add(`<defs><filter id="glow" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="3"/></filter></defs>`);

  // The card.
  add(`<rect x="8" y="8" width="${W - 16}" height="${H - 16}" rx="16" fill="${c.card}" stroke="${c.cardLine}"/>`);
  add(`<text x="40" y="50" class="mono muted" font-size="13">Fig 1</text>`);
  add(`<text x="${W - 40}" y="50" text-anchor="end" font-size="17" font-weight="600">From your sentence to a green verdict</text>`);

  // Lanes.
  for (const lane of LANES) {
    add(`<rect x="24" y="${lane.y}" width="${W - 48}" height="${lane.h}" rx="12" fill="${c.lane}" stroke="${c.laneLine}"/>`);
    add(`<text x="44" y="${lane.y + lane.h / 2 - 4}" font-size="16" font-weight="600">${esc(lane.name)}</text>`);
    add(`<text x="44" y="${lane.y + lane.h / 2 + 16}" font-size="12" class="muted">${esc(lane.sub)}</text>`);
  }

  // The route, faint; the red loop, dashed; the agreement link between the two step 4s.
  add(`<path d="${mainRoute.d}" fill="none" stroke="${c.faint}" stroke-width="2" stroke-linejoin="round"/>`);
  add(`<path d="${loopRoute.d}" fill="none" stroke="${c.red}" stroke-opacity="0.45" stroke-width="2" stroke-dasharray="5 5"/>`);
  const [x4, y4y] = centre("s4y");
  const [, y4] = centre("s4");
  add(`<path d="M${x4} ${y4y + SH / 2} V${y4 - SH / 2}" stroke="${c.faint}" stroke-width="2" stroke-dasharray="3 5" fill="none"/>`);

  // The lit route, revealed as the token passes; the red loop lit while the token goes round it.
  // The reveal follows the token: the same key times and points, so it never runs ahead.
  add(`<g class="a"><path d="${route.d}" fill="none" stroke="${c.accent}" stroke-width="2.5" stroke-linejoin="round" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1">`
    + `<animate attributeName="stroke-dashoffset" dur="${T}s" begin="${begin}" repeatCount="indefinite" keyTimes="${kt(keyTimes)}" values="${keyPoints.map((p) => fmt(1 - p)).join(";")}"/>`
    + `<animate attributeName="opacity" dur="${T}s" begin="${begin}" repeatCount="indefinite" keyTimes="${kt([0, T - FADE_OUT - 0.3, T - 0.3, T])}" values="1;1;0;0"/></path>`);
  add(`<path d="${loopRoute.d}" fill="none" stroke="${c.red}" stroke-width="2.5" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1">${reveal(leave.s7red, arrive.s6again)}</path></g>`);
  add(`<g class="s"><path d="${route.d}" fill="none" stroke="${c.accent}" stroke-width="2.5" stroke-linejoin="round"/><path d="${loopRoute.d}" fill="none" stroke="${c.red}" stroke-width="2.5"/></g>`);
  add(`<text x="${(col(5) + col(6)) / 2}" y="${LOOP_Y + 20}" text-anchor="middle" font-size="12" fill="${c.red}" style="fill:${c.red}">red: back to the agents</text>`);

  // The agreement badge, in the agents' lane between the two step 4s.
  const [bx, by] = [x4, mid("agents")];
  add(`<rect x="${bx - 44}" y="${by - 15}" width="88" height="30" rx="15" fill="${c.lane}" stroke="${c.faint}" stroke-dasharray="3 3"/>`);
  add(`<text x="${bx}" y="${by + 5}" text-anchor="middle" font-size="13" class="muted">agree?</text>`);
  const agreeOn = lit.s4 + 0.7;
  const badge = `<rect x="${bx - 44}" y="${by - 15}" width="88" height="30" rx="15" fill="${c.greenFill}" stroke="${c.green}" stroke-width="1.5"/><text x="${bx}" y="${by + 5}" text-anchor="middle" font-size="13" font-weight="600" style="fill:${c.green}">✓ agree</text>`;
  add(`<g class="a" opacity="0">${fadeIn(agreeOn)}${badge}</g><g class="s">${badge}</g>`);

  // Stations: a card, its lit overlay, its number, its words.
  const litAt = { s1: lit.s1, s2: lit.s2, s3: lit.s3, s4: lit.s4, s4y: lit.s4 + 0.35, s5: lit.s5, s6: lit.s6 };
  for (const [key, s] of Object.entries(STATIONS)) {
    const r = rectOf(key);
    add(`<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="10" fill="${c.station}" stroke="${c.stationLine}"/>`);
    if (key === "s7") {
      const red = `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="10" fill="${c.redFill}" stroke="${c.red}" stroke-width="2"/>`;
      const green = `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="10" fill="${c.greenFill}" stroke="${c.green}" stroke-width="2"/>`;
      add(`<g class="a" opacity="0">${fadeIn(lit.s7red, leave.s7red + 0.4, 0.2)}${red}</g>`);
      add(`<g class="a" opacity="0">${fadeIn(lit.s7green, T - FADE_OUT - 0.3, 0.25)}${green}</g><g class="s">${green}</g>`);
    } else {
      const on = `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="10" fill="${c.accentFill}" stroke="${c.accent}" stroke-width="2"/>`;
      add(`<g class="a" opacity="0">${fadeIn(litAt[key])}${on}</g><g class="s">${on}</g>`);
    }
    add(`<circle cx="${r.x + 14}" cy="${r.y + 2}" r="10.5" fill="${c.card}" stroke="${c.stationLine}" stroke-width="1.5"/>`);
    add(`<text x="${r.x + 14}" y="${r.y + 6.5}" text-anchor="middle" font-size="12" font-weight="700">${s.n}</text>`);
    const [cx] = centre(key);
    const lines = s.title;
    const top = r.y + (lines.length === 1 ? 38 : 32);
    lines.forEach((line, i) => add(`<text x="${cx}" y="${top + i * 18}" text-anchor="middle" font-size="14.5" font-weight="600">${esc(line)}</text>`));
    if (s.sub) add(`<text x="${cx}" y="${r.y + r.h - 12}" text-anchor="middle" font-size="12" class="muted${s.mono ? " mono" : ""}">${esc(s.sub)}</text>`);
    if (s.sub2) s.sub2.forEach((line, i) => add(`<text x="${cx}" y="${r.y + 56 + i * 15}" text-anchor="middle" font-size="12" class="muted">${esc(line)}</text>`));
  }

  // Locks: the goals and the rows freeze at step 5.
  for (const key of ["s1", "s2", "s4", "s4y"]) {
    const r = rectOf(key);
    const x = r.x + r.w - 14;
    const y = r.y + 2;
    const lock = `<g transform="translate(${x} ${y})"><circle r="11" fill="${c.lockFill}" stroke="${c.lock}" stroke-width="1.5"/><path d="M-3.5 -1.5 V-4 a3.5 3.5 0 0 1 7 0 V-1.5" fill="none" stroke="${c.lock}" stroke-width="1.6"/><rect x="-5" y="-1.5" width="10" height="7.5" rx="1.5" fill="${c.lock}"/></g>`;
    add(`<g class="a" opacity="0">${fadeIn(lit.s5 + 0.5)}${lock}</g><g class="s">${lock}</g>`);
  }

  // The lamp on the gate.
  const g = rectOf("s7");
  const lamp = (fill) => `<circle cx="${g.x + g.w - 15}" cy="${g.y + 15}" r="6.5" fill="${fill}"/>`;
  add(lamp(c.faint));
  add(`<g class="a" opacity="0">${fadeIn(lit.s7red, leave.s7red + 0.4, 0.15)}<circle cx="${g.x + g.w - 15}" cy="${g.y + 15}" r="11" fill="${c.red}" opacity="${c.halo}" filter="url(#glow)"/>${lamp(c.red)}</g>`);
  const greenLamp = `<circle cx="${g.x + g.w - 15}" cy="${g.y + 15}" r="11" fill="${c.green}" opacity="${c.halo}" filter="url(#glow)"/>${lamp(c.green)}`;
  add(`<g class="a" opacity="0">${fadeIn(lit.s7green, T - FADE_OUT - 0.3, 0.15)}${greenLamp}</g><g class="s">${greenLamp}</g>`);

  // The token.
  const tokenOpacity = steps(tokenVis);
  add(`<g class="a"><g>${tokenOpacity}<circle r="12" fill="${c.accent}" opacity="${c.halo}" filter="url(#glow)"/><circle r="6" fill="${c.accent}"/><circle r="2.2" fill="${c.card}"/>`
    + `<animateMotion dur="${T}s" begin="${begin}" repeatCount="indefinite" calcMode="linear" path="${route.d}" keyTimes="${kt(keyTimes)}" keyPoints="${keyPoints.map((p) => Number(p.toFixed(5))).join(";")}"/></g></g>`);

  // What a green verdict says, lit one by one after the green.
  const FY = 532;
  add(`<line x1="40" y1="${FY - 14}" x2="${W - 40}" y2="${FY - 14}" stroke="${c.cardLine}"/>`);
  add(`<text x="40" y="${FY + 14}" font-size="14" font-weight="600">A green verdict says, in the model:</text>`);
  const CHIPS = ["every goal proved as approved", "only 3 standard axioms", "checked again by Lean's kernel", "rows decided as you answered"];
  const chipW = 272;
  CHIPS.forEach((label, i) => {
    const x = 40 + i * (chipW + 12);
    const y = FY + 28;
    add(`<rect x="${x}" y="${y}" width="${chipW}" height="36" rx="18" fill="${c.lane}" stroke="${c.laneLine}"/>`);
    add(`<text x="${x + 38}" y="${y + 23}" font-size="13.5" class="muted">${esc(label)}</text>`);
    add(`<circle cx="${x + 20}" cy="${y + 18}" r="8" fill="none" stroke="${c.faint}" stroke-width="1.5"/>`);
    const on = `<rect x="${x}" y="${y}" width="${chipW}" height="36" rx="18" fill="${c.greenFill}" stroke="${c.green}" stroke-width="1.5"/>`
      + `<circle cx="${x + 20}" cy="${y + 18}" r="9" fill="${c.green}"/><path d="M${x + 15.5} ${y + 18.5} l3 3 l6 -6.5" fill="none" stroke="${c.card}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
      + `<text x="${x + 38}" y="${y + 23}" font-size="13.5" font-weight="600">${esc(label)}</text>`;
    add(`<g class="a" opacity="0">${fadeIn(lit.s7green + 0.35 + i * 0.3)}${on}</g><g class="s">${on}</g>`);
  });

  // The footer: who does what, and the readout.
  const BY = H - 32;
  add(`<text x="40" y="${BY}" font-size="13" class="muted">Agents propose and may block. Only Lean clears. You approve the goals and answer the rows.</text>`);
  add(`<g class="a">${steps([[0, 1], [lit.s7red, 0]])}<text x="${W - 40}" y="${BY}" text-anchor="end" font-size="13" class="mono muted">the gate has not run</text></g>`);
  add(`<g class="a" opacity="0">${steps([[0, 0], [lit.s7red, 1], [lit.s7green, 0]])}<text x="${W - 40}" y="${BY}" text-anchor="end" font-size="14" font-weight="700" class="mono" style="fill:${c.red}">VERDICT red</text></g>`);
  const greenText = `<text x="${W - 40}" y="${BY}" text-anchor="end" font-size="14" font-weight="700" class="mono" style="fill:${c.green}">VERDICT green</text>`;
  add(`<g class="a" opacity="0">${steps([[0, 0], [lit.s7green, 1], [T - FADE_OUT, 0]])}${greenText}</g><g class="s">${greenText}</g>`);

  add(`</svg>`);
  return out.join("\n") + "\n";
}

for (const theme of Object.keys(THEMES)) {
  const name = AT === null ? `how-it-works-${theme}.svg` : `preview-${theme}-${AT}.svg`;
  writeFileSync(join(OUT_DIR, name), render(theme));
}
console.log(`loop ${T}s; lit at ${JSON.stringify(lit)}`);
