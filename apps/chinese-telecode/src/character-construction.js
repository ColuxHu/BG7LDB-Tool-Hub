import { operations } from "./telegram-notes.js";

const han = /^\p{Unified_Ideograph}$/u;
const layouts = {
  "⿱": ["1", "2"],
  "⿰": ["3", "4"],
};
const separatedMiddle = { "⿲": "⿰", "⿳": "⿱" };
const insertedMiddle = { "⿰": "⿲", "⿱": "⿳" };
const perpendicular = { "⿰": "⿱", "⿱": "⿰" };
const shapeForAddition = { "1": "⿱", "2": "⿱", "3": "⿰", "4": "⿰" };

const additionalShapes = {
  // The printed example describes 嶌 with simplified 鸟 as its base.
  "嶌": ["⿱山鸟", "⿱山鳥"],
  "腚": ["⿰⺼定"],
};
const examples = {
  "嶌": { base: "鸟", additions: [{ operation: "1", char: "山" }] },
  "腚": { base: "肝", additions: [{ operation: "9", char: "干" }, { operation: "4", char: "定" }] },
};
const exampleCodes = {
  "7680 11472": "嶌",
  "1472 27680": "嶌",
  "5139 91626 41353": "腚",
};

const operatorArity = {
  "⿰": 2, "⿱": 2, "⿲": 3, "⿳": 3, "⿴": 2, "⿵": 2, "⿶": 2,
  "⿷": 2, "⿸": 2, "⿹": 2, "⿺": 2, "⿻": 2, "⿼": 2, "⿽": 2,
  "⿾": 1, "⿿": 1, "㇯": 2,
};

export function splitStructure(shape) {
  const tokens = Array.from(shape);
  let cursor = 1;
  function readPart() {
    const start = cursor;
    let remaining = 1;
    while (remaining > 0 && cursor < tokens.length) {
      remaining += (operatorArity[tokens[cursor++]] ?? 0) - 1;
    }
    return remaining === 0 ? tokens.slice(start, cursor).join("") : "";
  }
  const arity = operatorArity[tokens[0]];
  if (!arity) return null;
  const parts = Array.from({ length: arity }, readPart);
  return cursor === tokens.length && parts.every(Boolean) ? { layout: tokens[0], parts } : null;
}

function addToIndex(index, key, value) {
  if (!index.has(key)) index.set(key, []);
  index.get(key).push(value);
}

function regroupRepeatedParts(form, shapes) {
  const structure = splitStructure(form);
  if (!structure || !perpendicular[structure.layout]) return [];
  const [first, second] = structure.parts;
  if (first !== second || /[?？]/u.test(first)) return [];

  // Identical rows (or columns) align without changing any cell positions.
  // For example, ⿱炏炏 becomes ⿰⿱火火⿱火火 via the recorded IDS of 炏.
  const otherLayout = perpendicular[structure.layout];
  const alternatives = [];
  for (const part of shapes.get(first) ?? [first]) {
    const repeated = splitStructure(part);
    if (repeated?.layout === otherLayout && !/[?？]/u.test(part)) {
      const pairs = repeated.parts.map((cell) => structure.layout + cell + cell);
      alternatives.push(otherLayout + pairs.join(""));
    }
  }
  return alternatives;
}

export function createConstructionIndex(data, forward) {
  const shapes = new Map();
  const byShape = new Map();
  const bySide = new Map();
  const byOutside = new Map();
  const recorded = new Map(Object.entries(data));
  for (const [char, forms] of Object.entries(additionalShapes)) {
    recorded.set(char, [...(recorded.get(char) ?? []), ...forms]);
  }
  for (const [char, forms] of recorded) {
    const alternateForms = forms.flatMap((form) => regroupRepeatedParts(form, recorded));
    const allForms = [...new Set([...forms, ...alternateForms])];
    shapes.set(char, allForms);
    for (const form of allForms) {
      addToIndex(byShape, form, char);
      if (!forward[char]) continue;
      const structure = splitStructure(form);
      if (!structure) continue;
      if (separatedMiddle[structure.layout]) {
        const [first, middle, last] = structure.parts;
        addToIndex(byOutside, separatedMiddle[structure.layout] + first + last, { char, middle });
      }
      if (!layouts[structure.layout]) continue;
      const [first, second] = structure.parts;
      addToIndex(bySide, first, { char, layout: structure.layout, side: 0, other: second });
      addToIndex(bySide, second, { char, layout: structure.layout, side: 1, other: first });
    }
  }
  return { shapes, byShape, bySide, byOutside };
}

