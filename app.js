/* CrossHive. Copyright (c) 2026 Matt Baker. All rights reserved. See LICENSE.txt. */
{
const $ = id => document.getElementById(id);
const BANK = Engine.parse(window.RINGER_BANK), BYNAME = new Map(BANK.cats.map(c => [c.name, c]));
const TIMES = [[15, '15s'], [20, '20s'], [30, '30s'], [45, '45s'], [0, 'None']], LENS = [[5, '5'], [10, '10'], [15, '15']];
const LEVELS = [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']], MODES = [['swap', 'One new'], ['new', 'All new']];
const POINTS = 10; // every question, all or nothing
const EXTRA = 5, PANGRAM = 10; // the two bonuses, both off unless chosen in Settings, never in Today's Round
const RECENT = 300; // a clue does not come back until this many others have been asked
// Labels go by the share of questions answered.
const LABELS = [[0, 'Just hatched'], [.2, 'Abuzz'], [.4, 'Busy bee'], [.6, 'Making honey'], [.8, 'Pure gold'], [.9, 'Hive mind'], [1, 'Bee’s knees']];
// Today's round is the same for everyone and can be played once a day. It is
// Easy Monday to Thursday, Medium Friday and Saturday, Hard Sunday, by the date on the player's device.
const DAILY = { n: 10, time: 30, letters: 'swap' };
const dailyLevel = day => ['hard', 'easy', 'easy', 'easy', 'easy', 'medium', 'medium'][new Date(day + 'T12:00').getDay()];

/* ---------- saved on this device ----------
   The keys still start with the game's first name, so nothing saved is lost. */
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('ringer.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ringer.' + k, JSON.stringify(v)); } catch {} },
};
const prefs = Object.assign({ time: 45, len: 10, level: 'medium', letters: 'swap', theme: '', sound: true, extra: false, pangram: false, secs: false }, store.get('prefs', {}));
if (!TIMES.some(t => t[0] === prefs.time)) prefs.time = 45;
const savePrefs = () => store.set('prefs', prefs);
// Answers the group ruled correct join the bank on this device. They do
// not count in today's round, where everyone's list has to match.
const house = store.get('house', {});
for (const [name, words] of Object.entries(house)) for (const w of words) addHouse(name, w);
function addHouse(name, w) { const c = BYNAME.get(name); if (c && !c.all.has(w)) c.all.set(w, { text: w.toLowerCase(), key: w, tier: 3, house: true }); }

/* ---------- sound ---------- */
let ac;
function tone(freq, at, dur, vol, type = 'sine') {
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at;
  o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
}
function play(name) {
  if (!prefs.sound) return;
  try {
    ac ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state !== 'running') ac.resume();
    // A desk bell for a right answer: a strike plus inharmonic partials.
    if (name === 'bell') [[1320, .22], [2640, .1], [3564, .07], [5280, .03]].forEach(([f, v]) => tone(f, 0, 1.3, v));
    if (name === 'full') [0, .13, .26].forEach(d => [[1320, .2], [2640, .09], [3564, .06]].forEach(([f, v]) => tone(f, d, 1.2, v)));
    if (name === 'no') tone(150, 0, .16, .22, 'triangle');
    if (name === 'time') { tone(330, 0, .25, .18, 'triangle'); tone(220, .18, .5, .18, 'triangle'); }
    if (name === 'tick') tone(900, 0, .04, .09, 'square');
    if (name === 'swap') { tone(420, 0, .1, .07); tone(640, .09, .14, .07); }
  } catch {}
}

/* ---------- the ring ---------- */
const spot = i => i === 0 ? [0, 0] : [Math.sin((i - 1) * Math.PI / 3) * 31.5, -Math.cos((i - 1) * Math.PI / 3) * 31.5];
function place(el, i) { const [x, y] = spot(i); el.style.setProperty('--x', x + 'cqw'); el.style.setProperty('--y', y + 'cqw'); el.classList.toggle('mid', i === 0); el.style.zIndex = i === 0 ? 2 : 1; }
function disc(host, ch, i, tag) { const el = document.createElement(tag); el.className = 'disc'; el.textContent = ch; el.dataset.ch = ch; place(el, i); host.append(el); return el; }
const wait = ms => new Promise(r => setTimeout(r, ms));
const HUES = [285, 325, 0, 30, 150, 185, 225, 255, 305, 345];
const hue = i => document.documentElement.style.setProperty('--h', HUES[i % HUES.length]);

/* The logo plays a tiny round by the real rules. Each step names the letter
   that arrives in the center, the one that leaves, and the word then spelled;
   after the sixth step the ring is back where it began. */
