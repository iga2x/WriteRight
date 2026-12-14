'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Dict = require('../personal-dictionary.js');
const Engine = require('../grammar-engine.js');

test('Phase 24.1: Sequential workflow — Quick Add "bro", Add details, verify exactly one "bro" entry & preserved createdAt', () => {
  let entries = [];

  // 1. Quick Add "bro"
  const qAdd = Dict.addOrUpdateEntry(entries, { word: 'bro' }, { allowUpdate: false });
  assert.equal(qAdd.ok, true);
  entries = qAdd.entries;
  assert.equal(entries.length, 1);
  assert.equal(Dict.hasDetails(entries[0]), false, 'Newly quick-added word should show "Details not added"');
  const origCreatedAt = entries[0].createdAt;

  // 2. Quick Add duplicate "BRO" rejected cleanly
  const dup = Dict.addOrUpdateEntry(entries, { word: 'BRO' }, { allowUpdate: false });
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, 'duplicate');
  assert.equal(entries.length, 1);

  // 3. Click "Add details" on existing "bro" -> enter meaning of brother -> Save
  const upd = Dict.updateExistingEntry(entries, 'bro', {
    definition: 'Informal shortening of brother; also used as a friendly form of address.',
    partOfSpeech: 'Noun / form of address',
    category: 'informal',
    formality: 'informal',
    relatedWords: 'brother, sibling',
    usageContexts: 'Casual conversation, messaging',
    examples: 'Thanks, bro!\nMy bro helped me yesterday.',
    notes: 'Used among friends',
    sourceReference: 'Informal English usage',
  });
  assert.equal(upd.ok, true);
  entries = upd.entries;

  // Confirm STILL exactly ONE "bro" entry with original createdAt preserved!
  assert.equal(entries.length, 1);
  assert.equal(entries[0].word, 'bro');
  assert.equal(entries[0].createdAt, origCreatedAt);
  assert.equal(Dict.hasDetails(entries[0]), true);
  assert.match(entries[0].definition, /brother/i);

  // Grammar integration: "bro" accepted in casual text, optional formality note in formal text, "I has a bro." still catches "I has"
  assert.deepEqual(Engine.processMatches('Thanks, bro!', [], { dictionaryEntries: entries }), []);
  assert.ok(Engine.processMatches('I has a bro.', [], { dictionaryEntries: entries }).some((m) => m.ruleId === 'WR_SVA_PLURAL_HAS'));
  assert.ok(Engine.processMatches('Dear Sir, bro, I am applying for a job.', [], { dictionaryEntries: entries }).some((m) => m.ruleId === 'WR_DICT_INFORMAL_IN_FORMAL'));
});

test('Phase 24.1: Explicit rename validates duplicates, non-existent word update fails safely, and popup.html hides detail editor by default', () => {
  let entries = Dict.mergeLegacyAndRichEntries(['bro', 'OPNsense'], []);

  // Renaming "bro" to "opnsense" (case-insensitive collision) is rejected
  const collide = Dict.updateExistingEntry(entries, 'bro', { word: 'opnsense' });
  assert.equal(collide.ok, false);
  assert.equal(collide.reason, 'duplicate');
  assert.equal(entries.length, 2);

  // Renaming "bro" to "bruh" succeeds in-place without creating a duplicate
  const renamed = Dict.updateExistingEntry(entries, 'bro', { word: 'bruh', definition: 'Casual variant of bro' });
  assert.equal(renamed.ok, true);
  assert.equal(renamed.entries.length, 2);
  assert.ok(renamed.entries.some((e) => e.word === 'bruh'));
  assert.ok(!renamed.entries.some((e) => e.word === 'bro'));

  // Attempting to update a word that does not exist fails cleanly (Detailed Editor is for existing words only)
  const missing = Dict.updateExistingEntry(entries, 'nonexistent', { definition: 'Test' });
  assert.equal(missing.ok, false);
  assert.equal(missing.reason, 'not_found');

  // Verify popup.html layout: Quick Add -> Search -> Saved Words list -> hidden #dictDetailEditor
  const html = fs.readFileSync(path.join(__dirname, '..', 'popup.html'), 'utf8');
  assert.ok(html.includes('id="dictDetailEditor" class="dict-detail-box" hidden'), 'Detail editor must be hidden by default');
  assert.ok(html.includes('id="dictRenameToggle"'), 'Explicit Edit word toggle must exist');
  assert.ok(html.indexOf('id="dictForm"') < html.indexOf('id="dictSearch"'));
  assert.ok(html.indexOf('id="dictSearch"') < html.indexOf('id="dictList"'));
  assert.ok(html.indexOf('id="dictList"') < html.indexOf('id="dictDetailEditor"'));
});
