#!/usr/bin/env node
const fs = require("fs");
const path = require("path");

function usage() {
  console.error("usage: build_ass_from_script_tsv.js --script <script.tsv> --output <subtitles.ass> [--audit <audit.json>] [--protect <phrase,phrase>] [--line-chars <n>] [--lead <seconds>] [--trail <seconds>] [--gap <seconds>] [--strict]");
  process.exit(64);
}

const args = process.argv.slice(2);
const options = {
  script: "",
  output: "",
  audit: "",
  protect: [],
  lineChars: 12,
  lead: 0.18,
  trail: 0.04,
  gap: 0.03,
  strict: false,
  width: 720,
  height: 1280,
};

for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === "--script") options.script = args[++i] || "";
  else if (arg === "--output") options.output = args[++i] || "";
  else if (arg === "--audit") options.audit = args[++i] || "";
  else if (arg === "--protect") options.protect.push(...String(args[++i] || "").split(",").map((item) => item.trim()).filter(Boolean));
  else if (arg === "--line-chars") options.lineChars = Number(args[++i]);
  else if (arg === "--lead") options.lead = Number(args[++i]);
  else if (arg === "--trail") options.trail = Number(args[++i]);
  else if (arg === "--gap") options.gap = Number(args[++i]);
  else if (arg === "--width") options.width = Number(args[++i]);
  else if (arg === "--height") options.height = Number(args[++i]);
  else if (arg === "--strict") options.strict = true;
  else usage();
}

if (!options.script || !options.output) usage();
if (!Number.isFinite(options.lineChars) || options.lineChars < 8) usage();
if (!Number.isFinite(options.lead) || options.lead < 0) usage();
if (!Number.isFinite(options.trail) || options.trail < 0) usage();
if (!Number.isFinite(options.gap) || options.gap < 0) usage();

const defaultProtectedTerms = [
  "秀娟",
  "麗蓉",
  "青梅阿嬤",
  "阿忠舅舅",
  "莿桐",
  "謝蕭秀阿嬤",
  "惠玲",
  "屏東",
  "江子翠",
  "JC",
  "Joan",
  "亮白色",
  "黑咖啡",
  "軍隊宿舍",
];
const protectedTerms = Array.from(new Set([...defaultProtectedTerms, ...options.protect]))
  .filter(Boolean)
  .sort((a, b) => Array.from(b).length - Array.from(a).length);
const chineseWordSegmenter = typeof Intl !== "undefined" && Intl.Segmenter
  ? new Intl.Segmenter("zh-Hant", { granularity: "word" })
  : null;

function countChars(value) {
  return Array.from(String(value).replace(/\s+/g, "")).length;
}