const LOGO = [['I', 'Y', 'HIVE'], ['C', 'S', 'CHOIR'], ['S', 'V', 'HEROICS'], ['N', 'I', 'HERON'], ['Y', 'C', 'HONEY'], ['V', 'N', 'SHOVE']];
const calmMotion = matchMedia('(prefers-reduced-motion:reduce)').matches;
const logo = [...'IVHSOER'].map((c, i) => disc($('logo'), c, i, 'span')), trace = $('logo').querySelector('.trace'), logoArc = $('logo').querySelector('.left');
let logoRun = 0, logoStep = 0;
if (!calmMotion) logo.forEach(d => d.classList.add('seed'));
const traceTo = n => trace.setAttribute('d', [...LOGO[logoStep][2]].slice(0, n).map((c, k) => { const [x, y] = spot(logo.findIndex(d => d.dataset.ch === c)); return (k ? 'L' : 'M') + (50 + x).toFixed(1) + ' ' + (50 + y).toFixed(1); }).join(''));
const light = c => logo.find(d => d.dataset.ch === c).classList.add('lit');
function runClock(ms) { logoArc.style.transition = 'none'; logoArc.style.strokeDashoffset = 0; logoArc.getBoundingClientRect(); logoArc.style.transition = `stroke-dashoffset ${ms}ms linear`; logoArc.style.strokeDashoffset = -100; }
async function playLogo() {
  const me = ++logoRun, on = () => me === logoRun && !$('home').hidden && !document.hidden;
  const clear = () => { logo.forEach(d => d.classList.remove('lit')); trace.style.opacity = 0; };
  if (calmMotion) { [...LOGO[0][2]].forEach(light); traceTo(4); return; }
  clear(); await wait(120); if (!on()) return;
  if (logo.some(d => d.classList.contains('seed'))) { for (const d of logo) { d.classList.remove('seed'); await wait(75); } await wait(500); }
  while (on()) {
    const w = LOGO[logoStep][2];
    runClock(900 + w.length * 300 + 1700);
    await wait(900); if (!on()) return;
    trace.style.transition = 'none'; trace.style.opacity = 1; trace.setAttribute('d', '');
    for (let k = 1; k <= w.length; k++) { light(w[k - 1]); traceTo(k); await wait(300); if (!on()) return; }
    trace.style.transition = '';
    await wait(1700); if (!on()) return;
    clear(); await wait(450); if (!on()) return;
    const next = (logoStep + 1) % LOGO.length, [inn, out] = LOGO[next], k = logo.findIndex(d => d.dataset.ch === out), el = logo[k];
    el.classList.add('gone'); await wait(380);
    logo[k] = logo[0]; place(logo[k], k); logo[0] = el; el.classList.add('new'); el.classList.remove('gone'); el.textContent = el.dataset.ch = inn; place(el, 0);
    el.getBoundingClientRect(); el.classList.remove('new'); logoStep = next;
  }
}

/* ---------- a round ----------
   G is everything about the round in play, as plain data, so it can be saved
   and resumed if the phone drops the app from memory. G.tiles lists the seven
   tiles by position, center first; G.typed lists the ids of the tiles used. */
let G = null, running = false, busy = false, last = 0, ticked = 0, raf = 0, els = new Map();
const cap = w => w[0].toUpperCase() + w.slice(1);
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, today = () => ymd(new Date());
const dayBefore = s => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() - 1); return ymd(d); };
const Q = () => G.qs[G.i], C = () => BYNAME.get(Q().cat);
const save = () => G.daily ? store.set('daily7', { date: G.daily, round: G }) : store.set('round4', G);
const todays = () => { const d = store.get('daily7', null); return d && d.date === today() ? d : null; };
const tile = id => G.tiles.find(t => t.id === id);
const word = () => G.typed.map(id => tile(id).ch).join('');

