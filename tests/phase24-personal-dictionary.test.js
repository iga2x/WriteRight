'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Dict = require('../personal-dictionary.js');
const Engine = require('../grammar-engine.js');

const BRO_ENTRY = {
  word: 'bro',
  definition: 'Informal shortening of brother; also used as a friendly form of address.',
  partOfSpeech: 'Noun / form of address',
  category: 'informal',
  language: 'English',
  relatedWords: ['brother', 'sibling'],
  usageContexts: ['Casual conversation', 'messaging', 'social media'],
  formality: 'informal',
  examples: ['Thanks, bro!', 'My bro helped me yesterday.', 'Hey bro, how are you?'],
  synonyms: ['mate', 'buddy'],
  sourceReference: 'Informal English usage; related to brother.',
};

test('Phase 24: Quick Add, Detailed Add, Edit, Delete, Search, Duplicate Detection, and Legacy Migration', () => {
  // Backward compatibility: migrate existing plain string dictionary entries
  let entries = Dict.mergeLegacyAndRichEntries(['OPNsense', 'GitHub'], []);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].word, 'GitHub');

  // Quick Add + duplicate rejection (case-insensitive)
  const q1 = Dict.addOrUpdateEntry(entries, { word: 'BTW' }, { allowUpdate: false });
  assert.equal(q1.ok, true);
  entries = q1.entries;
  const dup = Dict.addOrUpdateEntry(entries, { word: 'btw' }, { allowUpdate: false });
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, 'duplicate');

  // Detailed Add & Edit
  const det = Dict.addOrUpdateEntry(entries, BRO_ENTRY, { allowUpdate: true });
  assert.equal(det.ok, true);
  assert.equal(det.action, 'added');
  entries = det.entries;

  const edited = Dict.addOrUpdateEntry(entries, { ...BRO_ENTRY, notes: 'Updated note' }, { allowUpdate: true });
  assert.equal(edited.ok, true);
  assert.equal(edited.action, 'updated');
  entries = edited.entries;

  // Search by definition, related word, and context
  assert.equal(Dict.searchEntries(entries, 'brother').length, 1);
  assert.equal(Dict.searchEntries(entries, 'social media').length, 1);
  assert.equal(Dict.searchEntries(entries, 'opnsense').length, 1);

  // Delete
  const del = Dict.deleteEntry(entries, 'GitHub');
  assert.equal(del.ok, true);
  assert.equal(del.entries.some((e) => e.word === 'GitHub'), false);
});

test('Phase 24: JSON Export and Import (Merge, Replace, Duplicate Detection, and Validation)', () => {
  const initial = Dict.mergeLegacyAndRichEntries([], [
    BRO_ENTRY,
    { word: 'OPNsense', definition: 'Firewall and routing platform', category: 'brand', formality: 'technical' },
  ]);
  const json = Dict.exportDictionaryJson(initial);
  const parsed = JSON.parse(json);
  assert.equal(parsed.schema, 'writeright-personal-dictionary');
  assert.equal(parsed.entries.length, 2);

  // Invalid JSON never wipes existing entries
  const bad = Dict.importDictionaryJson(initial, '{not valid json', 'merge');
  assert.equal(bad.ok, false);
  assert.equal(bad.entries.length, 2);

  // Merge mode keeps existing entries, counts duplicates, adds new entries
  const incomingJson = Dict.exportDictionaryJson([
    BRO_ENTRY, // duplicate
    { word: 'gonna', definition: 'Informal form of going to', category: 'informal', formality: 'informal' },
  ]);
  const merged = Dict.importDictionaryJson(initial, incomingJson, 'merge');
  assert.equal(merged.ok, true);
  assert.equal(merged.added, 1);
  assert.equal(merged.duplicates, 1);
  assert.equal(merged.entries.length, 3);

  // Replace mode replaces cleanly when valid
  const replaced = Dict.importDictionaryJson(initial, incomingJson, 'replace');
  assert.equal(replaced.ok, true);
  assert.equal(replaced.entries.length, 2);
});

test('Phase 24: All 6 contextual grammar & spelling sentences operate independently without suppressing grammar rules', () => {
  const dictEntries = [
    BRO_ENTRY,
    { word: 'BTW', definition: 'By the way', category: 'abbreviation', formality: 'informal' },
    { word: 'OPNsense', definition: 'Firewall and routing platform', category: 'brand', formality: 'technical' },
  ];
  const check = (text) => Engine.processMatches(text, [], { dictionaryEntries: dictEntries });

  // 1-3: Casual usage of "bro" -> zero spelling or formality warnings
  assert.deepEqual(check('Thanks, bro!'), []);
  assert.deepEqual(check('My bro helped me yesterday.'), []);
  assert.deepEqual(check('Hey bro, how are you?'), []);

  // 4: "I has a bro." -> "bro" NOT flagged as misspelled, "I has" IS flagged for grammar!
  const m4 = check('I has a bro.');
  assert.ok(m4.some((m) => m.ruleId === 'WR_SVA_PLURAL_HAS' && m.errorText === 'I has'));
  assert.ok(!m4.some((m) => m.isSpelling && m.errorText.toLowerCase() === 'bro'));

  // 5: "Dear Sir, bro, I am applying for a job." -> NOT misspelled, optional delivery formality warning, never auto-replaced by Accept All
  const m5 = check('Dear Sir, bro, I am applying for a job.');
  assert.ok(!m5.some((m) => m.isSpelling && m.errorText.toLowerCase() === 'bro'));
  const formalityWarn = m5.find((m) => m.ruleId === 'WR_DICT_INFORMAL_IN_FORMAL');
  assert.ok(formalityWarn, 'Expected optional informal-in-formal delivery suggestion');
  assert.equal(formalityWarn.category, 'delivery');
  assert.equal(formalityWarn.ambiguous, true, 'Must not be auto-replaced by Accept All');

  // Verify Accept All does NOT automatically replace informal "bro"
  const state5 = { text: 'Dear Sir, bro, I am applying for a job.', matches: m5, undoStack: [] };
  assert.equal(Engine.applyAllCorrectionsToState(state5).ok, false);
  assert.equal(state5.text, 'Dear Sir, bro, I am applying for a job.');

  // 6: "BTW, I will contact you tomorrow." -> accepted cleanly
  assert.deepEqual(check('BTW, I will contact you tomorrow.'), []);
});
