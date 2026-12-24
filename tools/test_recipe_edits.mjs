// Run: node --test tools/test_recipe_edits.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { applyChanges, clearFromMealPlan } = createRequire(import.meta.url)('../assets/js/recipe-edits.js');

const SAMPLE = `---
layout: recipe
title: Soup
tags:
- Soup
- Easy
ingredients:
- 1 onion
directions:
- Cook it.
date_added: 2026-11-02
season:
- all
rating: null
kid_friendly: false
yield: 4 servings
---
Body text stays.
`;

test('only edited keys change; everything else is byte-identical', () => {
  const { text, changed } = applyChanges(SAMPLE, { title: 'Better Soup', kid_friendly: true });
  assert.ok(changed);
  assert.equal(text, SAMPLE.replace('title: Soup', 'title: Better Soup').replace('kid_friendly: false', 'kid_friendly: true'));
});

test('lists are rewritten and quoted when needed', () => {
  const { text } = applyChanges(SAMPLE, { ingredients: ['2 onions', '1 cup herbs: basil, dill', '10'] });
  assert.match(text, /ingredients:\n- 2 onions\n- '1 cup herbs: basil, dill'\n- '10'\ndirections:/);
});

test('optional fields are added, and removed when empty', () => {
  let r = applyChanges(SAMPLE, { prep_time: '15', cuisine: 'Thai' });
  assert.match(r.text, /yield: 4 servings\nprep_time: '15'\ncuisine: Thai\n---/);
  r = applyChanges(SAMPLE, { yield: '', tags: [] });
  assert.doesNotMatch(r.text, /yield|tags|Easy/);
});

test('no-op edit reports unchanged', () => {
  assert.equal(applyChanges(SAMPLE, { title: 'Soup' }).changed, false);
});