function show(id) { for (const s of ['home', 'options', 'game', 'end']) $(s).hidden = s !== id; document.body.classList.toggle('calm', id === 'home' || id === 'options'); if (id !== 'game') $('kb').blur(); scrollTo(0, 0); if (id === 'home') home(); }
const sub = (id, text) => $(id).querySelector('small').textContent = text;
function home() {
  hue(0);
  const free = store.get('round4', null), d = todays();
  $('resume').hidden = !free; $('home').classList.toggle('resumable', !!free);
  if (free) sub('resume', `Clue ${Math.min(free.log.length + 1, free.qs.length)} of ${free.qs.length}, ${free.score} points`);
  $('play').className = free ? 'line' : 'main'; $('play').firstChild.textContent = free ? 'New Round' : 'Play';
  sub('play', [prefs.theme === '?' ? 'Surprise theme' : prefs.theme || 'Variety', cap(prefs.level), prefs.time ? prefs.time + ' seconds' : 'No timer'].join(', '));
  sub('daily', !d ? `${cap(dailyLevel(today()))}, ${DAILY.n} clues, ${DAILY.time} seconds` : d.round ? `Resume at clue ${Math.min(d.round.log.length + 1, DAILY.n)} of ${DAILY.n}` : `${d.result.score} points, ${label(d.result).name}`);
  playLogo();
}
const shuffled = a => { a = [...a]; for (let i = a.length; i > 1;) { const j = Math.floor(Math.random() * i--); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function deal(q) { // seven fresh tiles, center letter first
  const i = q.letters.indexOf(q.ringer), rest = shuffled(q.letters.slice(0, i) + q.letters.slice(i + 1));
  return [q.ringer, ...rest].map(ch => ({ id: ++G.nid, ch }));
}
function start(daily) {
  const d = daily && todays();
  if (d && (d.result || known(d.round))) return d.round ? resume(d.round) : results(d.result);
  const seen = store.get('seen', []);
  const theme = daily ? null : prefs.theme === '?' ? BANK.themes[Math.floor(Math.random() * BANK.themes.length)] : prefs.theme || null;
  // Clues asked lately on this device are left out. A theme has fewer clues, so
  // there only the latest half of them are.
  const lately = seen.filter(k => k[0] === '#').map(k => k.slice(1)).slice(0, RECENT), ours = lately.filter(k => BYNAME.get(k)?.theme === theme);
  const recent = new Set(theme ? ours.slice(0, Math.floor(BANK.cats.filter(c => c.theme === theme).length / 2)) : lately);
  const opts = daily ? { ...DAILY, level: dailyLevel(today()) } : { n: prefs.len, level: prefs.level, letters: prefs.letters, theme, seen: new Set(seen), recent, pangram: prefs.pangram };
  const qs = Engine.makeRound(BANK, opts, Engine.rng(daily ? 'daily ' + today() : Date.now() + '/' + Math.random()));
  if (!qs) return;
  G = { daily: daily ? today() : null, time: daily ? DAILY.time : prefs.time, level: opts.level, mode: opts.letters, theme, qs, i: 0, score: 0, bonus: 0, log: [], nid: 0, typed: [], found: [], done: null,
    extra: !daily && prefs.extra, pangram: !daily && prefs.pangram };
  G.left = G.time * 1000; G.tiles = deal(qs[0]);
  draw(); show('game'); ask();
}
const known = g => g.qs.every(q => BYNAME.get(q.cat)?.all.has(q.target));
function resume(g) {
  if (!g || !known(g)) return home();
  G = g; G.bonus ??= 0; G.found ??= G.done?.word ? [{ word: G.done.word, key: G.done.word, pts: G.done.pts, bonus: 0 }] : []; // saved by an older version
  draw(); show('game'); ask();
}
function draw() {
  $('ring').querySelectorAll('.disc').forEach(e => e.remove()); els = new Map();
  G.tiles.forEach(tileButton);
}
function tileButton(t, i) {
  const el = disc($('ring'), t.ch, i, 'button'); els.set(t.id, el);
  el.addEventListener('pointerdown', e => { e.preventDefault(); tap(t.id); });
  el.addEventListener('mousedown', e => e.preventDefault()); // keep the keyboard up
  el.addEventListener('click', e => { if (e.detail === 0) tap(t.id); });
  return el;
}

function ask() { // show question G.i
  hue(G.i);
  $('pips').innerHTML = G.qs.map((_, i) => `<i class="${i < G.log.length ? (G.log[i].pts ? 'ok' : 'no') : i === G.i ? 'now' : ''}"></i>`).join('');
  tally(); secs();
  const q = Q(); store.set('seen', [...new Set([q.target, '#' + q.cat, ...store.get('seen', [])])].slice(0, 1200));
  $('cat').textContent = Q().cat; $('cat').classList.toggle('long', Q().cat.length > 26);
  if (G.done) return reveal();
  $('ctlPlay').hidden = false; $('ctlNext').hidden = true;
  say(G.found.length ? MORE : ''); line(); arc(); save(); passLabel();
  busy = false; running = true; last = performance.now(); ticked = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(clock);
}
const MORE = 'There’s another one.';
const passLabel = () => { $('pass').textContent = !G.found.length ? 'Pass' : G.i + 1 === G.qs.length ? 'Finish' : 'Next word'; };
const tally = () => { $('score').innerHTML = G.score + (G.bonus ? `<small>+${G.bonus}</small>` : ''); $('score').setAttribute('aria-label', `Score ${G.score}${G.bonus ? ` plus ${G.bonus} bonus` : ''}`); };
const secs = () => { const on = prefs.secs && G.time && !G.done; $('secs').hidden = !on; if (on) $('secs').textContent = Math.max(0, Math.ceil(G.left / 1000)); };
function stop() { running = false; cancelAnimationFrame(raf); }
function clock(now) {
  if (!running) return;
  if (G.time) {
    G.left -= now - last; last = now;
    const s = Math.ceil(G.left / 1000);
    if (s > 0 && s !== ticked) { ticked = s; save(); secs(); if (s <= 5) play('tick'); }
    arc();
    if (G.left <= 0) return finish('time');
  }
  raf = requestAnimationFrame(clock);
}
function arc() {
  const f = G.time ? Math.max(0, G.left / (G.time * 1000)) : 1;
  $('arc').style.strokeDashoffset = 100 * (1 - f); $('arc').style.opacity = f ? 1 : 0;
  $('ring').classList.toggle('hurry', !!G.time && G.left < 6000);
}

/* ---------- spelling ---------- */
function tap(id) { // tapping a used tile takes it back
  if (!running || busy) return;
  const at = G.typed.indexOf(id), el = els.get(id);
  at < 0 ? G.typed.push(id) : G.typed.splice(at, 1);
  el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 90);
  say(''); line();
}
function key(ch) { // a typed letter uses the center tile first, then any other
  if (!running || busy) return;
  const t = G.tiles.find(t => t.ch === ch && !G.typed.includes(t.id));
  if (t) tap(t.id); else say(G.tiles.some(t => t.ch === ch) ? `You’ve already used the ${ch}` : `There’s no ${ch} on the ring`);
}
function del() { if (running && !busy) { G.typed.pop(); say(''); line(); } }
function clearAll() { if (running && !busy) { G.typed = []; say(''); line(); } }
function paint(w) { let hit = false; return [...w].map(c => c === Q().ringer && !hit ? (hit = true, `<span class="r">${c}</span>`) : c).join(''); }
function line() {
  const w = word(), e = $('entry');
  e.innerHTML = w ? paint(w) : '<span class="ph">Type or tap</span>';
  e.className = '';
  for (const [id, el] of els) { const used = G.typed.includes(id); el.classList.toggle('used', used); el.setAttribute('aria-label', el.dataset.ch + (used ? ', used' : '')); }
}
function say(text, btn, fn) {
  $('msg').textContent = text;
  if (btn) { const b = document.createElement('button'); b.textContent = btn; b.onmousedown = e => e.preventDefault(); b.onclick = fn; $('msg').append(b); }
}
function wrong(text, btn, fn) { say(text, btn, fn); play('no'); const e = $('entry'); e.classList.remove('shake'); e.offsetWidth; e.classList.add('shake'); }

function submit() {
  if (!running || busy) return;
  const w = word(); if (!w) return say('Spell an answer to the clue');
  if (w.length < Engine.MIN) return wrong('Four letters or more');
  if (!w.includes(Q().ringer)) return wrong(`It has to use the ${Q().ringer}`);
  const a = Engine.find(C(), w);
  if (a && !(G.daily && a.house)) return right(w, a.key);
  if (G.daily) return wrong(`${w} isn’t on my list`);
  wrong(`${w} isn’t on my list`, 'Count it', () => {
    if (!running || word() !== w) return;
    (house[C().name] ??= []).push(w); store.set('house', house); addHouse(C().name, w); right(w, w, true);
  });
}
const once = (a, b) => Engine.same(a, b) || Engine.twin(Q().cat, a, b);
const had = key => G.found.some(f => once(f.key, key));
// Answers not found yet, well-known ones first, a word and its plural as one.
function others(list) { const out = []; for (const a of list(C(), Q().letters, Q().ringer)) if (!had(a.key) && !out.some(o => once(o.key, a.key))) out.push(a); return out; }
// The bank's last group is loose: accepted when someone thinks of it, but the game never brings it up.
const likely = (...a) => Engine.accepted(...a).filter(x => x.tier < 4);
function right(w, key, ruled) {
  const dup = G.found.find(f => once(f.key, key));
  if (dup) return wrong(Engine.same(dup.key, key) ? `You already have ${dup.word}` : `${dup.word} and ${w} count as one`);
  const pan = G.pangram && w.length === Engine.TILES, pts = G.found.length ? 0 : POINTS, bonus = (G.found.length ? EXTRA : 0) + (pan ? PANGRAM : 0);
  G.found.push({ word: w, key, pts, bonus, pan, ruled }); G.score += pts; G.bonus += bonus; G.typed = [];
  play(w.length === Engine.TILES ? 'full' : 'bell');
  if (!G.extra || !others(likely).length) return finish('right');
  // With extra answers on, the same clock keeps running while there is more to find.
  tally(); line(); passLabel();
  say(`${pan ? 'Pangram! ' : 'Yes! '}${pts + bonus} points. ${MORE}`); save();
}
function finish(how) {
  stop();
  const f = G.found, sum = k => f.reduce((n, x) => n + x[k], 0);
  if (!f.length) play(how === 'time' ? 'time' : 'no');
  G.log.push({ cat: Q().cat, word: f.length ? f.map(x => x.word).join(', ') : Q().target, pts: sum('pts'), bonus: sum('bonus'), found: f.length, pan: f.some(x => x.pan), ruled: f.filter(x => x.ruled).map(x => x.word) });
  G.done = { how }; G.typed = [];
  reveal(); save();
}
function reveal() {
  const f = G.found, got = f.length, pts = got ? POINTS : 0, bonus = f.reduce((n, x) => n + x.bonus, 0), size = f.map(x => x.word).join(', ').length;
  line(); secs(); tally();
  $('entry').innerHTML = got ? `<span style="font-size:${Math.max(.42, Math.min(1, 11 / size))}em">${f.map(x => paint(x.word)).join(', ')}</span>` : `<span class="b">${Q().target}</span>`; $('entry').className = 'off';
  const pan = G.pangram && Engine.spansRing(C(), Q().letters), work = pan ? 'This was the pangram.' : 'This would have worked.';
  $('msg').textContent = got ? `${f.some(x => x.pan) ? 'Pangram!' : 'Yes!'} ${pts} points${bonus ? ` + ${bonus} bonus` : ''}` : G.done.how === 'time' ? `Time’s up. ${work}` : work;
  $('pips').children[G.i].className = pts ? 'ok' : 'no';
  let rest = others(Engine.solutions); if (G.extra) rest = [...rest, ...others(likely).filter(a => !rest.includes(a))];
  if (!got) rest = rest.filter(a => !Engine.same(a.key, Q().target));
  const missed = pan && got && rest.find(a => a.key.length === Engine.TILES), list = rest.filter(a => a !== missed).slice(0, 5).map(a => a.text.toUpperCase());
  $('also').textContent = [missed ? `Pangram: ${missed.text.toUpperCase()}.` : '', list.length ? `Also on the ring: ${list.join(', ')}` : got && !missed ? got > 1 ? 'You found them all.' : likely(C(), Q().letters, Q().ringer).some(a => Engine.twin(Q().cat, a.key, f[0].key)) ? '' : 'That was the only one I had.' : ''].filter(Boolean).join(' ');
  $('next').textContent = G.i + 1 === G.qs.length ? 'See your score' : 'Next word';
  $('ctlPlay').hidden = true; $('ctlNext').hidden = false;
}
async function next() {
  if (busy || !G?.done) return;
  if (G.i + 1 === G.qs.length) return end();
  busy = true; const g = G;
  G.i++; Object.assign(G, { typed: [], found: [], left: G.time * 1000, done: null });
  const q = Q(), T = G.tiles, was = els;
  $('entry').textContent = ''; $('entry').className = 'off'; $('msg').textContent = ''; $('cat').textContent = ''; $('also').textContent = '';
  hue(G.i); play('swap');
  const enter = (t, i) => { const el = tileButton(t, i); el.classList.add('new'); el.offsetWidth; el.classList.remove('new'); };
  const live = () => G === g && els === was;
  if (G.mode === 'new') {
    const olds = [...els.values()]; G.tiles = deal(q); save();
    for (const el of olds) { el.classList.add('gone'); await wait(35); }
    await wait(200); if (!live()) return;
    olds.forEach(e => e.remove()); els.clear(); G.tiles.forEach(enter);

  } else { // one tile leaves, the old center takes its place, the new letter lands
    let at = T.findIndex((t, i) => i && t.ch === q.out); if (at < 0) at = 0;
    const out = T[at], fresh = { id: ++G.nid, ch: q.ringer }, el = els.get(out.id);
    T[at] = T[0]; T[0] = fresh; save();
    el.classList.add('gone'); await wait(260); if (!live()) return;
    if (at) place(els.get(T[at].id), at);
    await wait(200); el.remove(); if (!live()) return;
    els.delete(out.id); enter(fresh, 0);
  }
  await wait(420);
  if (live() && !$('game').hidden) $('paused').hidden ? ask() : (busy = false);
}
const title = g => g.daily ? `Today’s Round, ${g.level}` : `${g.theme || 'Variety'}, ${g.level}`;
function label(r) {
  const n = r.log.length, at = LABELS.findLastIndex(l => r.right >= l[0] * n - 1e-9), next = LABELS[at + 1];
  return { at, name: LABELS[at][1], next: next && { name: next[1], pts: (Math.ceil(next[0] * n - 1e-9) - r.right) * POINTS } };
}
/* Running totals, kept on this device. Today's Round counts at its own level. */
const totals = () => Object.assign({ level: {}, extra: 0, pangram: 0, days: 0, streak: 0, best: 0, last: '' }, store.get('stats', {}));
function count(r, g) {
  const s = totals(), l = s.level[r.level] = Object.assign({ rounds: 0, clues: 0, right: 0, knees: 0 }, s.level[r.level]);
  l.rounds++; l.clues += r.log.length; l.right += r.right; if (r.right === r.log.length) l.knees++;
  if (g.extra) s.extra += r.log.reduce((n, q) => n + Math.max(0, q.found - 1), 0);
  s.pangram += r.log.filter(q => q.pan).length;
  if (r.daily && s.last !== r.daily) { s.streak = s.last === dayBefore(r.daily) ? s.streak + 1 : 1; s.best = Math.max(s.best, s.streak); s.days++; s.last = r.daily; }
  store.set('stats', s);
  return r.right === r.log.length ? l.knees : 0;
}
function stats() {
  const s = totals(), L = LEVELS.map(([k]) => s.level[k] || { rounds: 0, clues: 0, right: 0, knees: 0 }), row = (name, f, cls = '') => `<tr class="${cls}"><th scope="row">${name}</th>${L.map(l => `<td>${f(l)}</td>`).join('')}</tr>`;
  $('byLevel').innerHTML = `<tr><td></td>${LEVELS.map(l => `<th scope="col">${l[1]}</th>`).join('')}</tr>` + row('Bee’s knees', l => l.knees, 'knees') + row('Rounds finished', l => l.rounds) + row('Clues right', l => l.clues ? Math.round(100 * l.right / l.clues) + '%' : '–');
  const streak = s.last === today() || s.last === dayBefore(today()) ? s.streak : 0;
  $('others').innerHTML = [['Today’s Rounds played', s.days], ['Days in a row now', streak], ['Most days in a row', s.best], ['Extra answers found', s.extra], ['Pangrams found', s.pangram]].map(([a, b]) => `<span>${a}</span><b>${b}</b>`).join('');
}
function end() {
  stop(); busy = false;
  const r = { daily: G.daily, time: G.time, level: G.level, theme: G.theme, score: G.score, bonus: G.bonus, log: G.log, right: G.log.filter(l => l.pts).length };
  r.knees = count(r, G);
  if (r.daily) store.set('daily7', { date: r.daily, result: r });
  else {
    const k = [r.log.length, r.time, r.level, G.mode, G.extra && 'extra', G.pangram && 'pangram'].filter(x => x !== false && x != null).join('/'), best = store.get('best4', {}), prev = best[k] || 0, all = r.score + r.bonus;
    r.note = all <= prev ? `Your best with these settings is ${prev}.` : prev ? `That beats your best of ${prev}.` : '';
    if (all > prev) { best[k] = all; store.set('best4', best); }
    store.set('round4', null);
  }
  G = null; results(r);
}
async function give(btn, text, copied) { // the phone's share menu, or the clipboard where there is none
  try { if (navigator.share && self === top) return await navigator.share({ text }); await navigator.clipboard.writeText(text); btn.textContent = copied; } catch (e) { if (e.name !== 'AbortError') btn.textContent = 'Couldn’t copy'; }
}
function results(r) {
  const l = label(r), n = r.log.length;
  $('rank').textContent = l.name; $('total').innerHTML = r.score + (r.bonus ? `<small>+ ${r.bonus} bonus</small>` : '');
  $('ladder').innerHTML = LABELS.map((_, i) => `<i class="${i <= l.at ? 'on' : ''}"></i>`).join('');
  $('sum').textContent = [`${title(r)}: ${r.right} of ${n} right.`, l.next ? `${l.next.pts} more points for ${l.next.name}.` : 'You got them all.', r.knees > 1 ? `That’s ${r.knees} Bee’s knees on ${cap(r.level)}.` : '', r.note || '', r.daily ? 'A new one arrives tomorrow.' : ''].filter(Boolean).join(' ');
  $('log').innerHTML = '';
  for (const q of r.log) { const li = document.createElement('li'); li.className = q.pts ? '' : 'no'; for (const [t, x] of [['span', q.cat], ['b', q.word], ['em', q.pts + (q.bonus ? ` + ${q.bonus}` : '')]]) { const e = document.createElement(t); e.textContent = x; li.append(e); } $('log').append(li); }
  // Words the players ruled in with Count it, ready to send to Matt.
  const ruled = r.log.flatMap(q => (q.ruled || []).map(w => [w, q.cat]));
  $('ruled').hidden = !ruled.length; $('ruledList').innerHTML = ''; $('send').textContent = 'Send to Matt';
  for (const [w, c] of ruled) { const li = document.createElement('li'), b = document.createElement('b'); b.textContent = w; li.append(b, ' for “' + c + '”'); $('ruledList').append(li); }
  $('send').onclick = () => give($('send'), `CrossHive: please consider ${ruled.length > 1 ? 'these answers' : 'this answer'}.\n${ruled.map(([w, c]) => `${w} for “${c}”`).join('\n')}`, 'Copied. Now paste it in a message.');
  $('again').textContent = r.daily ? 'Play another round' : 'Play again';
  $('share').textContent = 'Share';
  $('share').onclick = () => {
    const day = r.daily && new Date(r.daily + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), own = self === top;
    const text = `CrossHive, ${day || title(r)}\n${r.score}${r.bonus ? ` + ${r.bonus} bonus` : ''} points, ${l.name}\n${r.log.map(q => q.pts ? '🟡' : '⚪').join('')}${own ? '\n' + location.href.split(/[?#]/)[0] : ''}`;
    give($('share'), text, 'Copied');
  };
  show('end');
}

/* ---------- pausing ---------- */
function pause() { if ($('game').hidden || !$('paused').hidden) return; stop(); if (G) save(); $('kb').blur(); soundLabel(); $('quit').textContent = 'End this round'; $('once').hidden = !G?.daily; $('paused').hidden = false; $('unpause').focus({ preventScroll: true }); }
function unpause() { $('paused').hidden = true; if (G.done || busy) return; ask(); }
const soundLabel = () => $('sound').textContent = prefs.sound ? 'Turn sound off' : 'Turn sound on';
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (G && !G.done) pause(); } else if (!$('home').hidden) home(); }); // it may be a new day

