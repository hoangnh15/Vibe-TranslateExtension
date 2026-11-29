/**
 * Spreadsheet (Excel .xlsx & CSV) Template Generator and Parser
 * Zero external dependencies — runs natively in Chrome/Edge MV3 and Node.
 */

import { normalizeTags } from "./storage.js";

export const TEMPLATE_HEADERS = [
  "word",
  "meaning",
  "phonetic",
  "pos",
  "deck",
  "tags",
  "example_en",
  "example_vi",
  "notes"
];

export const TEMPLATE_SAMPLE_ROWS = [
  [
    "pragmatic",
    "thực tế, thực dụng",
    "/præɡˈmæt.ɪk/",
    "adjective",
    "IELTS & Học thuật",
    "ielts, mindset",
    "We need a pragmatic approach to solve this problem.",
    "Chúng ta cần một cách tiếp cận thực tế để giải quyết vấn đề này.",
    "Hay dùng trong Speaking/Writing"
  ],
  [
    "streamline",
    "tinh giản, tối ưu hóa quy trình",
    "/ˈstriːm.laɪn/",
    "verb",
    "Công việc & IT",
    "work, business",
    "Automation helped streamline our onboarding workflow.",
    "Tự động hóa đã giúp tối ưu hóa quy trình tiếp nhận nhân sự.",
    ""
  ],
  [
    "hang out",
    "đi chơi, tụ tập bạn bè",
    "/hæŋ aʊt/",
    "phrase",
    "Giao tiếp hằng ngày",
    "daily, phrasal-verb",
    "Do you want to hang out this weekend?",
    "Cuối tuần này bạn có muốn đi chơi không?",
    "Cụm từ thân mật"
  ]
];

const HEADER_ALIASES = {
  word: ["word", "từ", "tu", "từ vựng", "tu vung", "english", "tiếng anh", "tieng anh", "vocabulary", "vocab"],
  meaning: ["meaning", "nghĩa", "nghia", "nghĩa tiếng việt", "nghia tieng viet", "vietnamese", "tiếng việt", "tieng viet", "dịch", "dich"],
  phonetic: ["phonetic", "ipa", "phiên âm", "phien am", "pronunciation"],
  pos: ["pos", "part of speech", "từ loại", "tu loai", "type", "loại từ"],
  deck: ["deck", "bộ từ", "bo tu", "bộ từ vựng", "bo tu vung", "collection", "chủ đề", "chu de"],
  tags: ["tags", "tag", "nhãn", "nhan", "phân loại", "phan loai", "labels"],
  example_en: ["example_en", "example", "ví dụ", "vi du", "ví dụ tiếng anh", "vi du tieng anh", "sentence"],
  example_vi: ["example_vi", "dịch ví dụ", "dich vi du", "nghĩa ví dụ", "nghia vi du", "example translation"],
  notes: ["notes", "note", "ghi chú", "ghi chu", "memo"]
};

function escapeCsvCell(val) {
  const s = String(val ?? "");
  if (/[",\r\n;]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Generate CSV template with UTF-8 BOM so Microsoft Excel displays Vietnamese cleanly.
 */
export function buildCsvTemplate() {
  const lines = [TEMPLATE_HEADERS, ...TEMPLATE_SAMPLE_ROWS].map((row) =>
    row.map(escapeCsvCell).join(",")
  );
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

/**
 * Detect CSV delimiter (comma vs semicolon) from the header line and parse rows.
 */
export function parseCsvRows(rawText) {
  const text = String(rawText || "").replace(/^\uFEFF/, "");
  if (!text.trim()) return [];

  // Detect delimiter outside quotes on the first non-empty line
  const firstLineEnd = text.search(/\r?\n/);
  const firstLine = firstLineEnd >= 0 ? text.slice(0, firstLineEnd) : text;
  let commaCount = 0;
  let semiCount = 0;
  let inQ = false;
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') inQ = !inQ;
    else if (!inQ && ch === ",") commaCount++;
    else if (!inQ && ch === ";") semiCount++;
  }
  const delimiter = semiCount > commaCount ? ";" : ",";

  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(cell);
        cell = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
        i++;
      } else if (ch === "\n" || ch === "\r") {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
      } else {
        cell += ch;
      }
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => String(c).trim() !== ""));
}

// ================= MINIMAL PURE-JS XLSX WRITER & READER =================

function crc32Bytes(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&");
}

