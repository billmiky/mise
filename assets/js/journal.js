/* Cooking journal: every time a recipe was made, kept in its front matter, newest first.

     cooks:
     - date: 2026-12-24
       rating: 4
       note: Halve the sugar next time
       photo: cooks/apple-squares-20261224-k3x9qa.jpg     (inside images/)

   addCook / removeCook edit the text of a recipe file and leave everything else as it was.
   Tests: node --test tools/test_journal.mjs */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./recipe-edits.js'));
  else root.MiseJournal = factory(root.Chowdown.edits);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';

  var DATE = /^\d{4}-\d{2}-\d{2}$/;

  function find(blocks, key) { return blocks.filter(function (b) { return b.key === key; })[0]; }

  function setKey(blocks, key, line) {
    var b = find(blocks, key);
    if (b) b.lines = [line];
    else blocks.push({ key: key, lines: [line] });
  }

  function dateIn(line) {
    var m = /^(?:- |\s*)?(?:date|last_made):\s*['"]?(\d{4}-\d{2}-\d{2})/.exec(line || '');
    return m ? m[1] : '';
  }

  // The cooks block as one list of lines per entry
  function entriesOf(block) {
    var out = [];
    (block ? block.lines.slice(1) : []).forEach(function (line) {
      if (/^\s*- /.test(line)) out.push([line]);
      else if (out.length && line.trim()) out[out.length - 1].push(line);
    });
    return out;
  }

  function entryDate(lines) {
    for (var i = 0; i < lines.length; i++) {
      var d = dateIn(lines[i].replace(/^\s*(- )?\s*/, ''));
      if (d) return d;
    }
    return '';
  }

  function entryPhoto(lines) {
    var m = /photo:\s*['"]?([^'"\s]+)/.exec(lines.join('\n'));
    return m ? m[1] : '';
  }

  // The entries in a recipe file as [{date, rating, note, photo}], in file order
  function readCooks(text) {
    return entriesOf(find(E.splitFrontMatter(text).blocks, 'cooks')).map(function (lines) {
      var cook = {};
      lines.forEach(function (line) {
        var m = /^\s*(?:- )?\s*(date|rating|note|photo):\s*(.*?)\s*$/.exec(line);
        if (!m) return;
        var v = m[2];
        if (/^'.*'$/.test(v)) v = v.slice(1, -1).replace(/''/g, "'");
        else if (/^".*"$/.test(v)) v = v.slice(1, -1).replace(/\\"/g, '"');
        cook[m[1]] = m[1] === 'rating' ? +v || 0 : v;
      });
      return cook;
    });
  }

  function newest(entries) {
    return entries.map(entryDate).sort().pop() || '';
  }

  function write(text, parts, entries) {
    entries.sort(function (a, b) { return entryDate(b) < entryDate(a) ? -1 : entryDate(b) > entryDate(a) ? 1 : 0; });
    var block = find(parts.blocks, 'cooks');
    if (entries.length) {
      if (!block) parts.blocks.push(block = { key: 'cooks' });
      block.lines = ['cooks:'].concat([].concat.apply([], entries));
    } else if (block) {
      parts.blocks.splice(parts.blocks.indexOf(block), 1);
    }
    setKey(parts.blocks, 'last_made', 'last_made: ' + (newest(entries) || 'null'));
    return E.joinFrontMatter(text, parts);
  }

  // entry: { date, rating (1-5 or 0), note, photo }. The recipe's own rating follows the new one.
  function addCook(text, entry) {
    if (!DATE.test(entry.date || '')) throw new Error('Pick the date you made it');
    var rating = +entry.rating || 0;
    if (rating && [1, 2, 3, 4, 5].indexOf(rating) === -1) throw new Error('Rating must be 1 to 5');
    var parts = E.splitFrontMatter(text);
    var entries = entriesOf(find(parts.blocks, 'cooks'));

    // A recipe marked as made before the journal existed keeps that date as its first entry
    var before = dateIn((find(parts.blocks, 'last_made') || { lines: [] }).lines[0]);
    if (!entries.length && before && before !== entry.date) entries.push(['- date: ' + before]);

    var lines = ['- date: ' + entry.date];
    if (rating) lines.push('  rating: ' + rating);
    if ((entry.note || '').trim()) lines.push('  note: ' + E.scalar(entry.note.trim()));
    if (entry.photo) lines.push('  photo: ' + E.scalar(entry.photo));
    entries.unshift(lines);
    if (rating) setKey(parts.blocks, 'rating', 'rating: ' + rating);
    return write(text, parts, entries);
  }

  // Remove the entry at `index` (as shown on the page), checking it is still the one with that date
  function removeCook(text, index, date) {
    var parts = E.splitFrontMatter(text);
    var entries = entriesOf(find(parts.blocks, 'cooks'));
    if (!entries[index] || entryDate(entries[index]) !== date) {
      throw new Error('The journal changed since this page was built — reload in a minute and try again');
    }
    var gone = entries.splice(index, 1)[0];
    return { text: write(text, parts, entries), photo: entryPhoto(gone) };
  }

  return { readCooks: readCooks, addCook: addCook, removeCook: removeCook };
});