/* ---------- settings ---------- */
const segs = [];
function seg(host, opts, k) {
  const draw = () => [...host.children].forEach((b, i) => { const on = opts[i][0] === prefs[k]; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; });
  opts.forEach(([v, label], i) => {
    const b = document.createElement('button'); b.textContent = label; b.setAttribute('role', 'radio');
    b.onclick = () => { prefs[k] = v; settings(); };
    b.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const n = host.children[(i + d + opts.length) % opts.length]; n.click(); n.focus(); } };
    host.append(b);
  });
  segs.push(draw);
}
function settings() { segs.forEach(d => d()); savePrefs(); $('noteMode').textContent = prefs.letters === 'new' ? 'Seven fresh letters for every clue.' : 'One letter changes after each clue.'; $('theme').firstChild.textContent = prefs.theme === '?' ? 'Surprise us' : prefs.theme || 'Variety'; [...$('themeList').children].forEach(b => b.setAttribute('aria-checked', b.value === prefs.theme)); }
for (const [v, label] of [['', 'Variety'], ['?', 'Surprise us'], ...BANK.themes.map(t => [t, t])]) {
  const b = document.createElement('button'); b.value = v; b.textContent = label; b.setAttribute('role', 'radio');
  b.onclick = () => { prefs.theme = v; settings(); $('themes').hidden = true; $('theme').focus({ preventScroll: true }); };
  $('themeList').append(b);
}
seg($('segMode'), MODES, 'letters'); seg($('segLevel'), LEVELS, 'level'); seg($('segTime'), TIMES, 'time'); seg($('segLen'), LENS, 'len');
for (const [id, k] of [['swExtra', 'extra'], ['swPan', 'pangram'], ['swSecs', 'secs'], ['swSound', 'sound']]) { // on or off
  segs.push(() => $(id).setAttribute('aria-checked', !!prefs[k])); $(id).onclick = () => { prefs[k] = !prefs[k]; settings(); };
}
if (!MODES.some(m => m[0] === prefs.letters)) prefs.letters = 'swap';
if (prefs.theme && prefs.theme !== '?' && !BANK.themes.includes(prefs.theme)) prefs.theme = '';
settings();