function colIndexToLetter(index) {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function colLetterToIndex(letters) {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

function createStoredZip(entries) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes = typeof entry.data === "string" ? encoder.encode(entry.data) : entry.data;
    const crc = crc32Bytes(dataBytes);

    const lh = new Uint8Array(30 + nameBytes.length);
    const lhv = new DataView(lh.buffer);
    lhv.setUint32(0, 0x04034b50, true);
    lhv.setUint16(4, 20, true);
    lhv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lhv.setUint16(8, 0, true); // compression 0 (stored)
    lhv.setUint16(10, 0, true);
    lhv.setUint16(12, 0x5421, true);
    lhv.setUint32(14, crc, true);
    lhv.setUint32(18, dataBytes.length, true);
    lhv.setUint32(22, dataBytes.length, true);
    lhv.setUint16(26, nameBytes.length, true);
    lhv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);

    localParts.push(lh, dataBytes);

    const ch = new Uint8Array(46 + nameBytes.length);
    const chv = new DataView(ch.buffer);
    chv.setUint32(0, 0x02014b50, true);
    chv.setUint16(4, 20, true);
    chv.setUint16(6, 20, true);
    chv.setUint16(8, 0x0800, true);
    chv.setUint16(10, 0, true);
    chv.setUint16(12, 0, true);
    chv.setUint16(14, 0x5421, true);
    chv.setUint32(16, crc, true);
    chv.setUint32(20, dataBytes.length, true);
    chv.setUint32(24, dataBytes.length, true);
    chv.setUint16(28, nameBytes.length, true);
    chv.setUint16(30, 0, true);
    chv.setUint16(32, 0, true);
    chv.setUint16(34, 0, true);
    chv.setUint16(36, 0, true);
    chv.setUint32(38, 0, true);
    chv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);

    centralParts.push(ch);
    offset += lh.length + dataBytes.length;
  }

  let centralSize = 0;
  for (const c of centralParts) centralSize += c.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of [...localParts, ...centralParts, eocd]) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

/**
 * Generate a valid Excel (.xlsx) workbook with headers & sample Vietnamese/English rows.
 * @returns {Uint8Array}
 */
