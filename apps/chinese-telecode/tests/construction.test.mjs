import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createConstructionIndex, findConstructions, resolveConstruction } from "../src/character-construction.js";
import { formatNote, formatTelegram, operations, parseNote, splitTelegram } from "../src/telegram-notes.js";

const dataDir = new URL("../public/data/", import.meta.url);
const readData = (file) => JSON.parse(readFileSync(new URL(file, dataDir), "utf8"));
const db = readData("telegraph_compat_db.supplemented.json");
const data = readData("character-structures.json");
const index = createConstructionIndex(data, db.forward);
const fields = ["kMainlandTelegraph", "kTaiwanTelegraph"];

test("decodes and reproduces the three printed notes exactly", () => {
  for (const [raw, char] of [
    ["ADR7 7680 11472", "嶌"],
    ["TW3 5139 91626 41353", "腚"],
    ["2ND/ADDS 7680 0006 0502 1472", "嶌"],
  ]) {
    const note = parseNote(raw);
    assert.equal(formatNote(note), raw);
    assert.deepEqual(resolveConstruction(note, db, fields, index).candidates, [char]);
  }
});

test("keeps all operation numbers and leading zeroes when converting formats", () => {
  for (const operation of Object.keys(operations)) {
    const raw = `TW112 5139 ${operation}0001`;
    const domestic = parseNote(raw);
    const international = formatNote(domestic, "international");
    assert.match(international, /^112TH\/TXT /);
    assert.equal(formatNote(parseNote(international), "domestic"), raw);
  }
  const variant = "3RD/TXT 5139 0671 8096 1626";
  assert.equal(formatNote(parseNote(variant)), variant);
});

test("uses the original example first and can switch its base code", () => {
  const [first, second] = findConstructions("嶌", db, fields, index);
  assert.equal(first.baseCode, "7680");
  assert.equal(second.baseCode, "1472");
  assert.deepEqual(resolveConstruction(second, db, fields, index).candidates, ["嶌"]);
});

test("finds constructions for characters beyond the examples", () => {
  for (const char of ["奣", "𬭯", "龘"]) {
    assert.equal(fields.every((field) => !db.forward[char]?.[field]), true);
    const [first] = findConstructions(char, db, fields, index);
    assert.ok(first);
    assert.ok(resolveConstruction(first, db, fields, index).candidates.includes(char));
  }
  const [ambiguous] = findConstructions("䶮", db, fields, index);
  assert.ok(ambiguous.count > 1);
  assert.equal(findConstructions("龘", db, ["kMainlandTelegraph"], index).length, 0);
});

test("encodes and decodes 燚 as two 炎 in either codebook", () => {
  for (const field of fields) {
    const candidates = findConstructions("燚", db, [field], index);
    assert.equal(candidates[0].key, "3508 33508");
    for (const raw of ["TW1 3508 33508", "TW1 3508 43508"]) {
      const note = parseNote(raw);
      assert.ok(candidates.some((candidate) => formatNote({ ...note, ...candidate }) === raw));
      assert.deepEqual(resolveConstruction(note, db, [field], index).candidates, ["燚"]);
    }
  }
});

test("expands an uncoded intermediate component and borrows an existing character when possible", () => {
  for (const [char, raw] of [
    ["埊", "TW1 1472 23055 20960"],
    ["𢏉", "TW1 2943 82606 31712"],
  ]) {
    const note = parseNote(raw);
    const candidates = findConstructions(char, db, fields, index);
    assert.ok(candidates.some((candidate) => formatNote({ ...note, ...candidate }) === raw));
    assert.deepEqual(resolveConstruction(note, db, fields, index).candidates, [char]);
  }
  assert.deepEqual(findConstructions("㵘", db, fields, index), []);
});

test("returns a readable construction when the resulting structure has no indexed character", () => {
  const result = resolveConstruction(parseNote("TW1 0001 40001"), db, fields, createConstructionIndex({}, db.forward));
  assert.deepEqual(result.candidates, []);
  assert.equal(result.description, "一，右加一");
  assert.equal(result.structure, "⿰一一");
});

test("keeps name, text and remarks separate even if the locators share a position", () => {
  const packageText = formatTelegram("0001 7680", "0002 5139", [
    "ADR2 7680 11472",
    "TW2 5139 91626 41353",
  ]);
  const decoded = splitTelegram(packageText, "9999");
  assert.equal(decoded.address.trim(), "0001 7680");
  assert.equal(decoded.text.trim(), "0002 5139");
  assert.deepEqual(decoded.notes.map(({ section, index }) => [section, index]), [["address", 2], ["text", 2]]);
  assert.deepEqual(decoded.errors, []);
});

test("does not pass malformed or fullwidth construction remarks to the ordinary decoder", () => {
  const decoded = splitTelegram("00010002\nＴＷ１　５１３９　９１６２６　４１３５３\nADR2 7680 1147");
  assert.equal(decoded.text, "00010002");
  assert.equal(decoded.notes[0].raw, "TW1 5139 91626 41353");
  assert.equal(decoded.errors.length, 1);
  assert.throws(() => parseNote("11ST/TXT 5139 0671 3253 1626"), /位置无效/);
  assert.throws(() => parseNote("ADR0 7680 11472"), /位置无效/);
  assert.throws(() => parseNote("2ND/ADDS 7680 9999 0502 1472"), /无法识别/);
});

test("round trips a known middle insertion and a separate middle removal", () => {
  // Controlled structure fixture to isolate the middle-position rules.
  const middle = createConstructionIndex({
    "明": ["⿰日月"], "𠁣": ["⿲日一月"], "三": ["⿳一一一"], "二": ["⿱一一"],
  }, db.forward);
  const insertion = findConstructions("𠁣", db, fields, middle).find((note) => note.steps[0].operation === "5");
  assert.ok(insertion);
  assert.equal(insertion.baseCode, "2494");
  assert.deepEqual(resolveConstruction(insertion, db, fields, middle).candidates, ["𠁣"]);
  const removal = findConstructions("二", db, fields, middle).find((note) => note.steps[0].operation === "0");
  assert.ok(removal);
  assert.deepEqual(resolveConstruction(removal, db, fields, middle).candidates, ["二"]);
});