/* ---------- controls ---------- */
$('theme').onclick = () => $('themes').hidden = false;
$('play').onclick = () => start(false);
$('daily').onclick = () => start(true);
$('again').onclick = () => start(false);
$('resume').onclick = () => resume(store.get('round4', null));
$('homeBtn').onclick = () => show('home');
$('settingsBtn').onclick = () => { show('options'); $('back').focus({ preventScroll: true }); };
$('back').onclick = $('doneSet').onclick = () => { show('home'); $('settingsBtn').focus({ preventScroll: true }); };
$('how').onclick = () => $('rules').hidden = false;
$('closeRules').onclick = () => $('rules').hidden = true;
$('statsBtn').onclick = () => { stats(); $('stats').hidden = false; };
$('closeStats').onclick = () => $('stats').hidden = true;
$('aboutBtn').onclick = () => $('about').hidden = false;
$('closeAbout').onclick = () => $('about').hidden = true;
$('pause').onclick = pause; $('unpause').onclick = () => { delete $('quit').dataset.sure; unpause(); };
$('sound').onclick = () => { prefs.sound = !prefs.sound; settings(); soundLabel(); play('bell'); };
$('quit').onclick = () => {
  if (G.found.length && !G.done) finish('right');
  if (G.daily) { // it cannot be replayed, so ask twice, then score what is done
    if ($('quit').dataset.sure !== G.daily) { $('quit').dataset.sure = G.daily; $('quit').textContent = 'Tap again to end for today'; return; }
    delete $('quit').dataset.sure;
    for (let i = G.log.length; i < G.qs.length; i++) G.log.push({ cat: G.qs[i].cat, word: G.qs[i].target, pts: 0 });
    $('paused').hidden = true; return end();
  }
  $('paused').hidden = true; stop(); G = null; busy = false; store.set('round4', null); show('home');
};
$('del').onclick = del;
$('clear').onclick = clearAll;
$('enter').onclick = submit;
$('pass').onclick = () => { if (running && !busy) finish(G.found.length ? 'right' : 'pass'); };
$('next').onclick = next;
// Pressing a button must not close the phone's keyboard mid-answer.
for (const id of ['pass', 'next', 'enter', 'clear', 'del', 'kbd']) $(id).addEventListener('mousedown', e => e.preventDefault());

