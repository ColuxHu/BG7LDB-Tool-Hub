const positions = ["上", "下", "左", "右", "中"];
const positionCodes = ["0006", "0007", "1563", "0671", "0022"];
const directionCodes = { "0502": "加", "3253": "减", "8096": "减", "0409": "减" };

export const operations = Object.fromEntries([
  ...positions.map((position, index) => [String(index + 1), position + "加"]),
  ...positions.map((position, index) => [String((index + 6) % 10), position + "减"]),
]);

const domestic = /^(ADR|TW)([1-9]\d*)$/i;
const international = /^([1-9]\d*)(ST|ND|RD|TH)\/(ADDS|TXT)$/i;
const locatorPrefix = /^(?:(?:ADR|TW)(?=\s|\d|$)|\d+(?:[A-Z]+)?\s*\/)/i;
const codePattern = /^\d{4}$/;

function suffix(index) {
  if (index % 100 >= 11 && index % 100 <= 13) return "TH";
  return { 1: "ST", 2: "ND", 3: "RD" }[index % 10] || "TH";
}

export function formatNote(note, format = note.format) {
  const { section, index, baseCode, steps } = note;
  if (format === "international") {
    const label = section === "address" ? "ADDS" : "TXT";
    const groups = steps.flatMap(({ operation, code, directionCode }) => {
      const [position, direction] = operations[operation];
      return [positionCodes[positions.indexOf(position)], directionCode ?? (direction === "加" ? "0502" : "3253"), code];
    });
    return [`${index}${suffix(index)}/${label}`, baseCode, ...groups].join(" ");
  }
  const label = section === "address" ? "ADR" : "TW";
  return [label + index, baseCode, ...steps.map(({ operation, code }) => operation + code)].join(" ");
}

export function parseNote(value) {
  const [locator, baseCode, ...groups] = value.normalize("NFKC").trim().toUpperCase().split(/\s+/);
  const local = locator.match(domestic);
  const abroad = locator.match(international);
  const index = Number(local?.[2] ?? abroad?.[1]);
  if (!Number.isSafeInteger(index) || (abroad && abroad[2] !== suffix(index))) {
    throw new Error("作字位置无效");
  }
  if (!codePattern.test(baseCode || "") || !groups.length) {
    throw new Error("作字备注需要四位底字电码和至少一步操作");
  }

  const steps = [];
  if (local) {
    for (const group of groups) {
      if (!/^\d{5}$/.test(group)) throw new Error(`作字操作应为五位数字（${group}）`);
      steps.push({ operation: group[0], code: group.slice(1) });
    }
  } else {
    if (groups.length % 3 !== 0) throw new Error("国际／港澳格式的每步操作需要三组四位电码");
    for (let i = 0; i < groups.length; i += 3) {
      const [positionCode, directionCode, code] = groups.slice(i, i + 3);
      const label = positions[positionCodes.indexOf(positionCode)] + directionCodes[directionCode];
      const operation = Object.keys(operations).find((key) => operations[key] === label);
      if (operation === undefined || !codePattern.test(code)) {
        throw new Error(`无法识别第 ${i / 3 + 1} 步国际／港澳作字操作`);
      }
      steps.push({ operation, code, directionCode });
    }
  }
  return {
    format: local ? "domestic" : "international",
    section: local?.[1] === "ADR" || abroad?.[3] === "ADDS" ? "address" : "text",
    index,
    baseCode,
    steps,
  };
}

export function splitTelegram(source, address = "", remarks = "") {
  const sections = { text: [], address: [], notes: [] };
  let section = "text";
  let embeddedAddress = false;
  for (const line of source.split(/\r?\n/)) {
    const normalized = line.normalize("NFKC").trim();
    const header = normalized.match(/^(名址|收报人名址|电文|备注|作字备注)\s*:/);
    if (header) {
      const label = header[1];
      section = label.includes("名址") ? "address" : label === "电文" ? "text" : "notes";
      if (section === "address") embeddedAddress = true;
      sections[section].push(normalized.slice(header[0].length));
    } else if (locatorPrefix.test(normalized)) {
      sections.notes.push(normalized);
    } else {
      sections[section].push(line);
    }
  }
  sections.notes.push(remarks);
  const notes = [];
  const errors = [];
  for (const line of sections.notes.join("\n").split("\n").map((line) => line.trim()).filter(Boolean)) {
    try {
      notes.push({ ...parseNote(line), raw: line });
    } catch (error) {
      errors.push(`${error.message}（${line}）`);
    }
  }
  return { text: sections.text.join("\n"), address: embeddedAddress ? sections.address.join("\n") : address, notes, errors };
}

export function formatTelegram(address, text, notes) {
  return [
    address && `名址：${address}`,
    `电文：${text}`,
    notes.length && `备注：\n${notes.join("\n")}`,
  ].filter(Boolean).join("\n");
}
