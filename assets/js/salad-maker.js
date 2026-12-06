/*
 * Salad Maker: the bowl-building logic behind /salad-maker/, kept free of the DOM
 * so tools/test_salad_maker.mjs can test it.
 *
 * A bowl is { slotKey: [option names] } for every slot in _data/salads.yml.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SaladMaker = factory();
})(typeof self !== 'undefined' ? self : this, function () {

  function emptyBowl(slots) {
    var bowl = {};
    slots.forEach(function (s) { bowl[s.key] = []; });
    return bowl;
  }

  function copy(bowl) {
    var out = {};
    Object.keys(bowl).forEach(function (k) { out[k] = bowl[k].slice(); });
    return out;
  }

  function slotOf(slots, key) {
    for (var i = 0; i < slots.length; i++) if (slots[i].key === key) return slots[i];
    return null;
  }

  function sameName(a, b) { return String(a).trim().toLowerCase() === String(b).trim().toLowerCase(); }

  function indexOfName(list, name) {
    for (var i = 0; i < list.length; i++) if (sameName(list[i], name)) return i;
    return -1;
  }

  // Add or remove one option; a single-choice slot (the dressing) swaps instead
  function toggle(slots, bowl, key, name) {
    var slot = slotOf(slots, key);
    var out = copy(bowl);
    var list = out[key] || (out[key] = []);
    var i = indexOfName(list, name);
    if (i !== -1) list.splice(i, 1);
    else if (slot && slot.single) out[key] = [name];
    else list.push(name);
    return out;
  }

  function isEmpty(bowl) {
    return Object.keys(bowl).every(function (k) { return !bowl[k].length; });
  }

  function count(bowl) {
    return Object.keys(bowl).reduce(function (n, k) { return n + bowl[k].length; }, 0);
  }

  function randInt(rng, lo, hi) { return lo + Math.floor(rng() * (hi - lo + 1)); }

  // n distinct names from the slot's options, avoiding `avoid` when there's room
  function sample(options, n, rng, avoid) {
    var names = options.map(function (o) { return o.name; });
    var fresh = names.filter(function (x) { return indexOfName(avoid || [], x) === -1; });
    var pool = fresh.length >= n ? fresh : names;
    pool = pool.slice();
    var out = [];
    while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    return out;
  }

  // Random picks for one slot, within its [min, max]; tries not to repeat what's there now
  function rollSlot(slot, rng, current) {
    var pick = slot.pick || [1, 1];
    var n = slot.single ? 1 : randInt(rng, pick[0], pick[1]);
    return sample(slot.options || [], n, rng, current);
  }

  function surprise(slots, rng, current) {
    rng = rng || Math.random;
    var bowl = {};
    slots.forEach(function (s) { bowl[s.key] = rollSlot(s, rng, current && current[s.key]); });
    return bowl;
  }

  function reroll(slots, bowl, key, rng) {
    var out = copy(bowl);
    var slot = slotOf(slots, key);
    if (slot) out[key] = rollSlot(slot, rng || Math.random, bowl[key]);
    return out;
  }

  function findOption(slot, name) {
    var opts = (slot && slot.options) || [];
    for (var i = 0; i < opts.length; i++) if (sameName(opts[i].name, name)) return opts[i];
    return null;
  }

  // Recipes linked from the picked options: [{ name, recipe }]
  function linkedRecipes(slots, bowl) {
    var out = [];
    slots.forEach(function (s) {
      (bowl[s.key] || []).forEach(function (name) {
        var o = findOption(s, name);
        if (o && o.recipe) out.push({ name: o.name, recipe: o.recipe });
      });
    });
    return out;
  }

  /* What to shop for. Each option buys its `buy` list (default: its own name, lowercased).
     `have(text)` says whether the pantry already has something; those go in `have`.
     Duplicates (carrots from the veggies and the dressing) are listed once. */
  function groceryItems(slots, bowl, have) {
    var buy = [], got = [], seen = {};
    slots.forEach(function (s) {
      (bowl[s.key] || []).forEach(function (name) {
        var o = findOption(s, name);
        var items = (o && o.buy && o.buy.length) ? o.buy : [String(name).trim().toLowerCase()];
        items.forEach(function (text) {
          var k = text.toLowerCase();
          if (!text || seen[k]) return;
          seen[k] = true;
          (have && have(text) ? got : buy).push(text);
        });
      });
    });
    return { buy: buy, have: got };
  }

  // A name for an unnamed bowl: its dressing or protein and base, e.g. "Nuoc Cham Rice Vermicelli"
  function suggestName(bowl) {
    var lead = (bowl.dressing && bowl.dressing[0]) || (bowl.protein && bowl.protein[0]) || '';
    var base = (bowl.base && bowl.base[0]) || (bowl.leaves && bowl.leaves[0]) || '';
    var name = [lead, base].filter(Boolean).join(' & ');
    return name ? name + ' Salad' : 'My Salad';
  }

  /* ---- Saved salads (the `saved:` list in _data/salads.yml) ---- */

  function fromSaved(slots, entry) {
    var bowl = emptyBowl(slots);
    slots.forEach(function (s) {
      var v = entry && entry[s.key];
      if (typeof v === 'string') v = [v];
      bowl[s.key] = Array.isArray(v) ? v.map(String).filter(Boolean) : [];
    });
    return bowl;
  }

  function toSaved(slots, name, bowl) {
    var entry = { name: String(name).trim() };
    slots.forEach(function (s) { entry[s.key] = (bowl[s.key] || []).slice(); });
    return entry;
  }

  // Replace a salad with the same name (any case) or add it; returns a new list
  function upsert(saved, entry) {
    var list = (saved || []).slice();
    for (var i = 0; i < list.length; i++) {
      if (sameName(list[i].name, entry.name)) { list[i] = entry; return list; }
    }
    list.push(entry);
    return list;
  }

  function remove(saved, name) {
    return (saved || []).filter(function (e) { return !sameName(e.name, name); });
  }

  // Which saved salad (if any) the bowl matches exactly
  function matchSaved(slots, saved, bowl) {
    for (var i = 0; i < (saved || []).length; i++) {
      var b = fromSaved(slots, saved[i]);
      var same = slots.every(function (s) {
        var x = b[s.key], y = bowl[s.key] || [];
        return x.length === y.length && x.every(function (n) { return indexOfName(y, n) !== -1; });
      });
      if (same) return saved[i];
    }
    return null;
  }


  /* ---- Pictures ----
     Each ingredient gets a colour (an option's own `color:` in salads.yml, else a guess
     from its name) and each slot draws its own shape, so a bowl's picture is built from
     what's in it: grains, leaves, veggie slices, protein cubes, crunchy bits, then a
     drizzle of dressing. Scattering is seeded by the bowl's contents, so the same salad
     always gets the same picture. */

  var COLORS = [
    // most specific first: the first match wins
    [/pickled ginger/, '#f4a6a6'], [/carrot ginger/, '#f08a24'], [/miso/, '#c68a3c'],
    [/tahini/, '#d8b46a'], [/chive|sage/, '#7a9e5f'], [/nuoc cham|fish sauce/, '#e76f51'],
    [/bibimbap|gochujang|kimchi/, '#d1495b'], [/coconut/, '#e8e2cf'], [/lime/, '#a3c83a'],
    [/lemon|everyday/, '#f6d55c'], [/mustard|dijon|shallot vinaigrette/, '#d4a017'],
    [/sesame dressing|asian sesame/, '#a0522d'], [/via carota|vinaigrette|dressing/, '#c9b458'],
    [/sweet potato|root veg/, '#c8553d'], [/beet/, '#8e2c48'], [/tomato/, '#e63946'],
    [/radish/, '#d64161'], [/bell pepper|pepper/, '#f4a261'], [/carrot/, '#f08a24'],
    [/corn/, '#f2c14e'], [/avocado/, '#6a994e'], [/cucumber/, '#8ab17d'],
    [/edamame|snap pea|pea shoot|sprout/, '#a7c957'], [/kale/, '#2d6a4f'], [/spinach/, '#386641'],
    [/arugula|rocket/, '#4f772d'], [/romaine|lettuce/, '#90be6d'], [/cabbage/, '#7b5ea7'],
    [/mint|basil|cilantro|herb/, '#52b788'], [/green/, '#5a8f3d'],
    [/farro/, '#b08968'], [/crispy quinoa/, '#d4a373'], [/quinoa/, '#e9d8a6'],
    [/brown rice/, '#c9a66b'], [/millet/, '#f0d58c'], [/barley/, '#d9c19a'],
    [/vermicelli|noodle|rice/, '#f1ece1'], [/rye/, '#7f5539'], [/crumb|crouton|bread/, '#d9a441'],
    [/tofu/, '#f3ead3'], [/chickpea/, '#e0b96a'], [/feta|cheese/, '#fbfaf5'], [/egg/, '#f9c74f'],
    [/almond/, '#c68b59'], [/walnut/, '#8d6346'], [/pecan/, '#7a4a2a'], [/pumpkin seed|pepita/, '#6b8f4e'],
    [/sesame/, '#efe3c2'], [/peanut/, '#c99a5b'], [/shallot|onion/, '#b5651d'], [/seaweed|nori/, '#1b3a2f']
  ];
  var FALLBACK = ['#e63946', '#f4a261', '#2a9d8f', '#e9c46a', '#1a4b8a', '#8ab17d'];

  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  // A small seeded random (mulberry32)
  function seeded(seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function colorFor(slots, key, name) {
    var o = findOption(slotOf(slots, key), name);
    if (o && /^#(?:[0-9a-f]{3}){1,2}$/i.test(String(o.color || ''))) return o.color;
    var n = String(name).toLowerCase();
    for (var i = 0; i < COLORS.length; i++) if (COLORS[i][0].test(n)) return COLORS[i][1];
    return FALLBACK[hash(n) % FALLBACK.length];
  }

  var INK = '#111';
  function f(n) { return Math.round(n * 10) / 10; }

  // A random point inside the bowl, at most `r` from the centre
  function spot(rng, r) {
    var a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * r;
    return { x: 100 + Math.cos(a) * d, y: 100 + Math.sin(a) * d, rot: Math.round(rng() * 360) };
  }

  var SHAPES = {
    base: function (c, p) { return '<ellipse cx="' + f(p.x) + '" cy="' + f(p.y) + '" rx="5" ry="2.6" transform="rotate(' + p.rot + ' ' + f(p.x) + ' ' + f(p.y) + ')" fill="' + c + '" stroke="' + INK + '" stroke-width="1"/>'; },
    leaves: function (c, p) { return '<path d="M-13 0Q0-11 13 0Q0 11-13 0Z" transform="translate(' + f(p.x) + ' ' + f(p.y) + ') rotate(' + p.rot + ')" fill="' + c + '" stroke="' + INK + '" stroke-width="1.5"/><path d="M-10 0H10" transform="translate(' + f(p.x) + ' ' + f(p.y) + ') rotate(' + p.rot + ')" stroke="' + INK + '" stroke-width="1" opacity=".45"/>'; },
    veggies: function (c, p) { return '<circle cx="' + f(p.x) + '" cy="' + f(p.y) + '" r="8" fill="' + c + '" stroke="' + INK + '" stroke-width="1.5"/><circle cx="' + f(p.x) + '" cy="' + f(p.y) + '" r="4" fill="#fff" opacity=".35"/>'; },
    protein: function (c, p) { return '<rect x="-6.5" y="-6.5" width="13" height="13" rx="2" transform="translate(' + f(p.x) + ' ' + f(p.y) + ') rotate(' + p.rot + ')" fill="' + c + '" stroke="' + INK + '" stroke-width="1.5"/>'; },
    crunch: function (c, p) { return '<path d="M0-4L3.5 3H-3.5Z" transform="translate(' + f(p.x) + ' ' + f(p.y) + ') rotate(' + p.rot + ')" fill="' + c + '" stroke="' + INK + '" stroke-width="1"/>'; }
  };
  var PER_ITEM = { base: 26, leaves: 6, veggies: 5, protein: 5, crunch: 12 };

  // A wavy drizzle across the bowl
  function drizzle(c, rng) {
    var out = '';
    for (var k = 0; k < 2; k++) {
      var y = 70 + k * 45 + rng() * 15, d = 'M28 ' + f(y);
      for (var x = 28; x < 172; x += 24) d += ' q12 ' + f(-14 + rng() * 6) + ' 24 0';
      out += '<path d="' + d + '" fill="none" stroke="' + INK + '" stroke-width="6" stroke-linecap="round" opacity=".9"/>' +
        '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="3.5" stroke-linecap="round"/>';
    }
    return out;
  }

  /* The bowl as an SVG string. opts.title labels it for screen readers (otherwise it's
     decorative); opts.id makes its clip-path id unique when several are on one page. */
  function bowlArt(slots, bowl, opts) {
    opts = opts || {};
    var sig = slots.map(function (s) { return (bowl[s.key] || []).join('|').toLowerCase(); }).join('/');
    var rng = seeded(hash(sig));
    var id = 'bowl-clip-' + (opts.id != null ? opts.id : hash(sig).toString(36));
    var body = '';
    slots.forEach(function (s) {
      var picks = bowl[s.key] || [];
      if (!picks.length) return;
      if (s.key === 'dressing') { body += drizzle(colorFor(slots, s.key, picks[0]), rng); return; }
      var shape = SHAPES[s.key] || SHAPES.veggies;
      var n = PER_ITEM[s.key] || 5;
      var reach = s.key === 'base' ? 78 : 70;
      picks.forEach(function (name) {
        var c = colorFor(slots, s.key, name);
        for (var i = 0; i < n; i++) body += shape(c, spot(rng, reach));
      });
    });
    var label = opts.title ? ' role="img" aria-label="' + String(opts.title).replace(/[&<>"]/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch];
    }) + '"' : ' aria-hidden="true"';
    return '<svg class="bowl-art" viewBox="0 0 206 206" xmlns="http://www.w3.org/2000/svg"' + label + '>' +
      '<circle cx="106" cy="106" r="96" fill="#E63946"/>' +
      '<circle cx="100" cy="100" r="96" fill="' + INK + '"/>' +
      '<circle cx="100" cy="100" r="86" fill="#f5f3ee"/>' +
      (body
        ? '<clipPath id="' + id + '"><circle cx="100" cy="100" r="86"/></clipPath><g clip-path="url(#' + id + ')">' + body + '</g>'
        : '<circle cx="100" cy="100" r="62" fill="none" stroke="#d6d1c6" stroke-width="3" stroke-dasharray="8 8"/>') +
      '</svg>';
  }

  /* A line icon for each slot, drawn on a 24x24 grid in currentColor */
  var ICONS = {
    base: '<path d="M3 12h18a9 9 0 0 1-18 0Z"/><path d="M7 9.5l1-1.5M11 9V7M15 9.5l-1-1.5M17.5 10l.5-1.6"/>',
    leaves: '<path d="M5 19C5 10 10 5 20 4c-1 10-6 15-15 15Z"/><path d="M5 19l9-9"/>',
    veggies: '<path d="M14.5 9.5L4 20l1 0c6-2 9.5-5 10.5-9"/><path d="M14.5 9.5c1 1 1.2 1.5 1 1.5M15 7c1-2 3-3 5-3-1 1-1.2 2-1 3 1-.3 2-.2 2.5.3-2 1-3.5 1.5-5 1"/>',
    protein: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9Z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
    crunch: '<path d="M12 3c3 2 4 6 0 10-4-4-3-8 0-10Z"/><circle cx="6" cy="17" r="2"/><circle cx="12" cy="19" r="1.5"/><circle cx="18" cy="16.5" r="2.5"/>',
    dressing: '<path d="M12 3c3.5 4.5 6 8 6 11a6 6 0 0 1-12 0c0-3 2.5-6.5 6-11Z"/><path d="M9.5 15a2.5 2.5 0 0 0 2.5 2.5"/>'
  };

  function slotIcon(key) {
    var d = ICONS[key] || '<circle cx="12" cy="12" r="7"/>';
    return '<svg class="slot-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  }

  return {
    emptyBowl: emptyBowl, toggle: toggle, isEmpty: isEmpty, count: count,
    surprise: surprise, reroll: reroll, linkedRecipes: linkedRecipes, groceryItems: groceryItems,
    suggestName: suggestName, fromSaved: fromSaved, toSaved: toSaved, upsert: upsert, remove: remove,
    matchSaved: matchSaved, colorFor: colorFor, bowlArt: bowlArt, slotIcon: slotIcon
  };
});
