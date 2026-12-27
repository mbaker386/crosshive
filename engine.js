/* CrossHive's puzzle engine: reads the bank, builds rounds, checks answers.

   The ring is seven different letters and each is used at most once, so only
   answers whose letters are all different can be played. A set of letters is a
   26-bit mask: an answer fits when its mask sits inside the ring's, and the
   number of letters it still needs is a bit count. */
(function (root) {
  const MIN = 4, TILES = 7;
  const norm = s => s.normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase();
  const bit = ch => 1 << (ch.charCodeAt(0) - 65);
  const count = m => { let n = 0; while (m) { m &= m - 1; n++; } return n; };
  const sorted = s => [...s].sort().join('');
  const maskOf = s => { let m = 0; for (const c of s) m |= bit(c); return m; };
  const missing = (w, set) => count(w & ~set);
  const distinct = key => new Set(key).size === key.length;
  const fits = (key, letters) => distinct(key) && missing(maskOf(key), maskOf(letters)) === 0;
  const letterOf = m => String.fromCharCode(65 + 31 - Math.clz32(m));
  const missingLetter = (w, set) => letterOf(w & ~set);
  const without = (letters, ch) => { const i = letters.indexOf(ch); return letters.slice(0, i) + letters.slice(i + 1); };
  const extras = (letters, key) => { for (const c of key) if (letters.includes(c)) letters = without(letters, c); return letters; };

  // Questions that read alike ("Opposite of ...", "Word before ...") share a kin,
  // so that a round does not fill up with one sort.
  const kinOf = name => (name.match(/^(Opposite of|Word that rhymes|Word that makes|Word that means|Word (?:before|after)|Word with|City in|Country|Kind of|Part of|Something that can be|Something with|Something you|Something)/) || [])[1] || null;
  const ROOM = { 'Word before': 2, 'Word after': 2, 'Word that means': 2, 'Kind of': 2, 'Something you': 2, Something: 2 };

  function parse(text) {
    const cats = [], themes = [];
    for (const line of text.split('\n')) {
      if (line.startsWith('#')) { themes.push(line.slice(1).trim()); continue; }
      const at = line.indexOf(':'); if (at < 0) continue;
      const name = line.slice(0, at).trim();
      const all = new Map(), asked = [];
      line.slice(at + 1).split('|').forEach((part, tier) => {
        for (const t of part.split(',').map(t => t.trim()).filter(Boolean)) {
          const key = norm(t); if (all.has(key)) continue;
          const a = { text: t, key, tier, mask: maskOf(key) }; all.set(key, a);
          if (tier < 3 && key.length >= MIN && key.length <= TILES && distinct(key)) asked.push(a);
        }
      });
      cats.push({ name, kin: kinOf(name), theme: themes[themes.length - 1], asked, all });
    }
    return { cats, themes };
  }

  // Small seeded generator, so that a date gives everyone the same round.
  function rng(seed) {
    let h = 1779033703;
    for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 3432918353), h = h << 13 | h >>> 19;
    return () => {
      h = h + 0x6D2B79F5 | 0;
      let t = Math.imul(h ^ h >>> 15, 1 | h);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // How often each kind of answer is asked for in a round of each difficulty:
  // easy, medium and hard answers, each by length (4, 5, 6 or 7 letters).
  const LEVELS = {
    easy: [[1.1, 1.3, .9, .5], [0, 0, 0, 0], [0, 0, 0, 0]],
    medium: [[0, .02, .03, .03], [.7, 1, 1.2, 1.2], [.05, .1, .12, .12]],
    hard: [[0, 0, 0, 0], [.06, .12, .2, .25], [.7, 1, 1.3, 1.5]],
  };
  const FILLER = 'EARIOTNSLCUDPMHGBFYWKV';

  function playable(letters) {
    let v = 0, awkward = 0, rare = 0;
    for (const c of letters) { if ('AEIOU'.includes(c)) v++; if ('JQXZVKW'.includes(c)) awkward++; if ('JQXZ'.includes(c)) rare++; }
    return v >= 2 && v <= 4 && awkward <= 2 && rare <= 1 && distinct(letters) && (!letters.includes('Q') || letters.includes('U'));
  }

  /* opts: n questions; level easy|medium|hard; theme name or null;
     letters 'swap' (one new letter a turn) or 'new'; seen, a Set of the answers
     and '#category' names used lately, which then come up less often. */
  function makeRound(bank, opts, rand) {
    const { n, level = 'medium', theme = null, letters: mode = 'swap', seen = new Set() } = opts;
    const pool = relax => {
      const W = LEVELS[level], out = [], size = {};
      for (const cat of bank.cats) size[cat.theme] = (size[cat.theme] || 0) + 1;
      for (const cat of bank.cats) {
        if (theme && cat.theme !== theme) continue;
        const stale = seen.has('#' + cat.name) ? .08 : 1;
        for (const a of cat.asked) {
          let w = W[a.tier][a.key.length - MIN];
          if (relax) w = Math.max(w, .08);
          if (!theme) w *= Math.min(1, 70 / size[cat.theme]); // keep big themes from crowding out small ones
          if (w) out.push({ cat, key: a.key, mask: a.mask, w: w * (seen.has(a.key) ? .03 : 1) * stale });
        }
      }
      return out;
    };
    const pick = (list, f) => {
      let tot = 0; const ws = list.map(x => { const k = f(x); tot += k; return k; });
      let r = rand() * tot;
      for (let i = 0; i < list.length; i++) if ((r -= ws[i]) <= 0) return list[i];
      return list[list.length - 1];
    };
    const uses = new Map(), kin = new Map(), keys = new Set(); let lastCat = null;
    // A category comes up once, unless a theme is too small for the round.
    const free = t => !keys.has(t.key) && t.cat !== lastCat && (uses.get(t.cat) || 0) < (theme ? 2 : 1)
      && (theme || !t.cat.kin || (kin.get(t.cat.kin) || 0) < (ROOM[t.cat.kin] || 1) * (n > 10 ? 2 : 1));
    // Choose the category first, so long lists do not crowd out short ones.
    const fair = list => {
      const by = new Map();
      for (const t of list) by.has(t.cat) ? by.get(t.cat).push(t) : by.set(t.cat, [t]);
      return pick(pick([...by.values()], g => Math.max(...g.map(t => t.w)) * (uses.get(g[0].cat) ? .1 : 1)), t => t.w);
    };
    const any = s => s[Math.floor(rand() * s.length)];
    const fill = key => {
      for (let k = 0; k < 40; k++) {
        let s = key; while (s.length < TILES) s += pick([...FILLER], c => (23 - FILLER.indexOf(c)) * (s.includes(c) ? 0 : 1));
        if (playable(s)) return s;
      }
      return null;
    };

    for (let attempt = 0; attempt < 120; attempt++) {
      const T = pool(attempt >= 60), qs = [], age = [];
      uses.clear(); kin.clear(); keys.clear(); lastCat = null;
      const push = (t, letters, ringer, out) => {
        uses.set(t.cat, (uses.get(t.cat) || 0) + 1); kin.set(t.cat.kin, (kin.get(t.cat.kin) || 0) + 1); keys.add(t.key); lastCat = t.cat;
        qs.push({ cat: t.cat.name, target: t.key, letters: sorted(letters), ringer, out });
      };

      if (mode === 'new') {
        while (qs.length < n) {
          const t = fair(T.filter(free)), s = t && fill(t.key);
          if (!s) break;
          push(t, s, any(t.key), null);
        }
        if (qs.length === n) return qs;
        continue;
      }

      // One new letter a turn: the next answer must need exactly one tile that
      // is not on the ring, and that tile becomes the center letter.
      const first = fair(T.filter(free)); let set = fill(first.key); if (!set) continue;
      push(first, set, any(first.key), null);
      const since = new Map([...set].map(c => [c, -Math.floor(rand() * 4)])); let gone = [];
      while (qs.length < n) {
        const i = qs.length, B = maskOf(set);
        const step = T.filter(t => free(t) && missing(t.mask, B) === 1 && !gone.includes(missingLetter(t.mask, B)));
        if (!step.length) break;
        let best = null;
        for (let k = 0; k < 14; k++) {
          const t = fair(step), inn = missingLetter(t.mask, B);
          const outs = [...extras(set, t.key)].filter(c => c !== inn && playable(without(set, c) + inn));
          if (!outs.length) continue;
          // The longer a letter has been on the ring, the likelier it leaves.
          const out = pick(outs, c => Math.max(.05, i - since.get(c)) ** 2), next = without(set, out) + inn, N = maskOf(next), reach = new Set();
          for (const u of T) if (free(u) && u.cat !== t.cat && missing(u.mask, N) === 1) reach.add(u.cat);
          const score = Math.min(reach.size, 45) + rand() * 30 - (uses.get(t.cat) ? 25 : 0);
          if (!best || score > best.score) best = { t, inn, out, next, score };
        }
        if (!best) break;
        set = best.next; since.set(best.inn, i); gone = [best.out, ...gone].slice(0, 2);
        push(best.t, set, best.inn, best.out);
      }
      if (qs.length === n) return qs;
    }
    return null;
  }

  // Finds the listed answer, forgiving a missing or extra plural S. The listed
  // form must itself be long enough, so DUCKS does not get DUCK in.
  function find(cat, key) {
    for (const k of [key, key + 'S', key.replace(/S$/, ''), key.replace(/ES$/, ''), key.replace(/IES$/, 'Y')])
      if (k.length >= MIN && cat.all.has(k)) return cat.all.get(k);
    return null;
  }
  const solutions = (cat, letters, center) => cat.asked.filter(a => a.key.includes(center) && fits(a.key, letters));

  const api = { MIN, TILES, norm, maskOf, fits, parse, rng, makeRound, find, solutions };
  if (typeof module !== 'undefined') module.exports = api; else root.Engine = api;
})(this);
