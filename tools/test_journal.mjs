// Run: node --test tools/test_journal.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const J = createRequire(import.meta.url)('../assets/js/journal.js');

const RECIPE = `---
layout: recipe
title: Soup
ingredients:
- 1 onion
last_made: null
rating: null
yield: 4 servings
---
Body.
`;

test('the first cook is logged and nothing else changes', () => {
  const out = J.addCook(RECIPE, { date: '2026-12-24', rating: 4, note: 'Less salt: half', photo: 'cooks/soup-1.jpg' });
  assert.equal(out, RECIPE
    .replace('last_made: null', 'last_made: 2026-12-24')
    .replace('rating: null', 'rating: 4')
    .replace('yield: 4 servings\n', "yield: 4 servings\ncooks:\n- date: 2026-12-24\n  rating: 4\n  note: 'Less salt: half'\n  photo: cooks/soup-1.jpg\n"));
});

test('newest first, whatever order they are logged in', () => {
  let t = J.addCook(RECIPE, { date: '2026-12-10', rating: 5 });
  t = J.addCook(t, { date: '2026-12-20', note: 'line one\nline two' });
  t = J.addCook(t, { date: '2026-12-15' });
  assert.deepEqual(t.match(/- date: \S+/g), ['- date: 2026-12-20', '- date: 2026-12-15', '- date: 2026-12-10']);
  assert.match(t, /last_made: 2026-12-20/);
  assert.match(t, /note: line one line two/);
  assert.match(t, /^rating: 5$/m, 'no new rating keeps the old one');
});

test('a date from before the journal becomes its first entry', () => {
  const t = J.addCook(RECIPE.replace('last_made: null', "last_made: '2026-05-08'"), { date: '2026-12-24' });
  assert.match(t, /cooks:\n- date: 2026-12-24\n- date: 2026-05-08\n/);
});

test('removing an entry fixes last_made and names its photo', () => {
  let t = J.addCook(RECIPE, { date: '2026-12-10' });
  t = J.addCook(t, { date: '2026-12-20', photo: 'cooks/soup-2.jpg' });
  const one = J.removeCook(t, 0, '2026-12-20');
  assert.equal(one.photo, 'cooks/soup-2.jpg');
  assert.match(one.text, /last_made: 2026-12-10/);
  const none = J.removeCook(one.text, 0, '2026-12-10');
  assert.equal(none.text, RECIPE);
  assert.throws(() => J.removeCook(t, 0, '2026-12-10'), /changed since/);
});

test('entries indented by hand are understood', () => {
  const t = RECIPE.replace('yield:', "cooks:\n  - rating: 3\n    date: '2026-01-02'\nyield:");
  assert.match(J.removeCook(t, 0, '2026-01-02').text, /last_made: null/);
});

test('entries read back as written', () => {
  const cook = { date: '2026-12-24', rating: 4, note: "Don't skip: rest it # 10 min", photo: 'cooks/soup-1.jpg' };
  const t = J.addCook(J.addCook(RECIPE, { date: '2026-12-01' }), cook);
  assert.deepEqual(J.readCooks(t), [cook, { date: '2026-12-01' }]);
  assert.deepEqual(J.readCooks(RECIPE), []);
});

test('bad input is refused', () => {
  assert.throws(() => J.addCook(RECIPE, { date: '' }), /date/);
  assert.throws(() => J.addCook(RECIPE, { date: '2026-12-24', rating: 9 }), /1 to 5/);
});