export function getConstructionCodes(db, fields, code) {
  const matches = db.reverse[code] ?? [];
  return [...new Set(fields.flatMap((field) => matches
    .filter((match) => match.type === field && han.test(match.char))
    .map((match) => match.char)))];
}

function equivalentPart(part, char, index) {
  return part === char || (index.shapes.get(char) ?? []).includes(part);
}

function applyOperation(form, operation, component, index) {
  const addition = Number(operation) >= 1 && Number(operation) <= 5;
  const side = addition ? operation : String((Number(operation) + 4) % 10 + 1);
  if (side === "5") {
    const result = [];
    for (const shape of [form, ...(index.shapes.get(form) ?? [])]) {
      const structure = splitStructure(shape);
      if (!structure) continue;
      const { layout, parts } = structure;
      if (addition && layouts[layout]) {
        result.push(insertedMiddle[layout] + parts[0] + component + parts[1]);
      } else if (!addition && separatedMiddle[layout] && equivalentPart(parts[1], component, index)) {
        result.push(separatedMiddle[layout] + parts[0] + parts[2]);
      }
    }
    return result;
  }
  const layout = shapeForAddition[side];
  const slot = layouts[layout].indexOf(side);
  if (addition) {
    const forms = [form, ...(index.byShape.get(form) ?? []), ...(index.shapes.get(form) ?? [])];
    const components = [component, ...(index.shapes.get(component) ?? [])];
    return forms.flatMap((base) => components.map((part) =>
      layout + (slot === 0 ? part + base : base + part)));
  }

  const result = [];
  for (const shape of [form, ...(index.shapes.get(form) ?? [])]) {
    const structure = splitStructure(shape);
    if (structure?.layout === layout && equivalentPart(structure.parts[slot], component, index)) {
      result.push(structure.parts[1 - slot]);
    }
  }
  return result;
}

function noteKey({ baseCode, steps }) {
  return [baseCode, ...steps.map(({ operation, code }) => operation + code)].join(" ");
}

export function resolveConstruction(note, db, fields, index) {
  const bases = getConstructionCodes(db, fields, note.baseCode);
  const parts = note.steps.map(({ code }) => getConstructionCodes(db, fields, code));
  const description = [
    bases[0] || note.baseCode,
    ...note.steps.map(({ operation, code }, i) => operations[operation] + (parts[i][0] || code)),
  ].join("，");
  let forms = new Set(bases);
  if (index) {
    for (const [i, { operation }] of note.steps.entries()) {
      const next = new Set();
      for (const form of forms) {
        for (const component of parts[i]) {
          for (const result of applyOperation(form, operation, component, index)) {
            next.add(result);
            if (next.size > 256) return { candidates: [], description, structure: "", limited: true };
          }
        }
      }
      forms = next;
    }
  } else {
    forms.clear();
  }
  const example = exampleCodes[noteKey(note)];
  const candidates = new Set(example && bases.length && parts.every((list) => list.length) ? [example] : []);
  for (const form of forms) {
    if (han.test(form)) candidates.add(form);
    for (const char of index.byShape.get(form) ?? []) candidates.add(char);
  }
  return { candidates: [...candidates], description, structure: forms.values().next().value ?? "" };
}

