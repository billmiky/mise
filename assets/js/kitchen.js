/* Kitchen sense shared by the plan, pantry, grocery and recipe pages. Exposes window.Kitchen.
   - fresh():       what fresh thing a line is about, and roughly how long it keeps
   - useSoon():     which on-hand items to cook first
   - usedUp():      which on-hand items a recipe uses
   - suggestWeek(): dinners that share the ingredients you'd otherwise buy for one meal
   - parseAsk() / rankFor(): "half a cabbage, tired carrots, 30 minutes" -> your recipes
   Pure functions, no page access. Load pantry-match.js first.
   Tests: node --test tools/test_kitchen.mjs */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.Kitchen = factory(root.PantryMatch);
})(typeof self !== 'undefined' ? self : this, function (PM) {
  'use strict';

  /* ---------------- Fresh ingredients ----------------
     [name, days it keeps, how much sharing it helps (0-1), pattern]. First match wins.
     Days are kitchen rules of thumb for the fridge or counter, meant for "cook this first",
     not food-safety advice. Sharing is 1 for things sold in bigger amounts than one dinner
     uses, low for things that keep or that everyone buys anyway, 0 for the main protein. */
  var FRESH = [
    ['ground meat', 2, 0, /\bground (?:beef|pork|turkey|chicken|lamb|meat)\b/],
    ['shrimp', 2, 0, /\b(?:shrimp|prawns?)\b/],
    ['fish', 2, 0, /\b(?:salmon|cod|halibut|tilapia|flounder|fluke|trout|haddock|sea bass|snapper|scallops|white fish|fish fillets?)\b/],
    ['bacon', 10, 0, /\b(?:bacon|pancetta|prosciutto)\b/],
    ['sausage', 4, 0, /\b(?:sausages?|chorizo)\b/],
    ['chicken', 2, 0, /\bchicken\b/],
    ['turkey', 2, 0, /\bturkey\b/],
    ['beef', 4, 0, /\b(?:beef|steak|short ribs?|brisket)\b/],
    ['pork', 4, 0, /\bpork\b/],
    ['lamb', 4, 0, /\blamb\b/],
    ['tofu', 14, 0, /\btofu\b/],

    ['cilantro', 7, 1, /\b(?:cilantro|fresh coriander|coriander (?:leaves|sprigs))\b/],
    ['parsley', 7, 1, /\bparsley\b/],
    ['basil', 5, 1, /\bbasil\b/],
    ['mint', 7, 1, /\bmint\b/],
    ['dill', 7, 1, /\bdill\b/],
    ['chives', 7, 1, /\bchives?\b/],
    ['thyme', 10, 1, /\bfresh thyme\b|\bthyme (?:sprigs?|leaves)\b|\bsprigs? (?:of )?(?:fresh )?thyme\b/],
    ['rosemary', 14, 1, /\bfresh rosemary\b|\bsprigs? (?:of )?(?:fresh )?rosemary\b|\brosemary sprigs?\b/],
    ['sage', 10, 1, /\bfresh sage\b|\bsage leaves\b/],

    ['arugula', 5, 1, /\barugula\b/],
    ['spinach', 5, 1, /\bspinach\b/],
    ['kale', 7, 1, /\bkale\b/],
    ['chard', 5, 1, /\bchard\b/],
    ['bok choy', 5, 1, /\bbok choy\b/],
    ['lettuce', 7, 1, /\b(?:lettuces?|romaine|little gems?|mixed greens|salad greens)\b/],
    ['brussels sprouts', 10, 1, /\bbrussels? sprouts?\b/],
    ['bean sprouts', 3, 1, /\b(?:bean|mung) ?(?:bean )?sprouts?\b/],
    ['cabbage', 30, 1, /\bcabbages?\b/],
    ['broccoli', 6, 0.7, /\bbroccoli(?:ni)?\b/],
    ['cauliflower', 10, 1, /\bcauliflower\b/],
    ['green beans', 6, 1, /\b(?:green|string) beans?\b|\bharicots? verts?\b/],
    ['snap peas', 5, 1, /\b(?:snap|snow) peas?\b/],
    ['asparagus', 4, 1, /\basparagus\b/],
    ['mushrooms', 6, 1, /\b(?:mushrooms?|shiitakes?|cremini)\b/],
    ['cucumber', 8, 0.7, /\bcucumbers?\b/],
    ['zucchini', 7, 0.7, /\bzucchinis?\b/],
    ['eggplant', 7, 0.7, /\beggplants?\b/],
    ['bell pepper', 10, 0.7, /\b(?:bell|sweet) peppers?\b|\b(?:red|green|yellow|orange) peppers?\b/],
    ['chiles', 12, 0.5, /\b(?:jalape[nñ]os?|serranos?|scotch bonnets?|poblanos?|habaneros?|shishitos?|thai chil(?:e|i|li)e?s?|(?:fresh|red|green) chil(?:e|i|li)e?s?)\b/],
    ['tomatoes', 6, 0.7, /\btomato(?:es)?\b/],
    ['avocado', 4, 0.5, /\bavocados?\b/],
    ['scallions', 10, 0.8, /\b(?:scallions?|green onions?|spring onions?)\b/],
    ['leeks', 12, 1, /\bleeks?\b/],
    ['celery', 14, 1, /\bcelery\b/],
    ['fennel', 10, 1, /\bfennel\b/],
    ['radishes', 12, 1, /\b(?:radish(?:es)?|daikon)\b/],
    ['carrots', 28, 0.4, /\bcarrots?\b/],
    ['beets', 21, 0.7, /\b(?:beets?|beetroots?)\b/],
    ['sweet potatoes', 28, 0.4, /\bsweet potato(?:es)?\b/],
    ['potatoes', 28, 0.3, /\bpotato(?:es)?\b/],
    ['squash', 45, 0.4, /\b(?:squash(?:es)?|butternut)\b/],
    ['corn', 4, 0.5, /\bcorn\b(?!-fed)/],
    ['lemongrass', 14, 1, /\blemongrass\b/],
    ['ginger', 21, 0.3, /\bginger\b/],
    ['shallots', 30, 0.3, /\bshallots?\b/],

    ['strawberries', 4, 1, /\bstrawberr(?:y|ies)\b/],
    ['raspberries', 3, 1, /\b(?:rasp|black)berr(?:y|ies)\b/],
    ['blueberries', 7, 1, /\bblueberr(?:y|ies)\b/],
    ['peaches', 5, 0.5, /\bpeach(?:es)?\b/],
    ['mango', 5, 0.5, /\bmango(?:e?s)?\b/],
    ['bananas', 5, 0.5, /\bbananas?\b/],
    ['pineapple', 4, 1, /\bpineapples?\b/],
    ['pears', 7, 0.5, /\bpears?\b/],
    ['apples', 28, 0.3, /\bapples?\b/],
    ['limes', 21, 0.3, /\blimes?\b/],
    ['lemons', 21, 0.3, /\blemons?\b/],
    ['oranges', 21, 0.3, /\boranges?\b/],

    ['buttermilk', 14, 1, /\bbuttermilk\b/],
    ['yogurt', 14, 0.7, /\byogh?urt\b/],
    ['sour cream', 14, 1, /\bsour cream\b|\bcr[eè]me fra[iî]che\b/],
    ['cottage cheese', 10, 1, /\bcottage cheese\b/],
    ['ricotta', 7, 1, /\bricotta\b/],
    ['feta', 14, 0.7, /\bfeta\b/],
    ['heavy cream', 10, 1, /\b(?:heavy|whipping|double) cream\b/],
    ['mozzarella', 10, 0.7, /\bmozzarella\b/],
    ['milk', 7, 0.3, /\bmilk\b/]
  ];

  // Shelf-stable versions of the things above
  var NOT_FRESH = new RegExp('\\b(?:' + [
    'stock', 'broth', 'bouillon', 'powder', 'powdered', 'dried', 'dry', 'canned', 'tinned', 'jarred', 'frozen',
    'pickled', 'pickles?', 'candied', 'crystallized', 'paste', 'pur[eé]e', 'sauce', 'vinegar', 'oils?', 'jam', 'jelly',
    'preserves', 'syrup', 'extract', 'starch', 'cornstarch', 'corn ?meal', 'tortillas?', 'chips?', 'crackers?', 'crisps?',
    'flakes?', 'seeds?', 'noodles?', 'flour', 'ketchup', 'salsa', 'pesto', 'chutney', 'relish', 'seasoning', 'spice',
    'wine', 'cider', 'cans?', 'jars?', 'coconut milk', 'coconut cream', 'almond milk', 'oat milk', 'soy milk',
    'condensed milk', 'evaporated milk', 'fried shallots', 'crispy shallots', 'sun-dried', 'freeze-dried',
    'crushed tomatoes', 'diced tomatoes', 'peeled tomatoes', 'mint chocolate', 'buns?', 'dumplings?', 'kimchi',
    'crushed red pepper', 'ground red pepper', 'ground(?! (?:beef|pork|turkey|chicken|lamb|meat)\\b)'
  ].join('|') + ')\\b', 'i');

  function freshIn(text) {
    if (NOT_FRESH.test(text)) return false;
    for (var i = 0; i < FRESH.length; i++) {
      if (FRESH[i][3].test(text)) return { name: FRESH[i][0], days: FRESH[i][1], share: FRESH[i][2] };
    }
    return null;
  }

  // The fresh thing a recipe line, receipt line or list item is about: {name, days, share} or null
  function fresh(line) {
    var s = String(line || '').toLowerCase().replace(/\(cilantro\)/g, ' cilantro ').replace(/\([^)]*\)/g, ' ')
      .replace(/\bfresh or frozen\b|\bfrozen or fresh\b/g, ' ');
    // "1 jalapeño, seeds removed" is decided by the part before the comma when that names something
    var head = freshIn(s.split(/,|;| for serving| to serve| such as | plus /)[0]);
    if (head !== null) return head || null;
    return freshIn(s) || null;
  }

  var WATER = /^(?:(?:ice|warm|cold|hot|boiling|lukewarm|pasta|cooking) )*(?:water|ice)(?: cube)?s?$/;
  var OPTIONAL = /\boptional\b|\bfor (?:serving|garnish|dusting|greasing)\b|\bto serve\b/i;

  // A recipe line as {raw, name, fresh, key}; null for headings, water and lines that name nothing
  function readLine(raw) {
    if (!raw || /:\s*$/.test(raw)) return null;
    var f = fresh(raw), key = PM.matchKey(raw);
    if ((!f && !key) || WATER.test(key)) return null;
    return { raw: raw, fresh: f, key: key, name: f ? f.name : PM.prettyName(raw), optional: OPTIONAL.test(raw) };
  }

  function linesOf(recipe) {
    if (!recipe._lines) recipe._lines = (recipe.ingredients || []).map(readLine).filter(Boolean);
    return recipe._lines;
  }

  // A noodle isn't rice, even if it's a rice noodle
  var MADE_FROM = /(?:^|[ _])(?:noodle|paper|wrapper|tortilla|crumb|breadcrumb|chip|cake|cracker|bun|pasta|vermicelli|flake)$/;

  function sameThing(line, item) {
    if (line.fresh && item.fresh) return line.fresh.name === item.fresh.name;
    if (!line.key || !item.key) return false;
    // Bell peppers and the pepper in "salt and pepper" both come out of matchKey as "pepper"
    if ((line.fresh || item.fresh) && /(?:^| )pepper$/.test(line.key) && /(?:^| )pepper$/.test(item.key)) return false;
    if (MADE_FROM.test(line.key) !== MADE_FROM.test(item.key)) return false;
    return PM.matches(line.key, item.key);
  }

  /* ---------------- Pantry ---------------- */

  // pantry.yml -> [{name, fresh, key, staple, entry}]
  function readPantry(pantry) {
    var out = [];
    ((pantry && pantry.staples) || []).forEach(function (s) {
      var key = PM.matchKey(s);
      if (key) out.push({ name: String(s), fresh: null, key: key, staple: true });
    });
    ((pantry && pantry.on_hand) || []).forEach(function (e) {
      var item = String((e && e.item) || ''), f = fresh(item), key = PM.matchKey(item);
      if (f || key) out.push({ name: item, fresh: f, key: key, staple: false, entry: e });
    });
    return out;
  }

  function dayNumber(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? Math.round(Date.UTC(+m[1], m[2] - 1, +m[3]) / 86400000) : null;
  }

  // Days an on-hand entry has left; null if it isn't perishable or has no date
  function daysLeft(entry, today) {
    var f = fresh(entry.item), keeps = parseInt(entry.keeps, 10) || (f && f.days);
    var added = dayNumber(entry.added);
    return keeps && added !== null ? added + keeps - dayNumber(today) : null;
  }

  // On-hand items with `within` days or fewer left, soonest first. left < 0 means past its best.
  function useSoon(onHand, today, within) {
    return (onHand || []).map(function (e) { return { entry: e, item: e.item, fresh: fresh(e.item), left: daysLeft(e, today) }; })
      .filter(function (x) { return x.left !== null && x.left <= (within === undefined ? 3 : within); })
      .sort(function (a, b) { return a.left - b.left; });
  }

  // On-hand entries (never staples) that a recipe's ingredients use
  function usedUp(ingredients, onHand) {
    var lines = linesOf({ ingredients: ingredients });
    return readPantry({ on_hand: onHand }).filter(function (p) {
      return lines.some(function (l) { return sameThing(l, p); });
    }).map(function (p) { return p.entry; });
  }

  /* ---------------- Suggest a week ---------------- */

  var MAINS = [
    ['chicken', /chicken/], ['turkey', /turkey/], ['shrimp', /shrimp|prawn/], ['fish', /salmon|cod\b|tuna|fluke|halibut|fish\b(?! sauce)/],
    ['pork', /pork|bacon|sausage/], ['beef', /beef|steak|bulgogi/], ['tofu', /tofu/], ['chickpeas', /chickpea|chana/],
    ['lentils', /lentil|dal\b/], ['ground meat', /ground meat|meatball/], ['beans', /\bbeans?\b(?! sprout)/], ['eggs', /\beggs?\b/]
  ];
  var STYLES = ['taco', 'noodle', 'pasta', 'salad', 'soup', 'curry', 'bowl', 'sandwich', 'banh mi', 'casserole', 'stew',
    'pizza', 'burger', 'dumpling', 'ramen', 'pho', 'laksa', 'meatball'];

  var CUISINES = ['american', 'british', 'caribbean', 'chinese', 'ethiopian', 'filipino', 'french', 'greek', 'hawaiian',
    'indian', 'indonesian', 'italian', 'japanese', 'korean', 'lao', 'malaysian', 'mediterranean', 'mexican', 'middle eastern', 'haitian', 'southern', 'peruvian', 'taiwanese',
    'moroccan', 'persian', 'spanish', 'thai', 'turkish', 'vietnamese', 'burmese'];

  function cuisineOf(recipe) {
    var tags = tagSet(recipe);
    return String(recipe.cuisine || '').toLowerCase() || CUISINES.filter(function (c) { return tags.indexOf(c) !== -1; })[0] || '';
  }

  function prepare(recipe, pantry) {
    var title = String(recipe.title || '').toLowerCase();
    var buy = {}, share = {}, soonest = 99;
    linesOf(recipe).forEach(function (l) {
      if (l.fresh) {
        soonest = Math.min(soonest, l.fresh.days);
        if (l.fresh.share) share[l.fresh.name] = l.fresh.share;
      }
      if (l.optional) return;
      if (!pantry.some(function (p) { return sameThing(l, p); })) buy[l.fresh ? l.fresh.name : l.key] = true;
    });
    var main = MAINS.filter(function (m) { return m[1].test(title); })[0] ||
      MAINS.filter(function (m) { return linesOf(recipe).some(function (l) { return !l.optional && m[1].test(l.name); }); })[0];
    return {
      slug: recipe.slug, rating: +recipe.rating || 0, buy: Object.keys(buy), share: share, soonest: soonest,
      main: main ? main[0] : '', cuisine: cuisineOf(recipe),
      style: STYLES.filter(function (s) { return title.indexOf(s) !== -1; })[0] || '',
      words: title.split(/[^a-z]+/).filter(function (w) { return w.length > 3 && w !== 'with'; })
    };
  }

  function tally(list) {
    var out = {};
    list.forEach(function (k) { if (k) out[k] = (out[k] || 0) + 1; });
    return out;
  }

  function overlap(a, b) {
    var same = a.filter(function (w) { return b.indexOf(w) !== -1; }).length;
    return same / (Math.min(a.length, b.length) || 1);
  }

  // Higher is better: liked, fewer things to buy, sharing what spoils, using up what's here, not samey
  function scorePlan(plan, soon) {
    var score = 0, sharing = 0, buy = {}, shared = {}, weight = {};
    plan.forEach(function (r) {
      score += 0.6 * (r.rating || 3);
      r.buy.forEach(function (k) { buy[k] = true; });
      Object.keys(r.share).forEach(function (k) { shared[k] = (shared[k] || 0) + 1; weight[k] = r.share[k]; });
    });
    score -= 0.15 * Object.keys(buy).length;
    Object.keys(shared).forEach(function (k) {
      sharing += weight[k] * Math.min(shared[k] - 1, 2);
      if (soon[k]) score += 1.5;
    });
    score += 2.2 * Math.sqrt(sharing);        // levels off, or five herb-heavy noodle salads would always win
    [['main', 0.5, 1.5], ['cuisine', 0.5, 1.5], ['style', 0.8, 1.5]].forEach(function (rule) {
      var n = tally(plan.map(function (r) { return r[rule[0]]; }));
      Object.keys(n).forEach(function (k) {
        if (n[k] > 1) score -= rule[1];
        if (n[k] > 2) score -= rule[2] * (n[k] - 2);
      });
    });
    for (var i = 0; i < plan.length; i++) {
      for (var j = i + 1; j < plan.length; j++) if (overlap(plan[i].words, plan[j].words) > 0.5) score -= 2;
    }
    return score;
  }

  function soonNames(pantryFile, today) {
    var out = {};
    useSoon(pantryFile && pantryFile.on_hand, today, 5).forEach(function (x) {
      if (x.left >= 0 && x.fresh) out[x.fresh.name] = true;
    });
    return out;
  }

  /* Pick `count` dinners from `pool` (recipes) that go well with `kept` (already planned).
     Tries every candidate in every open slot, keeps the best change, and repeats until nothing
     improves. Returns recipes with the quickest to spoil first, so fish is cooked before cabbage. */
  function suggestWeek(pool, kept, count, pantryFile, today) {
    var pantry = readPantry(pantryFile), soon = soonNames(pantryFile, today);
    var bySlug = {};
    var ready = pool.map(function (r) { bySlug[r.slug] = r; return prepare(r, pantry); });
    var fixed = kept.map(function (r) { return prepare(r, pantry); });
    var open = ready.slice(0, count);

    for (var pass = 0; pass < 8; pass++) {
      var improved = false;
      for (var i = 0; i < open.length; i++) {
        var rest = fixed.concat(open.filter(function (_, j) { return j !== i; }));
        var best = open[i], bestScore = scorePlan(rest.concat([best]), soon);
        ready.forEach(function (r) {
          if (open.indexOf(r) !== -1) return;
          var s = scorePlan(rest.concat([r]), soon);
          if (s > bestScore + 1e-9) { best = r; bestScore = s; }
        });
        if (best !== open[i]) { open[i] = best; improved = true; }
      }
      if (!improved) break;
    }

    var out = [], left = open.slice().sort(function (a, b) { return a.soonest - b.soonest; });
    while (left.length) {
      var prev = out[out.length - 1];
      var next = left.filter(function (r) { return !prev || !r.main || r.main !== prev.main; })[0] || left[0];
      left.splice(left.indexOf(next), 1);
      out.push(next);
    }
    return out.map(function (r) { return bySlug[r.slug]; });
  }

  // What a set of dinners adds up to: { buy: n, shared: [{name, slugs}], usesSoon: [names] }
  function summarize(recipes, pantryFile, today) {
    var pantry = readPantry(pantryFile), soon = soonNames(pantryFile, today);
    var buy = {}, shared = {}, uses = {};
    recipes.forEach(function (recipe) {
      var r = prepare(recipe, pantry);
      r.buy.forEach(function (k) { buy[k] = true; });
      Object.keys(r.share).forEach(function (k) {
        if (r.share[k] >= 0.4) (shared[k] = shared[k] || []).push(r.slug);
      });
      linesOf(recipe).forEach(function (l) { if (l.fresh && soon[l.fresh.name]) uses[l.fresh.name] = true; });
    });
    return {
      buy: Object.keys(buy).length,
      shared: Object.keys(shared).filter(function (k) { return shared[k].length > 1; })
        .map(function (k) { return { name: k, slugs: shared[k] }; })
        .sort(function (a, b) { return b.slugs.length - a.slugs.length; }),
      usesSoon: Object.keys(uses)
    };
  }

  /* ---------------- "Cook around this" ---------------- */

  // Amounts and moods people type that aren't part of the ingredient
  var CHATTER = /\b(?:i|we|have|got|there'?s|half|quarter|third|some|an?|the|my|few|couple|bit|bits|little|of|tired|sad|leftover|left ?over|old|aging|wilted|wilting|limp|soft|random|extra|lots|loads|ton|remaining|last|rest|end|about|something|anything|please|need|to|use|up|using|dinner|recipes?|for|that|is|are|going|bad|bunch|bag|head|box|carton|container|tub|jar|pack|packet)\b/g;
  var WORD_NUM = { a: 1, an: 1, one: 1, two: 2, three: 3 };

  function readItem(text) {
    var clean = text.replace(CHATTER, ' ').replace(/[^a-zñéèîç' -]/g, ' ').replace(/\s+/g, ' ').trim();
    // On its own "peppers" means the vegetable
    if (/^peppers?$/.test(clean)) clean = 'bell pepper';
    var key = PM.matchKey(clean), f = fresh(clean);
    return clean && (key || f) ? { label: clean, key: key, fresh: f } : null;
  }

  function parseAsk(text) {
    var s = ' ' + String(text || '').toLowerCase().replace(/[’‘]/g, "'") + ' ';
    var ask = { items: [], without: [], maxMinutes: null, tags: [], kid: false };
    function take(re, fn) { s = s.replace(re, function () { fn.apply(null, arguments); return ' , '; }); }

    var lead = '(?:\\b(?:in|under|within|less than|up to|at most|max|about|around|only|have|got)\\s+)*';
    take(new RegExp(lead + '\\bhalf an hour\\b', 'g'), function () { ask.maxMinutes = 30; });
    take(new RegExp(lead + '\\b(?:(\\d+(?:\\.\\d+)?)\\s*-?|(an?|one|two|three)\\s+)\\s*(hours?|hrs?|h|minutes?|mins?|m)\\b(?:\\s+(?:max|or less|tops|or so))?', 'g'),
      function (_, n, word, unit) {
        ask.maxMinutes = Math.round((n ? +n : WORD_NUM[word]) * (unit.charAt(0) === 'h' ? 60 : 1));
      });
    take(/\b(?:quick|fast)\b/g, function () { if (!ask.maxMinutes) ask.maxMinutes = 30; });
    take(/\b(?:kid|kids|kid-friendly|kid friendly|family)\b/g, function () { ask.kid = true; });
    take(/\b(vegetarian|vegan|gluten[- ]free)\b/g, function (_, t) { ask.tags.push(t.replace(' ', '-')); });
    take(/\b(?:no|without|not|minus|hold the)\s+([a-zñéèîç' -]+?)(?=\s*(?:,|;|\.|\n|\bbut\b|\bwith\b|$))/g, function (_, t) {
      // "no shrimp or peanuts" rules out both. Better to leave out too much than to serve it.
      t.split(/\b(?:or|and|nor|no)\b/).forEach(function (part) {
        var item = readItem(part);
        if (item) ask.without.push(item);
      });
    });

    var seen = {};
    s.split(/,|;|\.|\n|\+|&|\band\b|\bwith\b|\bor\b|\bbut\b|\bplus\b/).forEach(function (part) {
      var item = readItem(part);
      if (!item || seen[item.label]) return;
      seen[item.label] = true;
      ask.items.push(item);
    });
    return ask;
  }

  function minutesOf(recipe) {
    var total = parseInt(recipe.total_time, 10);
    if (total) return total;
    var cook = parseInt(recipe.cook_time, 10), prep = parseInt(recipe.prep_time, 10);
    return cook ? cook + (prep || 0) : null;
  }

  function tagSet(recipe) {
    var tags = recipe.tags || [];
    return (Array.isArray(tags) ? tags : String(tags).split(/\s+/)).map(function (t) { return String(t).toLowerCase(); });
  }

  // Ruling something out also covers what's made from it ("no peanuts" means no peanut butter)
  function mentions(recipe, lines, item) {
    var word = item.label.replace(/ies$/, 'y').replace(/(?:([^aeiou])es|s)$/, '$1').replace(/[^a-zñéèîç -]/g, '');
    var re = new RegExp('(?:^|[^a-z])' + word + '(?:s|es)?(?![a-z])', 'i');
    return re.test(recipe.title || '') || lines.some(function (l) { return sameThing(l, item); }) ||
      (recipe.ingredients || []).some(function (raw) { return re.test(raw); });
  }

  /* Recipes that use what was asked for, best first:
     [{recipe, hits: [labels], misses: [labels], need: [names still to buy], minutes}] */
  function rankFor(recipes, ask, pantryFile) {
    var pantry = readPantry(pantryFile);
    return recipes.map(function (recipe) {
      var lines = linesOf(recipe), title = String(recipe.title || '').toLowerCase(), tags = tagSet(recipe);
      if (ask.tags.some(function (t) { return tags.indexOf(t) === -1; })) return null;
      if (ask.kid && String(recipe.kid_friendly) !== 'true') return null;
      if (ask.without.some(function (w) { return mentions(recipe, lines, w); })) return null;
      var minutes = minutesOf(recipe);
      if (ask.maxMinutes && minutes && minutes > ask.maxMinutes) return null;

      var score = 0, hits = [], misses = [];
      ask.items.forEach(function (item) {
        var word = item.label.replace(/(?:es|s)$/, '');
        var inTitle = title.indexOf(word) !== -1;
        var used = lines.some(function (l) { return sameThing(l, item); });
        if (used || inTitle || tags.indexOf(word) !== -1) {      // "tacos" is a dish, found by title or tag
          hits.push(item.label);
          score += (used ? 10 : 8) + (used && inTitle ? 2 : 0);
        } else misses.push(item.label);
      });
      if (ask.items.length && !hits.length) return null;

      var need = [];
      lines.forEach(function (l) {
        if (l.optional || need.indexOf(l.name) !== -1) return;
        if (ask.items.concat(pantry).some(function (p) { return sameThing(l, p); })) return;
        need.push(l.name);
      });
      score -= 0.4 * Math.min(need.length, 15);
      score += 0.4 * (+recipe.rating || 2.5);
      if (ask.maxMinutes && !minutes) score -= 4;                // might fit, but nobody wrote down how long it takes
      return { recipe: recipe, hits: hits, misses: misses, need: need, minutes: minutes, score: score };
    }).filter(Boolean).sort(function (a, b) { return b.score - a.score; });
  }

  // Household things that shouldn't land in the pantry after shopping
  var NOT_FOOD = /\b(?:towels?|tissues?|toilet|foil|parchment|plastic wrap|cling|zip ?locks?|trash|garbage|soap|detergent|sponges?|shampoo|conditioner|toothpaste|tooth|batter(?:y|ies)|bulbs?|napkins?|paper plates?|diapers?|wipes|bleach|cleaner|laundry|dish(?:washer)? (?:soap|pods|tabs)|candles?|flowers?|cat|dog|pet|litter|razors?|lotion|sunscreen|band-?aids?)\b/i;
  function isFood(text) { return !NOT_FOOD.test(String(text || '')); }

  return { fresh: fresh, readPantry: readPantry, sameThing: sameThing, daysLeft: daysLeft, useSoon: useSoon, usedUp: usedUp,
           suggestWeek: suggestWeek, summarize: summarize, parseAsk: parseAsk, rankFor: rankFor, isFood: isFood };
});
