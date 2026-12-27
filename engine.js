/* CrossHive. Copyright (c) 2026 Matt Baker. All rights reserved. See LICENSE.txt.

   The puzzle engine: reads the bank, builds rounds, checks answers.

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

  // The seven-letter words the game would take for a category, as letter sets.
  // It asks find() itself, so plurals it forgives are included.
  function spansRing(cat, letters) {
    if (cat.span?.size !== cat.all.size) {
      const sets = new Set();
      for (const k of cat.all.keys()) for (const w of [k, k + 'S', k + 'ES', k.replace(/S$/, ''), k.replace(/Y$/, 'IES')]) if (w.length === TILES && distinct(w) && find(cat, w)) sets.add(maskOf(w));
      cat.span = { size: cat.all.size, sets };
    }
    return cat.span.sets.has(maskOf(letters));
  }

  /* opts: n questions; level easy|medium|hard; theme name or null;
     letters 'swap' (one new letter a turn) or 'new'; seen, a Set of the answers
     and '#category' names used lately, which then come up less often; recent, a
     Set of category names not to ask at all; pangram, true for a round in which
     exactly one clue has an answer that uses all seven letters. */
  function makeRound(bank, opts, rand) {
    const { n, level = 'medium', theme = null, letters: mode = 'swap', seen = new Set(), recent = new Set(), pangram = false } = opts;
    const pool = relax => {
      const W = LEVELS[level], out = [], size = {};
      for (const cat of bank.cats) size[cat.theme] = (size[cat.theme] || 0) + 1;
      for (const cat of bank.cats) {
        if (theme && cat.theme !== theme) continue;
        if (!relax && recent.has(cat.name)) continue;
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

    const note = t => { uses.set(t.cat, (uses.get(t.cat) || 0) + 1); kin.set(t.cat.kin, (kin.get(t.cat.kin) || 0) + 1); keys.add(t.key); lastCat = t.cat; };
    const push = (qs, t, letters, ringer, out) => { note(t); qs.push({ cat: t.cat.name, target: t.key, letters: sorted(letters), ringer, out }); };

    const forward = (T, qs, set, since, gone) => {
      while (qs.length < n) {
        const i = qs.length, B = maskOf(set);
        const step = T.filter(t => free(t) && missing(t.mask, B) === 1 && !(pangram && t.key.length === TILES) && !gone.includes(missingLetter(t.mask, B)));
        if (!step.length) break;
        let best = null;
        for (let k = 0; k < 14; k++) {
          const t = fair(step), inn = missingLetter(t.mask, B);
          const outs = [...extras(set, t.key)].filter(c => c !== inn && playable(without(set, c) + inn) && !(pangram && spansRing(t.cat, without(set, c) + inn)));
          if (!outs.length) continue;
          // The longer a letter has been on the ring, the likelier it leaves.
          const out = pick(outs, c => Math.max(.05, i - since.get(c)) ** 2), next = without(set, out) + inn, N = maskOf(next), reach = new Set();
          for (const u of T) if (free(u) && u.cat !== t.cat && missing(u.mask, N) === 1) { reach.add(u.cat); if (reach.size > 44) break; }
          const score = Math.min(reach.size, 45) + rand() * 30 - (uses.get(t.cat) ? 25 : 0);
          if (!best || score > best.score) best = { t, inn, out, next, score };
        }
        if (!best) break;
        set = best.next; since.set(best.inn, i); gone = [best.out, ...gone].slice(0, 2);
        push(qs, best.t, set, best.inn, best.out);
      }
      return qs.length === n;
    };

    // Pangrams come from the level's own answers; a small theme borrows some
    // from the next level so that the same few do not keep coming back.
    const panPool = (T, relax) => {
      const own = T.filter(t => t.key.length === TILES);
      if (own.length >= 25 && !relax) return own;
      const had = new Set(own.map(t => t.key)), more = [];
      for (const cat of bank.cats) if ((!theme || cat.theme === theme) && (relax || !recent.has(cat.name))) for (const a of cat.asked) if (a.key.length === TILES && a.tier < 2 && !had.has(a.key)) more.push({ cat, key: a.key, mask: a.mask, w: seen.has(a.key) ? .01 : .3 });
      return own.concat(more);
    };
    const onePangram = qs => qs.filter(q => spansRing(bank.cats.find(c => c.name === q.cat), q.letters)).length === 1;
    // Puts one clue in front of qs[0]: the ring before it had some other letter
    // in place of the one that has just landed in the center.
    const back = (T, qs) => {
      const q = qs[0], keep = without(q.letters, q.ringer), later = qs.slice(0, 3).map(x => x.ringer); let best = null;
      const pool = T.filter(t => free(t) && t.key.length < TILES && missing(t.mask, maskOf(keep)) <= 1);
      for (let k = 0; k < 14; k++) {
        const out = pick([...FILLER], c => q.letters.includes(c) || later.includes(c) || !playable(keep + c) ? 0 : 23 - FILLER.indexOf(c));
        const ring = keep + out; if (q.letters.includes(out) || later.includes(out) || !playable(ring)) continue;
        const R = maskOf(ring), L = pool.filter(t => missing(t.mask, R) === 0 && !spansRing(t.cat, ring)); if (!L.length) continue;
        const t = fair(L), ringer = any([...t.key].filter(c => c !== out)), rest = maskOf(without(ring, ringer)), reach = new Set();
        for (const u of T) if (u.cat !== t.cat && free(u) && missing(u.mask, rest) <= 1) { reach.add(u.cat); if (reach.size > 44) break; }
        const score = Math.min(reach.size, 45) + rand() * 30 + (t.mask & bit(out) ? 12 : 0);
        if (!best || score > best.score) best = { t, ring, ringer, out, score };
      }
      if (!best) return false;
      note(best.t); q.out = best.out;
      qs.unshift({ cat: best.t.cat.name, target: best.t.key, letters: sorted(best.ring), ringer: best.ringer, out: null });
      return true;
    };

    for (let attempt = 0; attempt < 120; attempt++) {
      const T = pool(attempt >= 60), qs = [], age = [];
      uses.clear(); kin.clear(); keys.clear(); lastCat = null;

      if (pangram) {
        const at = Math.floor(rand() * n), P = panPool(T, attempt >= 60).filter(t => playable(sorted(t.key)));
        if (!P.length) return null;
        const p = fair(P), S = sorted(p.key);
        if (mode === 'new') {
          uses.set(p.cat, 1); keys.add(p.key);
          const before = [];
          while (qs.length < n) {
            if (qs.length === at) { push(qs, p, S, any(p.key), null); continue; }
            const L = T.filter(t => free(t) && t.key.length < TILES && (qs.length !== at - 1 || t.cat !== p.cat)), t = L.length && fair(L), s = t && fill(t.key);
            if (!s || spansRing(t.cat, s)) { if (before.push(1) > 60) break; continue; }
            push(qs, t, s, any(t.key), null);
          }
          if (qs.length === n && onePangram(qs)) return qs;
          continue;
        }
        // Start from the pangram, work back to the first clue, then go forward.
        push(qs, p, S, any(p.key), null);
        let ok = true;
        while (qs.length <= at && ok) ok = back(T, qs);
        if (!ok) continue;
        const outs = qs.map(q => q.out).filter(Boolean).reverse().slice(0, 2), since = new Map([...S].map(c => [c, qs.findLastIndex(q => q.ringer === c)]));
        lastCat = p.cat;
        if (forward(T, qs, S, since, outs) && onePangram(qs)) return qs;
        continue;
      }

      if (mode === 'new') {
        while (qs.length < n) {
          const t = fair(T.filter(free)), s = t && fill(t.key);
          if (!s) break;
          push(qs, t, s, any(t.key), null);
        }
        if (qs.length === n) return qs;
        continue;
      }

      // One new letter a turn: the next answer must need exactly one tile that
      // is not on the ring, and that tile becomes the center letter.
      const first = fair(T.filter(free)); let set = fill(first.key); if (!set) continue;
      push(qs, first, set, any(first.key), null);
      const since = new Map([...set].map(c => [c, -Math.floor(rand() * 4)]));
      if (forward(T, qs, set, since, [])) return qs;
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

  // Everything the game would take, well-known answers first.
  const accepted = (cat, letters, center) => [...cat.all.values()].filter(a => a.key.length >= MIN && a.key.length <= TILES && a.key.includes(center) && fits(a.key, letters));
  // One word is the other's plural, so the two count once.
  const same = (a, b) => a === b || [[a, b], [b, a]].some(([x, y]) => x + 'S' === y || x + 'ES' === y || x.replace(/Y$/, 'IES') === y);

  // In a clue about pairs, finding one word gives away the other, so the two
  // count once: EVIL and LIVE, or HEARD and HERD. The sound-alikes are from the
  // CMU Pronouncing Dictionary.
  const SOUNDS = `
    ACTIN/ACTON AIDES/AIDS AIMS/AMES AIRS/AYRES/HEIRS AISLE/ISLE ANTE/ANTI/AUNTIE ANTS/AUNTS ARES/OURS AXEL/AXLE AYRE/HEIR BACH/BOCK BAHT/BOUGHT
    BAIL/BALE/BAYLE BAILS/BAYLES BAIZE/BAYES BARE/BEAR BARING/BEARING BASK/BASQUE BAUR/BOAR/BORE BEAN/BEIN/BIEN BEAU/BEAUX BERK/BIRK/BURK BERTH/BIRTH
    BIGHT/BITE/BYTE BITES/BYTES BLAISE/BLAIZE/BLASE BLEW/BLUE BLOC/BLOCK BLOND/BLONDE BOARD/BORED BODE/BOWED BOLD/BOWLED BOLDER/BOULDER
    BORN/BORNE/BOURN/BOURNE BRAE/BREY BRAKE/BREAK BRAKES/BREAKS BREAD/BRED BREWS/BRUISE BROWS/BROWSE CAIN/CANE/KAIN/KANE CANT/KANT CARMEN/CARMINE
    CARS/CAUSE CART/CARTE CAST/CASTE CASTER/CASTOR CAUGHT/KHAT CENT/SCENT/SENT CHAO/CHOW/CIAO CHER/SHARE CHEW/CHOU CHEWS/CHUSE/TEWS CHEZ/SHAY/SHEA
    CHORAL/CORAL CHORD/CORD CHORDS/CORDS CHUTE/SHUTE CINQUE/SINK/SYNC CITE/SIGHT/SITE CITED/SIGHTED/SITED CLAUSE/CLAWS CLOSE/CLOTHES COAL/COLE/KOHL
    COALS/COLES/KOHLS COARSE/CORSE/COURSE COAT/COTE CODE/COED CORE/CORPS CORES/CORPS COREY/CORY COSEY/COSY/COZY COUP/COUPS CRAFT/KRAFT CREWS/CRUISE/CRUSE
    CZAR/TSAR DAEMON/DEMAN DAIS/DAZE DICKEY/DICKY DIES/DYES DIRE/DYER DISC/DISK DOCKS/DOCS DUAL/DUEL DUAL/DULE DYEING/DYING FAIR/FARE FAIRS/FARES/PHARES
    FAVER/FAVOR/FAVOUR FAVORS/FAVOURS FAZE/PHASE FIBER/FIBRE FIBERS/FIBRES FIND/FINED FLACK/FLAK FLAIR/FLARE FLEW/FLUE FLIER/FLYER FLIERS/FLYERS
    FLOUR/FLOWER FORE/FOUR FORT/FORTE FORTH/FOURTH FOUL/FOWL FRANC/FRANK FRANCS/FRANKS GAIT/GATE GAYS/GAZE GEAN/JEAN GILT/GUILT GIST/JUST GRAND/GRANDE
    GRATE/GREAT GRAY/GREY GROAN/GRONE/GROWN GUISE/GUYS HAIL/HALE HAIR/HARE HALES/HAYLES HALVES/HAVES HART/HEART HAUTE/HOTE HAYS/HAZE/HEYS HEARD/HERD
    HERTZ/HURTS HOARD/HORDE HOLD/HOLED HOLE/WHOLE HOSTEL/HOSTILE HOURS/OURS IDLE/IDOL JINKS/JYNX KEAS/QUAYS KIGHT/KYTE KNEAD/NIED KNIGHT/NIGHT/NITE
    KNIGHTS/NIGHTS KNOWS/NOES/NOSE LABOR/LABOUR LACEY/LACY LAPS/LAPSE LARE/LEHR LASE/LEIS/LEYS LEAN/LIEN LEWIS/LOUIS LIGHT/LITE LIME/LYME LINKS/LYNX
    LOAN/LONE LOCH/LOCK LORY/LOWRIE LOUIE/LOUIS LOUP/LOUPE LUSTER/LUSTRE MACH/MOCH/MOCK MACKS/MACS MADE/MAID MAES/MAIZE/MASE/MAYS/MAZE MAIL/MAILE/MALE
    MAILS/MALES MAIN/MANE MAIR/MAIRE MANTEL/MANTLE MARC/MARK/MARQUE/MERC MEAN/MEIN/MIEN MICH/MITCH MICKEY/MICKY MIDST/MIST MIGHT/MITE MINAR/MINER/MINOR
    MIND/MINED MINERS/MINORS MOHR/MORE MOLD/MOULD MORN/MOURN NECKS/NEXT NICKLE/NICOL OARS/ORES PACED/PASTE PACKED/PACT PACKS/PACS/PACTS PAIN/PANE
    PAIR/PARE/PEAR PAIRS/PARES/PEARS PARISH/PERISH PAUSE/PAWS PEAK/PIQUE PLAIN/PLANE PLAINER/PLANER PLAINS/PLANES PLOUGH/PLOW PLUM/PLUMB POINT/POINTE
    POKE/POLK POLES/POLS PORE/POUR PORES/POURS PRAISE/PRAYS/PREYS PRAY/PREY PROB/PROBE PROS/PROSE QUAI/QUAY RAILE/RAYLE RAIN/RAINE/RAYNE/REIGN/REIN
    RAINES/RAINS/RAYNES/REIGNS/REINS RAISE/RASE/RAYS/RAZE RAPS/WRAPS READING/REDING REAL/RIEL RECK/WRECK RHYNE/RINE RIGHT/RITE/WRIGHT/WRITE
    RIGHTS/RITES/WRIGHTS/WRITES ROAD/RODE/ROED/ROWED ROCH/ROCK ROES/ROSE/ROWS ROTE/WROTE ROUT/ROUTE SABER/SABIR/SABRE SAIL/SALE SAIN/SAINE/SANE
    SAVER/SAVOR SEAN/SHAWN SEWING/SOWING SEWN/SOWN SHONE/SHOWN SIDE/SIGHED/SYED SIGN/SINE SMOKEY/SMOKY SOAR/SORE SOARED/SWORD SOLE/SOUL/SOWLE
    SOUTER/SUITER/SUTOR SPAYD/SPAYED SPEC/SPECK STADE/STAID STAIR/STARE STAKE/STEAK STEAL/STEIL STOREY/STORY TAIL/TALE TAILS/TALES TERN/TERNS THREW/THRU
    THRONE/THROWN TIDE/TIED TIRES/TYERS/TYRES TOAD/TOED/TOWED TONGUE/TUNG TORI/TORY TRAY/TREY VAIL/VALE/VEIL VAIN/VANE/VEIN VARY/VERY VENOUS/VENUS
    WACK/WHACK WACKS/WHACKS WADE/WAID/WAIDE WAIL/WALE/WHALE WAILS/WALES/WHALES WAIS/WAYS/WEIGHS WAIST/WASTE WAIT/WAITE/WEIGHT WAITES/WAITS/WEIGHTS
    WAIVE/WAVE WAIVED/WAVED WARE/WEAR WARES/WAREZ/WEARS WARN/WORN WEIGH/WHEY WEIL/WHILE/WILE/WYLE WELCH/WELSH WHINE/WINE WHISKEY/WHISKY WHITE/WIGHT
    WICH/WITCH YEARS/YOURS YOKE/YOLK`.trim().split(/\s+/).map(g => g.split('/'));
  const twin = (name, a, b) => name === 'Word that spells another word backward' ? [...a].reverse().join('') === b
    : name === 'Word whose letters can be rearranged into another word' ? sorted(a) === sorted(b)
    : name === 'Word that sounds just like another word' && SOUNDS.some(g => g.includes(a) && g.includes(b));

  const api = { MIN, TILES, norm, maskOf, fits, parse, rng, makeRound, find, solutions, accepted, same, twin, spansRing };
  if (typeof module !== 'undefined') module.exports = api; else root.Engine = api;
})(this);
