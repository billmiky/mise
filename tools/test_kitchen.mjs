// Run: node --test tools/test_kitchen.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.window = {};
require('../assets/js/pantry-match.js');
const K = require('../assets/js/kitchen.js')(globalThis.window.PantryMatch);
const name = (s) => (K.fresh(s) || {}).name || null;

test('fresh ingredients are recognised, shelf-stable cousins are not', () => {
  for (const [line, want] of [
    ['1 bunch scallions', 'scallions'], ['small handful of coriander (cilantro), roughly chopped', 'cilantro'],
    ['1 jalapeño, seeds removed', 'chiles'], ['2 pounds boneless, skinless chicken thighs', 'chicken'],
    ['1 lb. ground pork', 'ground meat'], ['½ small head of purple cabbage', 'cabbage'], ['1 red bell pepper', 'bell pepper'],
    ['3/4 cup fresh or frozen blueberries', 'blueberries'], ['Organic Baby Spinach 5oz', 'spinach'],
    ['1 quart chicken broth', null], ['1 (13-ounce) can coconut milk', null], ['1 teaspoon ground ginger', null],
    ['1 tablespoon cornstarch', null], ['2 tablespoons tomato paste', null], ['Salt and pepper', null],
    ['½ teaspoon crushed red pepper', null], ['1 teaspoon red pepper flakes', null], ['1 cup frozen peas', null],
    ['¼ cup fish sauce', null], ['1 teaspoon dried thyme', null]
  ]) assert.equal(name(line), want, line);
});

test('use soon: soonest first, past-it is negative, shelf-stable never shows', () => {
  const soon = K.useSoon([
    { item: 'cabbage', added: '2026-12-20' }, { item: 'spinach', added: '2026-12-20' }, { item: 'salmon', added: '2026-12-20' },
    { item: 'chicken broth', added: '2026-01-01' }, { item: 'cilantro' }, { item: 'kimchi', added: '2026-12-20', keeps: 5 }
  ], '2026-12-24');
  assert.deepEqual(soon.map((x) => [x.item, x.left]), [['salmon', -2], ['spinach', 1], ['kimchi', 1]]);
});

test('used up: on-hand items a recipe uses, not lookalikes', () => {
  const onHand = [{ item: 'cilantro' }, { item: 'red bell pepper' }, { item: 'rice noodles' }, { item: 'carrots' }];
  assert.deepEqual(K.usedUp(['¼ cup chopped cilantro', 'Salt and pepper', '1 cup rice', '2 carrots, grated'], onHand).map((e) => e.item),
    ['cilantro', 'carrots']);
});

const R = (slug, ingredients, more) => ({ slug, title: slug, ingredients, ...more });

test('suggestions prefer dinners that share what spoils', () => {
  const pool = [
    R('lentil stew', ['1 cup lentils', '2 leeks', '1 fennel bulb']),
    R('shrimp rolls', ['1 pound shrimp', '1 bunch mint', '1 head lettuce', '1 cucumber']),
    R('beet soup', ['3 beets', '1 bunch dill', '1 cup sour cream']),
    R('tofu larb', ['1 block tofu', '1 bunch mint', '1 head lettuce', '1 cucumber'])
  ];
  const got = K.suggestWeek(pool, [], 2, {}, '2026-12-24').map((r) => r.slug);
  assert.deepEqual(got, ['shrimp rolls', 'tofu larb'], 'shares mint, lettuce and cucumber; shrimp first');
  const s = K.summarize([pool[1], pool[3]], {}, '2026-12-24');
  assert.equal(s.buy, 5);
  assert.deepEqual(s.shared.map((x) => x.name).sort(), ['cucumber', 'lettuce', 'mint']);
});

test('suggestions work around kept dinners and what is about to go off', () => {
  const pool = [R('a', ['1 cauliflower']), R('b', ['1 bunch kale']), R('c', ['1 bunch chard'])];
  const kale = { on_hand: [{ item: 'kale', added: '2026-12-20' }] };
  assert.equal(K.suggestWeek(pool, [], 1, kale, '2026-12-24')[0].slug, 'b');
  assert.equal(K.suggestWeek(pool, [R('kept', ['1 bunch chard'])], 1, {}, '2026-12-24')[0].slug, 'c');
  assert.equal(K.suggestWeek(pool, [], 7, {}, '2026-12-24').length, 3, 'a small pool gives what it has');
});

test('asks are read the way people type them', () => {
  const read = (s) => { const a = K.parseAsk(s); return [a.items.map((i) => i.label), a.maxMinutes, a.without.map((i) => i.label), a.tags]; };
  assert.deepEqual(read('half a cabbage, tired carrots, 30 minutes'), [['cabbage', 'carrots'], 30, [], []]);
  assert.deepEqual(read('I have leftover rice and an egg'), [['rice', 'egg'], null, [], []]);
  assert.deepEqual(read('tofu, vegan, under an hour'), [['tofu'], 60, [], ['vegan']]);
  assert.deepEqual(read('noodles but no shrimp or peanuts, half an hour'), [['noodles'], 30, ['shrimp', 'peanuts'], []]);
  assert.deepEqual(read('1.5 hours'), [[], 90, [], []]);
  assert.deepEqual(read(''), [[], null, [], []]);
});

test('ranking: most hits first, filters respected', () => {
  const recipes = [
    R('slaw', ['½ cabbage', '2 carrots'], { total_time: '20' }),
    R('braise', ['1 cabbage', '3 carrots'], { total_time: '120' }),
    R('kimchi rice', ['1 cup kimchi', '1 cup rice'], { total_time: '15' }),
    R('shrimp slaw', ['1 cabbage', '1 pound shrimp'], { total_time: '25' }),
    R('sweet potato tacos', ['2 sweet potatoes', '8 tortillas'])
  ];
  const ask = (s) => K.rankFor(recipes, K.parseAsk(s), { staples: ['rice'] }).map((x) => x.recipe.slug);
  assert.deepEqual(ask('cabbage, carrots, 30 min'), ['slaw', 'shrimp slaw']);
  assert.deepEqual(ask('cabbage, no shrimp, 30 min'), ['slaw']);
  assert.deepEqual(ask('tacos'), ['sweet potato tacos']);
  assert.deepEqual(ask('dragonfruit'), []);
  assert.deepEqual(K.rankFor(recipes, K.parseAsk('kimchi'), { staples: ['rice'] })[0].need, []);
});

test('ruling something out covers what is made from it', () => {
  const recipes = [R('a', ['1 cabbage', '2 tablespoons peanut butter']), R('b', ['1 cabbage', '1 eggplant']),
    R('c', ['1 cabbage', '2 tomatoes']), R('d', ['1 cabbage', '2 eggs'])];
  const ask = (s) => K.rankFor(recipes, K.parseAsk(s), {}).map((x) => x.recipe.slug).sort().join('');
  assert.equal(ask('cabbage, no peanuts'), 'bcd');
  assert.equal(ask('cabbage, no eggs or tomatoes'), 'ab');
  assert.equal(ask('cabbage without tomato'), 'abd');
});

test('household items are not food', () => {
  assert.equal(K.isFood('paper towels'), false);
  assert.equal(K.isFood('dish soap'), false);
  assert.equal(K.isFood('collard greens'), true);
});