export function findConstructions(char, db, fields, index) {
  const proposals = [];
  const example = examples[char];
  if (example) proposals.push(example);
  const getCode = (glyph) => han.test(glyph)
    ? fields.map((field) => db.forward[glyph]?.[field]).find(Boolean)
    : undefined;

  // A nested structure can be built from the inside out without assigning a
  // telecode to an intermediate glyph. Bound the number of steps in suggestions.
  function addProposals(form, tail = []) {
    const structure = splitStructure(form);
    if (!structure || !layouts[structure.layout]) return;
    for (const [side, retained] of structure.parts.entries()) {
      const added = structure.parts[1 - side];
      const operation = layouts[structure.layout][1 - side];
      const additions = [{ operation, char: added }, ...tail];
      proposals.push({ base: retained, additions });
      if (additions.length < 3 && !getCode(retained)) {
        for (const retainedForm of index.shapes.get(retained) ?? [retained]) {
          addProposals(retainedForm, additions);
        }
      }
    }
  }

  if (index) {
    const forms = index.shapes.get(char) ?? [];
    for (const retained of [char, ...forms]) {
      for (const { char: base, layout, side, other } of index.bySide.get(retained) ?? []) {
        if (base === char) continue;
        const operation = String(Number(layouts[layout][1 - side]) + 5);
        proposals.push({ base, additions: [{ operation, char: other }] });
      }
    }
    for (const form of forms) {
      const { layout, parts } = splitStructure(form);
      if (separatedMiddle[layout]) {
        const outside = separatedMiddle[layout] + parts[0] + parts[2];
        proposals.push({ base: outside, additions: [{ operation: "5", char: parts[1] }] });
        for (const { char: base, middle } of index.byOutside.get(outside) ?? []) {
          if (base !== char && middle !== parts[1]) proposals.push({
            base,
            additions: [{ operation: "0", char: middle }, { operation: "5", char: parts[1] }],
          });
        }
      }
      for (const { char: base, middle } of index.byOutside.get(form) ?? []) {
        proposals.push({ base, additions: [{ operation: "0", char: middle }] });
      }
      if (!layouts[layout]) continue;
      addProposals(form);
      for (const [side, retained] of parts.entries()) {
        const added = parts[1 - side];
        const operation = layouts[layout][1 - side];
        const aliases = index.shapes.get(retained) ?? index.byShape.get(retained) ?? [];
        for (const shared of [retained, ...aliases]) {
          for (const { char: base, layout: baseLayout, side: baseSide, other } of index.bySide.get(shared) ?? []) {
            if (base === char || baseLayout !== layout || baseSide !== side || other === added) continue;
            proposals.push({
              base,
              additions: [{ operation: String(Number(operation) + 5), char: other }, { operation, char: added }],
            });
          }
        }
      }
    }
  }
  const checked = new Map();
  function spellPart(part) {
    if (getCode(part)) return [part];
    return (index?.byShape.get(part) ?? []).filter((glyph) => getCode(glyph));
  }
  for (const proposal of proposals) {
    const { base, additions } = proposal;
    const baseGlyphs = spellPart(base);
    const partGlyphs = additions.map(({ char: part }) => spellPart(part));
    if (partGlyphs.some((glyphs) => !glyphs.length)) continue;
    const spells = partGlyphs.reduce((previous, glyphs) =>
      previous.flatMap((parts) => glyphs.map((glyph) => [...parts, glyph])), [[]]);
    for (const baseGlyph of baseGlyphs) {
      for (const parts of spells) {
        const candidate = {
          baseCode: getCode(baseGlyph),
          steps: additions.map(({ operation }, i) => ({ operation, code: getCode(parts[i]) })),
        };
        const key = noteKey(candidate);
        if (checked.has(key)) continue;
        const resolved = resolveConstruction(candidate, db, fields, index);
        if (!resolved.candidates.includes(char)) continue;
        const description = [baseGlyph, ...additions.map(({ operation }, i) => operations[operation] + parts[i])].join("，");
        checked.set(key, { ...candidate, key, description,
          count: resolved.candidates.length, first: resolved.candidates[0] === char,
          example: proposal === example });
      }
    }
  }
  return [...checked.values()].sort((a, b) => Number(b.example) - Number(a.example)
    || Number(a.count > 1) - Number(b.count > 1)
    || Number(b.first) - Number(a.first)
    || a.steps.length - b.steps.length
    || a.key.localeCompare(b.key)).slice(0, 12);
}