/* Typing. A hidden field over the answer brings up the phone's keyboard; it
   always holds one dot, so a longer value means letters were typed and an
   empty one means Delete was pressed. Any other keyboard works directly. */
const kb = $('kb'), rest = () => { kb.value = '.'; kb.setSelectionRange(1, 1); };
kb.addEventListener('focus', () => { rest(); layout(); });
kb.addEventListener('blur', () => layout());
kb.addEventListener('input', () => { const v = kb.value; if (!v) del(); else for (const c of Engine.norm(v)) key(c); rest(); });
$('kbd').onclick = () => document.activeElement === kb ? kb.blur() : kb.focus({ preventScroll: true });
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || $('game').hidden || !$('paused').hidden) return;
  const onButton = e.target.closest?.('button'), inField = e.target === kb;
  if (e.key === 'Enter') { if (onButton && !['enter', 'next'].includes(onButton.id) && !onButton.classList.contains('disc')) return; e.preventDefault(); if (!e.repeat) G?.done ? next() : submit(); }
  else if (e.key === 'Escape') pause();
  else if (inField) return;
  else if (e.key === 'Backspace') { e.preventDefault(); del(); }
  else if (e.key === ' ' && !onButton) e.preventDefault();
  else if (/^[a-z]$/i.test(e.key)) key(e.key.toUpperCase());
});
// While the on-screen keyboard is up, fit the game into what is left above it.
const vv = window.visualViewport;
function layout() {
  const up = vv && document.activeElement === kb && innerHeight - vv.height > 120, g = $('game');
  g.classList.toggle('typing', !!up);
  g.style.setProperty('--vh', up ? vv.height + 'px' : ''); g.style.top = up ? vv.offsetTop + 'px' : '';
  if (up) scrollTo(0, 0);
}
vv?.addEventListener('resize', layout); vv?.addEventListener('scroll', layout);

const old = store.get('round4', null);
if (old && !known(old)) store.set('round4', null); // the bank was edited since
show('home');
if ('serviceWorker' in navigator && self === top) navigator.serviceWorker.register('sw.js').catch(() => {});
}