export function buildXlsxTemplateBytes(rows = [TEMPLATE_HEADERS, ...TEMPLATE_SAMPLE_ROWS]) {
  const sheetRowsXml = rows
    .map((row, rIdx) => {
      const rNum = rIdx + 1;
      const cellsXml = row
        .map((val, cIdx) => {
          const ref = `${colIndexToLetter(cIdx)}${rNum}`;
          const styleAttr = rIdx === 0 ? ` s="1"` : "";
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${escapeXml(val)}</t></is></c>`;
        })
        .join("");
      return `<row r="${rNum}">${cellsXml}</row>`;
    })
    .join("");

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>
    <col min="1" max="1" width="18" customWidth="1"/>
    <col min="2" max="2" width="28" customWidth="1"/>
    <col min="3" max="3" width="16" customWidth="1"/>
    <col min="4" max="4" width="13" customWidth="1"/>
    <col min="5" max="5" width="22" customWidth="1"/>
    <col min="6" max="6" width="20" customWidth="1"/>
    <col min="7" max="7" width="38" customWidth="1"/>
    <col min="8" max="8" width="38" customWidth="1"/>
    <col min="9" max="9" width="24" customWidth="1"/>
  </cols>
  <sheetData>${sheetRowsXml}</sheetData>
</worksheet>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF4F46E5"/></patternFill></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Vocabulary" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  return createStoredZip([
    { name: "[Content_Types].xml", data: contentTypesXml },
    { name: "_rels/.rels", data: rootRelsXml },
    { name: "xl/workbook.xml", data: workbookXml },
    { name: "xl/_rels/workbook.xml.rels", data: workbookRelsXml },
    { name: "xl/styles.xml", data: stylesXml },
    { name: "xl/worksheets/sheet1.xml", data: sheetXml }
  ]);
}

async function inflateRawBytes(compressedBytes) {
  if (typeof DecompressionStream !== "undefined") {
    const ds = new DecompressionStream("deflate-raw");
    const stream = new Blob([compressedBytes]).stream().pipeThrough(ds);
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  }
  throw new Error("Trình duyệt không hỗ trợ giải nén DEFLATE.");
}

async function readZipFiles(arrayBuffer, targetNamesSet) {
  const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Locate End of Central Directory (0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error("Tệp .xlsx không hợp lệ (không tìm thấy cấu trúc ZIP).");
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder("utf-8");
  const files = new Map();

  let ptr = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const method = view.getUint16(ptr + 10, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);

    const fileName = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    if (targetNamesSet && !targetNamesSet.has(fileName)) continue;

    const lNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compressedSize);

    let contentBytes;
    if (method === 0) {
      contentBytes = rawSlice;
    } else if (method === 8) {
      contentBytes = await inflateRawBytes(rawSlice);
    } else {
      throw new Error(`Phương thức nén ZIP (${method}) trong file .xlsx chưa được hỗ trợ.`);
    }
    files.set(fileName, decoder.decode(contentBytes));
  }

  return files;
}

function parseSharedStringsXml(xmlText) {
  if (!xmlText) return [];
  const strings = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = siRegex.exec(xmlText)) !== null) {
    const inner = m[1];
    const tParts = [];
    const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tm;
    while ((tm = tRegex.exec(inner)) !== null) {
      tParts.push(decodeXmlEntities(tm[1]));
    }
    strings.push(tParts.join(""));
  }
  return strings;
}

function parseWorksheetXml(xmlText, sharedStrings) {
  const rows = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rm;
  while ((rm = rowRegex.exec(xmlText)) !== null) {
    const rowInner = rm[1];
    const rowArr = [];
    const cellRegex = /<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm;
    let fallbackCol = 0;

    while ((cm = cellRegex.exec(rowInner)) !== null) {
      const attrs = cm[1] || "";
      const body = cm[2] || "";
      const refMatch = attrs.match(/\br="([A-Z]+)\d+"/);
      const colIdx = refMatch ? colLetterToIndex(refMatch[1]) : fallbackCol;
      fallbackCol = colIdx + 1;

      const typeMatch = attrs.match(/\bt="([^"]+)"/);
      const cellType = typeMatch ? typeMatch[1] : "";

      let val = "";
      if (cellType === "s") {
        const vMatch = body.match(/<v>([^<]*)<\/v>/);
        const sIdx = vMatch ? Number(vMatch[1]) : -1;
        val = sIdx >= 0 && sIdx < sharedStrings.length ? sharedStrings[sIdx] : "";
      } else if (cellType === "inlineStr") {
        const tParts = [];
        const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let tm;
        while ((tm = tRegex.exec(body)) !== null) {
          tParts.push(decodeXmlEntities(tm[1]));
        }
        val = tParts.join("");
      } else {
        const vMatch = body.match(/<v>([\s\S]*?)<\/v>/);
        val = vMatch ? decodeXmlEntities(vMatch[1]) : "";
      }

      rowArr[colIdx] = val;
    }

    if (rowArr.some((c) => String(c || "").trim() !== "")) {
      for (let i = 0; i < rowArr.length; i++) {
        if (rowArr[i] === undefined) rowArr[i] = "";
      }
      rows.push(rowArr);
    }
  }
  return rows;
}

/**
 * Parse an uploaded .xlsx ArrayBuffer into a 2D array of cell strings (Sheet 1).
 */
export async function parseXlsxRows(arrayBuffer) {
  const files = await readZipFiles(
    arrayBuffer,
    new Set(["xl/sharedStrings.xml", "xl/worksheets/sheet1.xml"])
  );

  const sheetXml = files.get("xl/worksheets/sheet1.xml");
  if (!sheetXml) {
    throw new Error("Không tìm thấy dữ liệu Sheet1 trong tệp .xlsx.");
  }

  const sharedStrings = parseSharedStringsXml(files.get("xl/sharedStrings.xml"));
  return parseWorksheetXml(sheetXml, sharedStrings);
}

/**
 * Map 2D spreadsheet rows (header + data rows) into normalized card items.
 */
export function mapRowsToVocabulary(rows) {
  if (!Array.isArray(rows) || rows.length < 2) {
    throw new Error("Tệp không có dữ liệu (cần ít nhất 1 dòng tiêu đề và 1 dòng từ vựng).");
  }

  const rawHeaders = rows[0].map((h) => String(h || "").trim().toLowerCase());
  const colMap = {};

  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    const idx = rawHeaders.findIndex((h) => aliases.includes(h));
    if (idx >= 0) colMap[field] = idx;
  }

  // Fallback to positional columns (col 0 = word, col 1 = meaning) if no standard headers matched
  const hasWordCol = colMap.word !== undefined;
  const hasMeaningCol = colMap.meaning !== undefined;

  if (!hasWordCol && !hasMeaningCol && rawHeaders.length >= 2) {
    colMap.word = 0;
    colMap.meaning = 1;
    if (rawHeaders.length >= 3) colMap.phonetic = 2;
    if (rawHeaders.length >= 4) colMap.pos = 3;
    if (rawHeaders.length >= 5) colMap.deck = 4;
    if (rawHeaders.length >= 6) colMap.tags = 5;
  } else if (!hasWordCol || !hasMeaningCol) {
    throw new Error(
      "Thiếu cột bắt buộc 'word' (Từ vựng) và 'meaning' (Nghĩa). Hãy dùng file mẫu để đúng định dạng."
    );
  }

  const items = [];
  const skipped = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const get = (f) => (colMap[f] !== undefined ? String(r[colMap[f]] || "").trim() : "");
    const word = get("word");
    const meaning = get("meaning");

    if (!word || !meaning) {
      skipped.push({ rowNumber: i + 1, reason: "Thiếu từ vựng hoặc nghĩa" });
      continue;
    }

    const exEn = get("example_en");
    const exVi = get("example_vi");

    items.push({
      word,
      meaning,
      phonetic: get("phonetic"),
      pos: get("pos"),
      deckName: get("deck"),
      tags: normalizeTags(get("tags")),
      examples: exEn ? [{ en: exEn, vi: exVi }] : [],
      notes: get("notes")
    });
  }

  return {
    items,
    skipped,
    usedPositionalFallback: !hasWordCol && !hasMeaningCol
  };
}