function cleanSubtitleText(value) {
  return String(value)
    .replace(/[，。？！、；：「」『』（）()《》〈〉…,.!?;:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseTsv(file) {
  const lines = fs.readFileSync(file, "utf8").trim().split(/\r?\n/).filter(Boolean);
  if (lines.length <= 1) throw new Error(`script.tsv has no rows: ${file}`);
  const header = lines[0].split("\t");
  const startIdx = header.indexOf("start");
  const endIdx = header.indexOf("end");
  const textIdx = header.indexOf("subtitle") >= 0 ? header.indexOf("subtitle") : header.indexOf("narration");
  if (startIdx < 0 || endIdx < 0 || textIdx < 0) {
    throw new Error(`script.tsv missing start/end/narration columns: ${file}`);
  }
  const rows = lines.slice(1).map((line, index) => {
    const parts = line.split("\t");
    const start = Number(parts[startIdx]);
    const end = Number(parts[endIdx]);
    const text = parts.slice(textIdx).join("\t").trim();
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || !text) {
      throw new Error(`invalid script.tsv row ${index + 2}: ${line}`);
    }
    return { index: index + 1, start, end, text };
  });
  return expandRowsIntoDisplayCues(rows);
}

function assTime(seconds) {
  const centis = Math.max(0, Math.round(seconds * 100));
  const cs = centis % 100;
  const totalSec = Math.floor(centis / 100);
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60) % 60;
  const h = Math.floor(totalSec / 3600);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function escapeASS(text) {
  return String(text).replace(/\\/g, "\\\\").replace(/\{/g, "\\{").replace(/\}/g, "\\}");
}

function textUnits(value) {
  const chars = Array.from(String(value));
  const units = [];
  const pushSegmented = (chunk) => {
    const clean = String(chunk || "");
    if (!clean) return;
    if (!chineseWordSegmenter) {
      units.push(...Array.from(clean));
      return;
    }
    const segmented = Array.from(chineseWordSegmenter.segment(clean))
      .map((segment) => segment.segment)
      .filter((segment) => segment.trim());
    const sourceUnits = segmented.length > 0 ? segmented : Array.from(clean);
    for (const unit of sourceUnits) {
      if (/^[\p{Script=Han}]+$/u.test(unit) && countChars(unit) > 3) {
        const chars = Array.from(unit);
        for (let i = 0; i < chars.length; i += 2) units.push(chars.slice(i, i + 2).join(""));
      } else {
        units.push(unit);
      }
    }
  };
  for (let i = 0; i < chars.length;) {
    const remaining = chars.slice(i).join("");
    const protectedTerm = protectedTerms.find((term) => remaining.startsWith(term));
    if (protectedTerm) {
      units.push(protectedTerm);
      i += Array.from(protectedTerm).length;
      continue;
    }
    if (/[A-Za-z0-9]/.test(chars[i])) {
      let token = chars[i];
      i += 1;
      while (i < chars.length && /[A-Za-z0-9_-]/.test(chars[i])) {
        token += chars[i];
        i += 1;
      }
      units.push(token);
      continue;
    }
    let j = i + 1;
    while (j < chars.length) {
      const rest = chars.slice(j).join("");
      if (/[A-Za-z0-9]/.test(chars[j]) || protectedTerms.some((term) => rest.startsWith(term))) break;
      j += 1;
    }
    pushSegmented(chars.slice(i, j).join(""));
    i = j;
  }
  return units.filter((unit) => unit.trim());
}

function splitIntoPhrases(value) {
  const source = String(value).replace(/\s+/g, " ").trim();
  const phrases = [];
  let current = "";
  const chars = Array.from(source);
  for (let i = 0; i < chars.length; i += 1) {
    const char = chars[i];
    current += char;
    if (!/[，、；：,.!?！？。]/u.test(char)) continue;
    while (i + 1 < chars.length && /[」』》〉）)]/u.test(chars[i + 1])) {
      i += 1;
      current += chars[i];
    }
    if (current.trim()) {
      phrases.push(current.trim());
      current = "";
    }
  }
  if (current.trim()) phrases.push(current.trim());
  return phrases.map(cleanSubtitleText).filter(Boolean);
}

function splitLongDisplayPiece(value, maxCueChars) {
  const units = textUnits(cleanSubtitleText(value));
  const chunks = [];
  let current = "";
  for (const unit of units) {
    if (current && countChars(current + unit) > maxCueChars && !badLineEnd(current, true) && !badLineStart(unit)) {
      chunks.push(current.trim());
      current = "";
    }
    current += unit;
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

function splitTextForDisplayCues(text) {
  const maxCueChars = options.lineChars * 2;
  const phrases = splitIntoPhrases(text);
  const pieces = [];
  for (const phrase of phrases.length > 0 ? phrases : [cleanSubtitleText(text)]) {
    if (countChars(phrase) > maxCueChars) pieces.push(...splitLongDisplayPiece(phrase, maxCueChars));
    else pieces.push(phrase);
  }
  const chunks = [];
  let current = "";
  for (const piece of pieces) {
    if (!piece) continue;
    if (!current) {
      current = piece;
      continue;
    }
    const combined = `${current} ${piece}`.trim();
    const currentIsShort = countChars(current) <= 4;
    if (countChars(combined) <= maxCueChars && (currentIsShort || !badLineEnd(current, false)) && !badLineStart(piece)) {
      current = combined;
      continue;
    }
    chunks.push(current.trim());
    current = piece;
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.filter(Boolean);
}

function expandRowsIntoDisplayCues(rows) {
  const expanded = [];
  for (const row of rows) {
    const chunks = splitTextForDisplayCues(row.text);
    if (chunks.length <= 1) {
      expanded.push({ ...row, displayIndex: 1, displayCount: 1, text: chunks[0] || cleanSubtitleText(row.text) });
      continue;
    }
    const totalChars = chunks.reduce((sum, chunk) => sum + Math.max(1, countChars(chunk)), 0);
    let cursor = row.start;
    chunks.forEach((chunk, i) => {
      const isLast = i === chunks.length - 1;
      const share = Math.max(1, countChars(chunk)) / totalChars;
      const end = isLast ? row.end : cursor + (row.end - row.start) * share;
      expanded.push({
        ...row,
        index: Number(`${row.index}.${i + 1}`),
        sourceIndex: row.index,
        displayIndex: i + 1,
        displayCount: chunks.length,
        start: cursor,
        end,
        text: chunk,
      });
      cursor = end;
    });
  }
  return expanded;
}

function badLineEnd(value, isFinalLine = false) {
  if (/同在$/u.test(value)) return false;
  if (/不多$/u.test(value)) return false;
  const hardDangling = /(讓|或是|每當|隨著|總是|更是|就是|還是|多|最|在|把|被|將|與|或|但|而)$/u;
  const softDangling = /(讓|或是|每當|隨著|總是|更是|就是|還是|有|說|多|最|在|把|被|將|與|或|但|而|的|地|得|會|就|才|都|也|又|正|真)$/u;
  return isFinalLine ? hardDangling.test(value) : softDangling.test(value);
}

function badLineStart(value) {
  return /^(的|地|得|了|與|和|及|或|但|而|更|很|就|才|都|也|又|正|真|著|上|裡|中|內|間|人|點)/u.test(value);
}

function wrapSubtitle(text) {
  const clean = cleanSubtitleText(text);
  if (!clean) return [];
  if (countChars(clean) <= options.lineChars) return [clean];

  const units = textUnits(clean);
  if (units.length <= 1) return [clean];
  const total = countChars(units.join(""));
  const target = total / 2;
  let best = null;
  for (let cut = 1; cut < units.length; cut += 1) {
    const left = units.slice(0, cut).join("").trim();
    const right = units.slice(cut).join("").trim();
    if (!left || !right) continue;
    const leftCount = countChars(left);
    const rightCount = countChars(right);
    let score = Math.abs(leftCount - target) * 3 + Math.abs(rightCount - target) * 3;
    if (leftCount > options.lineChars) score += (leftCount - options.lineChars) * 8;
    if (rightCount > options.lineChars) score += (rightCount - options.lineChars) * 8;
    if (badLineEnd(left, false)) score += 300;
    if (badLineStart(right)) score += 300;
    if (leftCount <= 3 || rightCount <= 3) score += 500;
    if (!best || score < best.score) best = { lines: [left, right], score };
  }
  return best ? best.lines : [clean];
}

function createCues(rows) {
  const cues = rows.map((row) => ({
    ...row,
    subtitleStart: Math.max(0, row.start - options.lead),
    subtitleEnd: row.end + options.trail,
    lines: wrapSubtitle(row.text),
  }));
  for (let i = 0; i < cues.length - 1; i += 1) {
    const maxEnd = cues[i + 1].subtitleStart - options.gap;
    if (cues[i].subtitleEnd > maxEnd) cues[i].subtitleEnd = maxEnd;
    if (cues[i].subtitleEnd <= cues[i].subtitleStart) {
      cues[i].subtitleEnd = Math.min(rows[i].end, cues[i + 1].subtitleStart - 0.01);
    }
  }
  return cues.filter((cue) => cue.subtitleEnd - cue.subtitleStart >= 0.35 && cue.lines.length > 0);
}

function auditCues(cues) {
  const issues = [];
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i];
    if (i > 0 && cue.subtitleStart < cues[i - 1].subtitleEnd - 0.005) {
      issues.push({
        severity: "error",
        code: "subtitle_overlap",
        cue: cue.index,
        previous_cue: cues[i - 1].index,
        overlap_seconds: Number((cues[i - 1].subtitleEnd - cue.subtitleStart).toFixed(3)),
      });
    }
    const display = cue.lines.join("\\N");
    const raw = cue.lines.join("");
    for (const term of protectedTerms) {
      if (raw.includes(term) && !cue.lines.some((line) => line.includes(term))) {
        issues.push({ severity: "error", code: "protected_phrase_split", cue: cue.index, term, text: display });
      }
    }
    cue.lines.forEach((line, lineIndex) => {
      const isFinalLine = lineIndex === cue.lines.length - 1;
      if (cue.lines.length > 2) {
        issues.push({ severity: "error", code: "subtitle_over_two_lines", cue: cue.index, text: display });
      }
      if (countChars(line) > options.lineChars + 4) {
        issues.push({ severity: "warning", code: "long_subtitle_line", cue: cue.index, line: lineIndex + 1, chars: countChars(line), text: line });
      }
      if (badLineEnd(line, isFinalLine)) {
        issues.push({ severity: "error", code: "dangling_line_end", cue: cue.index, line: lineIndex + 1, text: line });
      }
      if (lineIndex > 0 && badLineStart(line)) {
        issues.push({ severity: "error", code: "awkward_line_start", cue: cue.index, line: lineIndex + 1, text: line });
      }
    });
  }
  return {
    status: issues.some((issue) => issue.severity === "error") ? "fail" : "pass",
    generated_at: new Date().toISOString(),
    script: path.resolve(options.script),
    output: path.resolve(options.output),
    cue_count: cues.length,
    lead_seconds: options.lead,
    trail_seconds: options.trail,
    gap_seconds: options.gap,
    line_chars: options.lineChars,
    checks: {
      no_overlap: !issues.some((issue) => issue.code === "subtitle_overlap"),
      no_protected_phrase_split: !issues.some((issue) => issue.code === "protected_phrase_split"),
      no_dangling_line_end: !issues.some((issue) => issue.code === "dangling_line_end"),
      no_awkward_line_start: !issues.some((issue) => issue.code === "awkward_line_start"),
    },
    issues,
  };
}

function writeASS(file, cues) {
  const lines = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${options.width}`,
    `PlayResY: ${options.height}`,
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Default,PingFang TC,34,&H00FFFFFF,&H00FFFFFF,&H8A000000,&H99000000,0,0,0,0,100,100,0,0,1,4,1,2,34,34,224,1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  for (const cue of cues) {
    const text = cue.lines.map(escapeASS).join("\\N");
    lines.push(`Dialogue: 0,${assTime(cue.subtitleStart)},${assTime(cue.subtitleEnd)},Default,,0,0,0,,${text}`);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${lines.join("\n")}\n`);
}

const rows = parseTsv(options.script);
const cues = createCues(rows);
writeASS(options.output, cues);
const audit = auditCues(cues);
if (options.audit) {
  fs.mkdirSync(path.dirname(options.audit), { recursive: true });
  fs.writeFileSync(options.audit, `${JSON.stringify(audit, null, 2)}\n`);
}
console.error(`${audit.status}: wrote ${cues.length} subtitles to ${options.output}`);
if (options.strict && audit.status !== "pass") {
  console.error(JSON.stringify(audit.issues.slice(0, 12), null, 2));
  process.exit(1);
}