test('rejects bad input', () => {
  assert.throws(() => applyChanges(SAMPLE, { title: '  ' }), /can't be empty/);
  assert.throws(() => applyChanges(SAMPLE, { prep_time: '12 min' }), /whole number/);
  assert.throws(() => applyChanges(SAMPLE, { difficulty: 'wild' }), /one of/);
  assert.throws(() => applyChanges(SAMPLE, { season: ['monsoon'] }), /unknown season/);
  assert.throws(() => applyChanges(SAMPLE, { rating: 5 }), /can't edit/);
  assert.throws(() => applyChanges('no front matter', { title: 'x' }), /front matter/);
});

// ---- sync against a fake GitHub (Git Data API) ----
const store = {};
globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const E = createRequire(import.meta.url)('../assets/js/recipe-edits.js');
const C = { REPO: 'o/r', BASE: '', token: () => 't', escapeHtml: (s) => String(s) };

function fakeGitHub({ moveOnce = false, extraFiles = {} } = {}) {
  const files = { '_recipes/a.md': SAMPLE, '_recipes/b.md': SAMPLE.replace('Soup', 'Stew'), ...extraFiles };
  const gh = { head: 'c1', commits: [], moved: false, log: [] };
  globalThis.fetch = async (url, opts = {}) => {
    const path = url.replace('https://api.github.com/repos/o/r', '');
    const method = opts.method || 'GET';
    const body = opts.body ? JSON.parse(opts.body) : null;
    const ok = (data) => ({ ok: true, status: 200, json: async () => data });
    const fail = (status, message) => ({ ok: false, status, json: async () => ({ message }) });
    gh.log.push(method + ' ' + path.split('?')[0]);
    if (path === '/git/ref/heads/main') return ok({ object: { sha: gh.head } });
    if (path.startsWith('/contents/')) {
      const name = decodeURIComponent(path.slice('/contents/'.length).split('?')[0]);
      return files[name] ? ok({ content: Buffer.from(files[name]).toString('base64') }) : fail(404, 'Not Found');
    }
    if (path.startsWith('/git/commits/')) return ok({ tree: { sha: 't-' + gh.head } });
    if (path === '/git/trees') { gh.tree = body.tree; return ok({ sha: 'tree-new' }); }
    if (path === '/git/commits') { gh.commits.push(body); return ok({ sha: 'c-' + gh.commits.length }); }
    if (method === 'PATCH') {
      if (moveOnce && !gh.moved) { gh.moved = true; gh.head = 'c-other'; return fail(422, 'Update is not a fast forward'); }
      gh.head = body.sha; return ok({});
    }
    throw new Error('unexpected ' + method + ' ' + path);
  };
  return gh;
}

test('sync commits every queued recipe once and clears the queue', async () => {
  const gh = fakeGitHub();
  E.queueEdit('a', { title: 'A2' });
  E.queueEdit('a', { kid_friendly: true });
  E.queueEdit('b', { yield: '8 servings' });
  assert.equal(E.pendingCount(), 2);
  const r = await E.sync(C);
  assert.equal(r.committed, 2);
  assert.equal(gh.commits.length, 1);
  assert.deepEqual(gh.tree.map((f) => f.path), ['_recipes/a.md', '_recipes/b.md']);
  assert.match(gh.tree[0].content, /title: A2/);
  assert.match(gh.tree[0].content, /kid_friendly: true/);
  assert.equal(E.pendingCount(), 0);
});

test('sync retries on a non-fast-forward and keeps unusable edits queued', async () => {
  const gh = fakeGitHub({ moveOnce: true });
  E.queueEdit('a', { title: 'A3' });
  E.queueEdit('ghost', { title: 'Nope' });
  const r = await E.sync(C);
  assert.equal(r.committed, 1);
  assert.equal(gh.commits.length, 2);                 // first attempt rejected, second landed
  assert.equal(gh.commits[1].parents[0], 'c-other');  // rebuilt on the new head
  assert.deepEqual(r.failed.map((f) => f.slug), ['ghost']);
  assert.deepEqual(Object.keys(JSON.parse(store.mise_pending_edits)), ['ghost']);
  E.discard('ghost');
});

test('clearFromMealPlan removes matching plain or quoted day entries only', () => {
  const yml = "week_of: '2026-11-09'\nmonday: a\ntuesday: 'a'\nwednesday: b\n";
  const r = clearFromMealPlan(yml, 'a');
  assert.equal(r.changed, true);
  assert.equal(r.text, "week_of: '2026-11-09'\nmonday: ''\ntuesday: ''\nwednesday: b\n");
  assert.equal(clearFromMealPlan(yml, 'other').changed, false);
});

test('deleteRecipe removes recipe, image, meal plan entry, and pending edit in one commit', async () => {
  const gh = fakeGitHub({
    extraFiles: {
      'images/a.webp': 'fake-image-bytes',
      '_data/meal_plan.yml': "week_of: '2026-11-09'\nthursday: a\nfriday: b\n"
    }
  });
  E.queueEdit('a', { title: 'Unsaved' });
  const r = await E.deleteRecipe(C, 'a', { image: 'a.webp' });
  assert.deepEqual(r, { deleted: true, alreadyGone: false, deletedImage: true, clearedPlan: true });
  assert.equal(gh.commits.length, 1);
  assert.equal(gh.commits[0].message, 'Delete a');
  assert.deepEqual(
    gh.tree.map((f) => ({ path: f.path, sha: f.sha, hasContent: typeof f.content === 'string' })),
    [
      { path: '_recipes/a.md', sha: null, hasContent: false },
      { path: 'images/a.webp', sha: null, hasContent: false },
      { path: '_data/meal_plan.yml', sha: undefined, hasContent: true }
    ]
  );
  assert.match(gh.tree[2].content, /thursday: ''/);
  assert.match(gh.tree[2].content, /friday: b/);
  assert.equal(E.pendingCount(), 0);
});

test('deleteRecipe handles missing image and untouched meal plan', async () => {
  const gh = fakeGitHub({
    extraFiles: { '_data/meal_plan.yml': "week_of: '2026-11-09'\nthursday: b\n" }
  });
  const r = await E.deleteRecipe(C, 'a', { image: 'missing.jpg' });
  assert.deepEqual(r, { deleted: true, alreadyGone: false, deletedImage: false, clearedPlan: false });
  assert.deepEqual(gh.tree, [{ path: '_recipes/a.md', mode: '100644', type: 'blob', sha: null }]);
});

test('deleteRecipe reports alreadyGone when recipe is 404 and retries on non-fast-forward', async () => {
  const gh1 = fakeGitHub();
  E.queueEdit('ghost', { title: 'Nope' });
  const gone = await E.deleteRecipe(C, 'ghost');
  assert.deepEqual(gone, { deleted: false, alreadyGone: true, deletedImage: false, clearedPlan: false });
  assert.equal(gh1.commits.length, 0);
  assert.equal(E.pendingCount(), 0);

  const gh2 = fakeGitHub({ moveOnce: true });
  const retried = await E.deleteRecipe(C, 'b');
  assert.equal(retried.deleted, true);
  assert.equal(gh2.commits.length, 2);
  assert.equal(gh2.commits[1].parents[0], 'c-other');
});

test('commitFiles changes several files and a photo in one commit, and redoes it if main moved', async () => {
  const gh = fakeGitHub({ moveOnce: true, extraFiles: { 'x.yml': 'one', 'same.yml': 'same', 'old.jpg': 'img' } });
  let calls = 0;
  const r = await E.commitFiles(C, {
    paths: ['x.yml', 'same.yml', 'missing.yml'], message: 'Two things',
    remove: ['old.jpg', 'gone.jpg'],
    change: (t) => { calls++; assert.equal(t['missing.yml'], null); return { 'x.yml': t['x.yml'] + ' two', 'same.yml': t['same.yml'] }; }
  });
  assert.equal(calls, 2);
  assert.equal(r.committed, true);
  assert.equal(r.texts['x.yml'], 'one two');
  assert.deepEqual(gh.tree.map((f) => f.path), ['x.yml', 'old.jpg'], 'unchanged and missing files stay out of the commit');
});

test('clearFromMealPlan also clears next week', () => {
  const r = clearFromMealPlan("week_of: '2026-12-21'\nmonday: a\nnext:\n  week_of: '2026-12-28'\n  friday: a\n  sunday: b\n", 'a');
  assert.equal(r.text, "week_of: '2026-12-21'\nmonday: ''\nnext:\n  week_of: '2026-12-28'\n  friday: ''\n  sunday: b\n");
});

test('deleteRecipe takes its journal photos with it', async () => {
  const gh = fakeGitHub({ extraFiles: { 'images/cooks/a-1.jpg': 'img',
    '_recipes/a.md': '---\ntitle: A\ncooks:\n- date: 2026-12-24\n  photo: cooks/a-1.jpg\n- date: 2026-12-01\n  photo: cooks/a-0.jpg\n---\n' } });
  await E.deleteRecipe(C, 'a');
  assert.deepEqual(gh.tree.map((f) => f.path), ['_recipes/a.md', 'images/cooks/a-1.jpg']);
});

test('deleteRecipe rejects invalid slugs', async () => {
  await assert.rejects(() => E.deleteRecipe(C, '../secret'), /Invalid recipe slug/);
  await assert.rejects(() => E.deleteRecipe(C, 'sub/recipe'), /Invalid recipe slug/);
  await assert.rejects(() => E.deleteRecipe(C, ''), /Invalid recipe slug/);
});
