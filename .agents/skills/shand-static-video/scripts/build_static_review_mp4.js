#!/usr/bin/env node
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

function usage() {
  console.error("usage: build_static_review_mp4.js --manifest <file.json> [--profile review|production] [--shand ./shand] [--voice random|eve] [--bgm <file>] [--skip-existing] [--music-only]");
  process.exit(64);
}

const args = process.argv.slice(2);
let manifestPath = "";
let shand = "./shand";
let voiceArg = "";
let bgmArg = "";
let skipExisting = false;
let musicOnly = false;
let profileOverride = "";

for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === "--manifest") manifestPath = args[++i] || "";
  else if (arg === "--shand") shand = args[++i] || "";
  else if (arg === "--voice") voiceArg = args[++i] || "";
  else if (arg === "--bgm") bgmArg = args[++i] || "";
  else if (arg === "--profile") profileOverride = args[++i] || "";
  else if (arg === "--skip-existing") skipExisting = true;
  else if (arg === "--music-only") musicOnly = true;
  else if (arg === "--help" || arg === "-h") usage();
  else usage();
}

if (!manifestPath) usage();

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const presentationProfile = String(manifest.presentation_profile || manifest.presentationProfile || "").toLowerCase();
const memoryArkProfile = presentationProfile === "memory_ark" || presentationProfile === "memoryark";
const profile = profileOverride || manifest.profile || "review";
if (!["review", "production"].includes(profile)) {
  throw new Error(`unsupported profile: ${profile}`);
}
const production = profile === "production";
const width = manifest.width || (production ? 720 : 540);
const height = manifest.height || (production ? 1280 : 960);
const fps = manifest.fps || 24;
const videoBitrate = manifest.video_bitrate || (production ? "2500k" : "650k");
const videoMaxrate = manifest.video_maxrate || (production ? "3200k" : "850k");
const videoBufsize = manifest.video_bufsize || (production ? "5000k" : "1300k");
const audioBitrate = manifest.audio_bitrate || (production ? "128k" : "80k");
const bgmVolume = manifest.bgm_volume ?? 0.14;
const tailHold = manifest.tail_hold ?? 2.5;
const finalFade = manifest.final_fade ?? 1.5;
const introDuration = manifest.intro_duration ?? (production ? 2.0 : 0);
const outroDuration = manifest.outro_duration ?? (production ? 2.5 : 0);
const defaultTitleCardPosition = manifest.title_card_position || manifest.cover_card_position || (memoryArkProfile ? "end" : "intro");
const transitionDuration = manifest.transition_duration ?? (production ? 0.3 : 0);
const maxCharsPerSegment = manifest.max_chars_per_cue || manifest.max_chars_per_segment || 28;
const outputRoot = path.resolve(manifest.output_root || "outputs/memory-ark-static-review-batch");
const stories = manifest.stories || [];
if (stories.length === 0) throw new Error("manifest.stories is empty");
const defaultVoiceCandidates = manifest.voices || ["eve", "ara"];
const jamendoClientID = manifest.jamendo_client_id || process.env.JAMENDO_CLIENT_ID || "";
const jamendoLimit = manifest.jamendo_limit || 15;
const jamendoOrder = manifest.jamendo_order || "popularity_total";
const refreshBgm = manifest.refresh_bgm ?? false;
const stickyVoice = manifest.sticky_voice ?? true;
const usedJamendoTrackIDs = new Set();

function run(cmd, cmdArgs, opts = {}) {
  const result = spawnSync(cmd, cmdArgs, {
    encoding: "utf8",
    stdio: opts.capture ? ["ignore", "pipe", "pipe"] : "inherit",
    ...opts,
  });
  if (result.status !== 0) {
    throw new Error(`${cmd} failed: ${result.stderr || result.error || `exit ${result.status}`}`);
  }
  return result.stdout || "";
}

function runWithRetries(label, cmd, cmdArgs, attempts = 2) {
  let lastErr;
  for (let i = 1; i <= attempts; i += 1) {
    try {
      return run(cmd, cmdArgs);
    } catch (err) {
      lastErr = err;
      if (i < attempts) {
        console.error(`${label} failed, retrying ${i}/${attempts}: ${err.message}`);
      }
    }
  }
  throw lastErr;
}

function ffprobeDuration(file) {
  const out = run("ffprobe", [
    "-v", "error",
    "-show_entries", "format=duration",
    "-of", "default=noprint_wrappers=1:nokey=1",
    file,
  ], { capture: true }).trim();
  const value = Number(out);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`cannot read duration: ${file}`);
  return value;
}

function slugify(value) {
  return String(value)
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 80) || "story";
}

function normalizeArray(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  return String(value).split(",").map((item) => item.trim()).filter(Boolean);
}

function pickRandom(items) {
  if (!items || items.length === 0) throw new Error("cannot pick from empty list");
  return items[Math.floor(Math.random() * items.length)];
}

function selectVoice(story, outDir) {
  const voiceSelectionFile = path.join(outDir, "voice_selection.json");
  if (stickyVoice && !story.voice && !voiceArg && fs.existsSync(voiceSelectionFile)) {
    try {
      const cached = JSON.parse(fs.readFileSync(voiceSelectionFile, "utf8"));
      if (cached.voice_id) return cached.voice_id;
    } catch {
      // Fall through to fresh selection.
    }
  }
  const configured = story.voice || voiceArg || manifest.voice || "random";
  let selected = configured;
  if (!configured || configured === "random") {
    const candidates = normalizeArray(story.voices).length > 0
      ? normalizeArray(story.voices)
      : normalizeArray(defaultVoiceCandidates);
    selected = pickRandom(candidates.length > 0 ? candidates : ["eve"]);
  }
  if (stickyVoice && !story.voice && !voiceArg) {
    fs.writeFileSync(voiceSelectionFile, `${JSON.stringify({
      voice_id: selected,
      selected_at: new Date().toISOString(),
      mode: configured === "random" ? "random-sticky" : "configured-sticky",
    }, null, 2)}\n`);
  }
  return selected;
}

function titleCardPositionFor(story) {
  const value = String(story.title_card_position || story.cover_card_position || defaultTitleCardPosition).toLowerCase();
  if (!["intro", "end"].includes(value)) {
    throw new Error(`unsupported title_card_position: ${value}`);
  }
  return value;
}

function tagsFromQuery(query) {
  const aliases = {
    acoustic: "acousticguitar",
    ambient: "ambient",
    calm: "calm",
    cinematic: "filmscore",
    dark: "dark",
    family: "piano",
    gentle: "calm",
    hopeful: "hopeful",
    instrumental: "instrumental",
    nostalgic: "nostalgic",
    peaceful: "peaceful",
    piano: "piano",
    reflective: "reflective",
    sentimental: "sentimental",
    suspense: "suspense",
    suspenseful: "suspense",
    tender: "calm",
    uplifting: "uplifting",
  };
  const tags = ["instrumental"];
  String(query).toLowerCase().split(/[^a-z0-9]+/).forEach((token) => {
    if (aliases[token]) tags.push(aliases[token]);
  });
  return [...new Set(tags)].slice(0, 5);
}

function inferMusicProfile(story, body) {
  if (story.music_query) {
    return {
      tone: "manual",
      query: story.music_query,
      tags: tagsFromQuery(story.music_query),
      reason: "story.music_query override",
    };
  }

  const titleText = story.title || "";
  const text = `${titleText}\n${body}`;
  const has = (pattern) => pattern.test(text);
  const profiles = [
    {
      tone: "suspense",
      pattern: /金光黨|詐騙|騙|警察|緊張|危險|失蹤|衝突|逃|恐懼/,
      query: "instrumental cinematic suspense dark",
      tags: ["instrumental", "dark"],
      alt_tags: [["instrumental", "filmscore"], ["suspense"]],
      reason: "story includes tension, fraud, or danger cues",
    },
    {
      tone: "journey",
      pattern: /旅程|台北|屏東|山海|搬|離開|回家|城市|故鄉|火車|路/,
      query: "instrumental acoustic uplifting reflective",
      tags: ["instrumental", "acousticguitar"],
      alt_tags: [["instrumental", "reflective"], ["instrumental", "calm"]],
      reason: "story has journey, hometown, or life-transition cues",
    },
    {
      tone: "nostalgic-family",
      pattern: /童年|阿嬤|媽媽|爸爸|家|回憶|老家|巷|市場|滋味|櫻花|眷村/,
      query: "instrumental piano nostalgic peaceful",
      tags: ["instrumental", "piano"],
      alt_tags: [["piano", "calm"], ["instrumental", "peaceful"]],
      reason: "story is a family or childhood memory",
    },
    {
      tone: "romantic-reflective",
      pattern: /愛|密碼|Joan|情人|夫妻|戀|心動|思念|婚|承諾/,
      query: "instrumental piano sentimental calm",
      tags: ["instrumental", "piano"],
      alt_tags: [["piano", "calm"], ["instrumental", "calm"]],
      reason: "story centers on love or intimate memory",
    },
  ];
  const titleProfiles = [
    profiles.find((profileItem) => profileItem.tone === "suspense"),
    profiles.find((profileItem) => profileItem.tone === "romantic-reflective"),
    profiles.find((profileItem) => profileItem.tone === "journey"),
    profiles.find((profileItem) => profileItem.tone === "nostalgic-family"),
  ].filter(Boolean);
  const stripPattern = (profileItem) => {
    const { pattern, ...publicProfile } = profileItem;
    return publicProfile;
  };
  const titleMatch = titleProfiles.find((profileItem) => profileItem.pattern.test(titleText));
  if (titleMatch) return stripPattern(titleMatch);
  const match = profiles.find((profileItem) => has(profileItem.pattern));
  if (match) return stripPattern(match);
  return {
    tone: "calm-story",
    query: "instrumental piano calm cinematic",
    tags: ["instrumental", "piano", "calm", "filmscore"],
    reason: "default reflective narration tone",
  };
}

function jamendoAPIURL(tags, limit = jamendoLimit) {
  if (!jamendoClientID) {
    throw new Error("missing Jamendo client id; set manifest.jamendo_client_id or JAMENDO_CLIENT_ID");
  }
  const params = new URLSearchParams({
    client_id: jamendoClientID,
    format: "json",
    limit: String(limit),
    tags: tags.join(","),
    audioformat: "mp31",
    include: "musicinfo",
    order: jamendoOrder,
  });
  return `https://api.jamendo.com/v3.0/tracks?${params.toString()}`;
}

function isNoDerivativesLicense(track) {
  const license = String(track.license_ccurl || track.license || "").toLowerCase();
  return license.includes("-nd") || license.includes("/by-nd") || license.includes("/by-nc-nd");
}

function isInstrumentalTrack(track) {
  const info = track.musicinfo || {};
  const vocalInstrumental = String(info.vocalinstrumental || "").toLowerCase();
  const tags = [
    ...(info.tags?.genres || []),
    ...(info.tags?.instruments || []),
    ...(info.tags?.vartags || []),
  ].map((tag) => String(tag).toLowerCase());
  return vocalInstrumental === "instrumental" || tags.includes("instrumental");
}

function scoreJamendoTrack(track) {
  let score = 0;
  if (track.audio) score += 4;
  if (track.audiodownload_allowed !== false) score += 2;
  if (isInstrumentalTrack(track)) score += 20;
  else score -= 30;
  if (!isNoDerivativesLicense(track)) score += 8;
  else score -= 8;
  if (track.content_id_free === true) score += 2;
  const duration = Number(track.duration || 0);
  if (duration >= 80 && duration <= 360) score += 3;
  return score;
}

function searchJamendoTracks(profile, musicDir) {
  fs.mkdirSync(musicDir, { recursive: true });
  const tagSets = [
    profile.tags,
    ...(profile.alt_tags || []),
    ["instrumental", "piano", "calm"],
    ["instrumental", "ambient"],
    ["instrumental"],
  ];
  for (const tags of tagSets) {
    const uniqueTags = [...new Set(tags.filter(Boolean))];
    const url = jamendoAPIURL(uniqueTags);
    const cacheFile = path.join(musicDir, `jamendo_candidates_${slugify(uniqueTags.join("-"))}.json`);
    const response = run("curl", ["-L", "--fail", "--retry", "2", "--silent", "--show-error", url], { capture: true });
    fs.writeFileSync(cacheFile, response);
    const parsed = JSON.parse(response);
    const tracks = Array.isArray(parsed.results) ? parsed.results : [];
    if (tracks.length > 0) {
      return { tracks, tags: uniqueTags, cacheFile, url };
    }
  }
  throw new Error(`no Jamendo tracks found for ${profile.query}`);
}

function chooseJamendoTrack(tracks) {
  const ranked = tracks
    .filter((track) => track.audio)
    .map((track) => ({ track, score: scoreJamendoTrack(track) }))
    .sort((a, b) => b.score - a.score);
  if (ranked.length === 0) throw new Error("Jamendo returned no playable tracks");
  const nonND = ranked.filter((item) => !isNoDerivativesLicense(item.track));
  const nonNDUnused = nonND.find((item) => !usedJamendoTrackIDs.has(String(item.track.id)));
  const anyUnused = ranked.find((item) => !usedJamendoTrackIDs.has(String(item.track.id)));
  const chosen = nonNDUnused || anyUnused || (nonND.length > 0 ? nonND[0] : ranked[0]);
  usedJamendoTrackIDs.add(String(chosen.track.id));
  return chosen;
}

function downloadJamendoTrack(track, musicDir) {
  const outputFile = path.join(musicDir, `jamendo_${track.id}.mp3`);
  if (!(fs.existsSync(outputFile) && fs.statSync(outputFile).size > 0)) {
    run("curl", ["-L", "--fail", "--retry", "2", "--silent", "--show-error", track.audio, "-o", outputFile]);
  }
  if (!(fs.existsSync(outputFile) && fs.statSync(outputFile).size > 0)) {
    throw new Error(`Jamendo download produced empty file: ${outputFile}`);
  }
  return outputFile;
}

function autoSelectBgm(story, body, outDir) {
  const musicDir = path.join(outDir, "music");
  const selectionFile = path.join(musicDir, "music_selection.json");
  if (!refreshBgm && story.reuse_bgm !== false && fs.existsSync(selectionFile)) {
    const cached = JSON.parse(fs.readFileSync(selectionFile, "utf8"));
    if (cached.file && fs.existsSync(cached.file) && fs.statSync(cached.file).size > 0) {
      if (cached.id) usedJamendoTrackIDs.add(String(cached.id));
      return { path: cached.file, selection: cached };
    }
  }

  const profile = inferMusicProfile(story, body);
  const search = searchJamendoTracks(profile, musicDir);
  const chosen = chooseJamendoTrack(search.tracks);
  const file = downloadJamendoTrack(chosen.track, musicDir);
  const selection = {
    mode: "jamendo_auto",
    selected_at: new Date().toISOString(),
    profile,
    search_tags: search.tags,
    search_cache: search.cacheFile,
    score: chosen.score,
    file,
    id: chosen.track.id,
    name: chosen.track.name,
    title: chosen.track.name,
    artist: chosen.track.artist_name,
    artist_name: chosen.track.artist_name,
    audio: chosen.track.audio,
    audiodownload: chosen.track.audiodownload,
    license: chosen.track.license_ccurl,
    license_ccurl: chosen.track.license_ccurl,
    duration: chosen.track.duration,
    instrumental: isInstrumentalTrack(chosen.track),
    no_derivatives: isNoDerivativesLicense(chosen.track),
  };
  fs.writeFileSync(selectionFile, `${JSON.stringify(selection, null, 2)}\n`);
  fs.writeFileSync(path.join(musicDir, `jamendo_${chosen.track.id}.json`), `${JSON.stringify(chosen.track, null, 2)}\n`);
  return { path: file, selection };
}

function selectBgm(story, body, outDir) {
  if (bgmArg) {
    const resolved = path.resolve(bgmArg);
    if (!fs.existsSync(resolved)) throw new Error(`bgm not found: ${resolved}`);
    return { path: resolved, selection: { mode: "cli", file: resolved } };
  }

  const shouldAutoSelect = story.auto_bgm ?? manifest.auto_bgm ?? false;
  if (shouldAutoSelect && !story.bgm) {
    return autoSelectBgm(story, body, outDir);
  }

  const configured = story.bgm || "";
  const pool = normalizeArray(story.bgm_pool).length > 0
    ? normalizeArray(story.bgm_pool)
    : normalizeArray(manifest.bgm_pool);
  const selected = configured || (pool.length > 0 ? pickRandom(pool) : manifest.bgm || "");
  if (!selected) throw new Error(`missing bgm for story: ${story.title || story.text}`);
  const resolved = path.resolve(selected);
  if (!fs.existsSync(resolved)) throw new Error(`bgm not found: ${resolved}`);
  return { path: resolved, selection: { mode: configured ? "story" : "fallback", file: resolved } };
}

function readText(file) {
  return fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n").trim();
}

function cleanText(raw) {
  return raw
    .replace(/^#.*$/gm, "")
    .replace(/^故事書內頁圖片$/gm, "")
    .replace(/^Gemini\s*/gm, "")
    .replace(/^[-\s]*$/gm, "")
    .replace(/##?\s*第\s*\d+\s*\/\s*\d+\s*頁/g, "\n")
    .replace(/第\s*\d+\s*\/\s*\d+\s*頁/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeAuditText(value) {
  return String(value)
    .replace(/[，。？！、；：「」『』（）()《》〈〉…,.!?;:\s]/g, "")
    .trim()
    .toLowerCase();
}

function stripLeadingTitleFromNarration(body, title) {
  const cleanedTitle = String(title || "").trim();
  const removals = [];
  let text = String(body || "").trim();
  if (!cleanedTitle) return { text, removals };

  const titleNorm = normalizeAuditText(cleanedTitle);
  const paragraphs = text.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  while (paragraphs.length > 0 && normalizeAuditText(paragraphs[0]) === titleNorm) {
    removals.push({
      type: "leading_title_paragraph",
      text: paragraphs.shift(),
    });
  }
  text = paragraphs.join("\n\n").trim();

  const titlePattern = new RegExp(`^\\s*${escapeRegExp(cleanedTitle)}(?:\\s*[\\n。！？!?:：-]+|\\s+)`, "u");
  const match = text.match(titlePattern);
  if (match) {
    removals.push({
      type: "leading_title_prefix",
      text: match[0].trim(),
    });
    text = text.slice(match[0].length).trim();
  }

  return { text, removals };
}

function extractPagedSections(raw) {
  const lines = String(raw).replace(/\r\n/g, "\n").split("\n");
  const pages = [];
  let current = null;
  for (const line of lines) {
    const match = line.match(/^#{0,3}\s*第\s*(\d+)\s*\/\s*(\d+)\s*頁\s*$/);
    if (match) {
      if (current) pages.push(current);
      current = {
        page: Number(match[1]),
        total: Number(match[2]),
        lines: [],
      };
      continue;
    }
    if (current) current.lines.push(line);
  }
  if (current) pages.push(current);
  if (pages.length === 0) return [];
  return pages
    .map((page) => ({
      page: page.page,
      total: page.total,
      text: cleanText(page.lines.join("\n")),
    }))
    .filter((page) => page.text);
}

function sentencesFromText(text) {
  const normalized = text.replace(/\n+/g, " ").replace(/\s+/g, " ").trim();
  const matches = [];
  const pattern = /[^。！？!?]+[。！？!?]+[」』》〉）)]*/gu;
  let lastIndex = 0;
  let match;
  while ((match = pattern.exec(normalized)) !== null) {
    matches.push(match[0]);
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < normalized.length) matches.push(normalized.slice(lastIndex));
  return (matches.length > 0 ? matches : [normalized]).map((s) => s.trim()).filter(Boolean);
}

function splitIntoSegments(text, targetCount) {
  return sentencesFromText(text);
}

function splitLongSegments(segments, maxChars) {
  const phraseSegments = buildCueSegmentsFromPhrases(segments, maxChars);
  const normalized = normalizeCueSegments(phraseSegments, maxChars);
  return moveLeadingPunctuationToPreviousCue(rebalanceCueBoundaries(normalized, maxChars), maxChars);
}

function buildCueSegmentsFromPhrases(segments, maxChars) {
  const result = [];
  for (const segment of segments) {
    const phrases = splitIntoPhrases(segment);
    let current = "";
    const flush = () => {
      if (current.trim()) result.push(current.trim());
      current = "";
    };
    for (const phrase of phrases) {
      const pieces = countChars(phrase) > maxChars + 4
        ? splitOverlongCuePiece(phrase, maxChars + 4)
        : [phrase];
      for (const piece of pieces) {
        if (!piece) continue;
        if (!current) {
          current = piece;
          continue;
        }
        const combined = `${current}${piece}`;
        const shouldKeepTogether = shouldAttachCueBoundary(current, piece);
        if (countChars(combined) <= maxChars || shouldKeepTogether && countChars(combined) <= maxChars + 4) {
          current = combined;
          continue;
        }
        flush();
        current = piece;
      }
    }
    flush();
  }
  return rebalanceCueBoundaries(result.filter(Boolean), maxChars);
}

function splitIntoPhrases(text) {
  const source = String(text).replace(/\s+/g, " ").trim();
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
  return phrases.filter(Boolean);
}

function isOrphanCueText(text) {
  const clean = String(text)
    .replace(/[，。？！、；：「」『』（）()《》〈〉…,.!?;:]/g, "")
    .trim();
  return /^(讓|像|就是|更是|總是|她|他|牠|那是|這是|還是|以及|與|和|或|但|而|在|把|被|將|才會|會|的|地|得|了)$/.test(clean);
}

function shouldAttachCueBoundary(left, right) {
  return isOrphanCueText(left)
    || isOrphanCueText(right)
    || hasAwkwardCueBoundary(left, right);
}

function balanceDisplayLines(units, maxChars, maxLines = 2) {
  const totalChars = countChars(units.join(""));
  const target = Math.max(1, Math.ceil(totalChars / maxLines));
  const lines = [];
  let current = "";
  for (const unit of units) {
    if (current && lines.length < maxLines - 1 && countChars(current + unit) > Math.max(maxChars, target)) {
      lines.push(current.trim());
      current = "";
    }
    current += unit;
  }
  if (current.trim()) lines.push(current.trim());
  while (lines.length > maxLines) {
    const tail = lines.pop();
    lines[lines.length - 1] = `${lines[lines.length - 1]}${tail}`.trim();
  }
  return lines;
}

function splitDisplayOverflow(text, maxChars) {
  const units = textUnits(text);
  const chunks = [];
  let current = "";
  for (const unit of units) {
    if (current && countChars(current + unit) > maxChars) {
      chunks.push(current.trim());
      current = "";
    }
    current += unit;
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

function splitSubtitleBlockLines(text, maxChars = 15) {
  const clean = cleanSubtitleText(text);
  if (countChars(clean) <= maxChars) return [clean].filter(Boolean);

  const phrases = splitIntoPhrases(String(text))
    .map(cleanSubtitleText)
    .filter(Boolean);
  const phraseUnits = phrases.length > 0 ? phrases : textUnits(clean);
  const expanded = [];
  for (const phrase of phraseUnits) {
    if (countChars(phrase) > maxChars * 2) {
      expanded.push(...splitDisplayOverflow(phrase, maxChars));
    } else {
      expanded.push(phrase);
    }
  }
  const lines = balanceDisplayLines(expanded, maxChars, 2)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length <= 2 && lines.every((line) => countChars(line) <= maxChars + 1)) {
    return lines;
  }

  return balanceDisplayLines(splitDisplayOverflow(clean, maxChars + 1), maxChars + 1, 2)
    .flatMap((line) => countChars(line) > maxChars + 1 ? splitDisplayOverflow(line, maxChars + 1) : [line])
    .map((line) => line.trim())
    .filter(Boolean);
}

const chineseWordSegmenter = typeof Intl !== "undefined" && Intl.Segmenter
  ? new Intl.Segmenter("zh-Hant", { granularity: "word" })
  : null;

function textUnits(text) {
  const value = String(text);
  if (!chineseWordSegmenter) return Array.from(value);
  const units = Array.from(chineseWordSegmenter.segment(value))
    .map((segment) => segment.segment)
    .filter((segment) => segment.trim());
  return units.length > 0 ? units : Array.from(value);
}

function hasAwkwardCueBoundary(left, right) {
  if (!left || !right) return false;
  const leftChars = Array.from(left);
  const rightChars = Array.from(right);
  const last = leftChars[leftChars.length - 1] || "";
  const next = rightChars[0] || "";
  const joinedBoundary = `${last}${next}`;
  const lastTwo = leftChars.slice(-2).join("");
  const lastThree = leftChars.slice(-3).join("");
  const lastFour = leftChars.slice(-4).join("");
  const nextTwo = rightChars.slice(0, 2).join("");
  const nextThree = rightChars.slice(0, 3).join("");
  if (["麗蓉", "阿忠", "青梅"].includes(joinedBoundary)) return true;
  if (["熱鍋", "才會", "江子", "子翠", "全家"].includes(joinedBoundary)) return true;
  if (["奔", "熟"].includes(last) && ["跑", "練"].includes(next)) return true;
  if (lastTwo === "阿嬤" && nextTwo === "熟練") return true;
  if (lastTwo === "榕樹" && next === "下") return true;
  if (lastTwo === "江子" && next === "翠") return true;
  if (lastTwo === "熱鍋" && next === "裡") return true;
  if (lastTwo === "全家" && next === "人") return true;
  if (lastTwo === "廣場" && next === "上") return true;
  if (lastTwo === "關於" || nextTwo === "阿嬤") return true;
  if (/(?:讓|或是|每當|隨著|總是|更是|就是|還是|有|說|多)$/.test(left)) return true;
  if (/(?:麗蓉|阿忠|舅舅|阿嬤|媽媽|爸爸|父親|母親|她|他|牠)$/.test(left) && /^(?:閉|穿|走|跑|拿|唱|說|看|聽|吃|交|把|會|就|也|正|正在|總是)/u.test(right)) return true;
  if (/^(?:了|上|裡|中|內|間|人|點|一副|大聲|歌聲|穿上|交給|珍貴|太陽|吃點|閉上)/u.test(right)) return true;
  if (/[的地得在把將被向從與和及或但而更最很就才都也又正真會著]/u.test(last)) return true;
  if (/^[的地得與和及或但而更最很就才都也又正真著]/u.test(next)) return true;
  for (const protectedTerm of ["江子翠", "青梅阿嬤", "阿忠舅舅", "全家人", "愛拼才會贏"]) {
    for (let cut = 1; cut < protectedTerm.length; cut += 1) {
      const prefix = protectedTerm.slice(0, cut);
      const suffix = protectedTerm.slice(cut);
      if (left.endsWith(prefix) && right.startsWith(suffix)) return true;
    }
  }
  if (lastFour.endsWith("麗蓉就") || lastThree.endsWith("麗蓉")) return true;
  if (nextThree.startsWith("大聲")) return true;
  if (/[「『《〈（(]/u.test(last)) return true;
  if (/[。？！、；：,.!?！？」』》〉]/u.test(next)) return true;
  return false;
}

function trailingRepairToken(text) {
  const value = String(text).trim();
  const tokenPatterns = [
    /([\p{Script=Han}]{2,4}(?:就|也|會|正|正在|總是))$/u,
    /(讓|或是|每當|隨著|總是|更是|就是|還是|有|說|多|最|在|把|被|將|與|和|或|但|而|的|地|得|著|了|會|就|才|都|也|又|正|真)$/u,
  ];
  for (const pattern of tokenPatterns) {
    const match = value.match(pattern);
    if (match && match[1]) return match[1];
  }
  return "";
}

function moveLeadingPunctuationToPreviousCue(segments, maxChars) {
  const limit = maxChars + 4;
  const result = segments.slice();
  for (let i = 1; i < result.length; i += 1) {
    let chars = Array.from(result[i]);
    while (chars.length > 0 && /[，。？！、；：,.!?！？）)\]」』》〉]/u.test(chars[0])) {
      const mark = chars.shift();
      if (countChars(result[i - 1] + mark) <= limit) {
        result[i - 1] = `${result[i - 1]}${mark}`;
      }
    }
    result[i] = chars.join("").trim();
  }
  return result.filter(Boolean);
}

function rebalanceCueBoundaries(segments, maxChars) {
  const limit = maxChars + 4;
  const result = segments.slice();
  for (let i = 0; i < result.length - 1; i += 1) {
    let guard = 0;
    while (hasAwkwardCueBoundary(result[i], result[i + 1]) && guard < 6) {
      guard += 1;
      const nextUnits = textUnits(result[i + 1]);
      let firstUnit = nextUnits.shift() || "";
      if (firstUnit && countChars(result[i] + firstUnit) > limit) {
        const firstChars = Array.from(firstUnit);
        if (firstChars.length > 1 && countChars(result[i] + firstChars[0]) <= limit && hasAwkwardCueBoundary(result[i], firstChars[0])) {
          firstUnit = firstChars[0];
          nextUnits.unshift(firstChars.slice(1).join(""));
        }
      }
      if (!firstUnit || countChars(result[i] + firstUnit) > limit) break;
      result[i] = `${result[i]}${firstUnit}`.trim();
      result[i + 1] = nextUnits.join("").trim();
      if (!result[i + 1]) {
        result.splice(i + 1, 1);
        break;
      }
    }
    if (i < result.length - 1 && hasAwkwardCueBoundary(result[i], result[i + 1])) {
      const token = trailingRepairToken(result[i]);
      if (token && result[i].endsWith(token)) {
        const leftRemainder = result[i].slice(0, -token.length).trim();
        if (cueMeaningChars(leftRemainder) >= 10) {
          result[i] = leftRemainder;
          result[i + 1] = `${token}${result[i + 1]}`.trim();
        }
      }
    }
  }
  return result.filter(Boolean);
}

function splitOverlongCuePiece(piece, maxChars) {
  const units = textUnits(piece);
  const result = [];
  let current = "";
  const flush = () => {
    if (current.trim()) result.push(current.trim());
    current = "";
  };
  for (const unit of units) {
    if (current && countChars(current + unit) > maxChars && !hasAwkwardCueBoundary(current, unit)) {
      flush();
    }
    current += unit;
  }
  flush();

  for (let i = 0; i < result.length - 1; i += 1) {
    if (!hasAwkwardCueBoundary(result[i], result[i + 1])) continue;
    const nextUnits = textUnits(result[i + 1]);
    let firstUnit = nextUnits.shift() || "";
    if (firstUnit && countChars(result[i] + firstUnit) > maxChars + 4) {
      const firstChars = Array.from(firstUnit);
      if (firstChars.length > 1 && countChars(result[i] + firstChars[0]) <= maxChars + 4 && hasAwkwardCueBoundary(result[i], firstChars[0])) {
        firstUnit = firstChars[0];
        nextUnits.unshift(firstChars.slice(1).join(""));
      }
    }
    if (firstUnit && countChars(result[i] + firstUnit) <= maxChars + 4) {
      result[i] = `${result[i]}${firstUnit}`.trim();
      result[i + 1] = nextUnits.join("").trim();
      if (!result[i + 1]) {
        result.splice(i + 1, 1);
      }
    }
  }
  return result.filter(Boolean);
}

function cueMeaningChars(text) {
  return countChars(String(text).replace(/[，。？！、；：「」『』（）()《》〈〉…,.!?;:]/g, ""));
}

function normalizeCueSegments(segments, maxChars) {
  const mergeLimit = maxChars + 4;
  const result = [];
  for (const raw of segments) {
    const segment = String(raw).trim();
    if (!segment) continue;
    const tooShort = cueMeaningChars(segment) > 0 && cueMeaningChars(segment) < 10;
    const punctuationOnly = cueMeaningChars(segment) === 0;
    if (result.length > 0 && (punctuationOnly || tooShort && countChars(result[result.length - 1] + segment) <= mergeLimit)) {
      result[result.length - 1] = `${result[result.length - 1]}${segment}`;
      continue;
    }
    result.push(segment);
  }
  for (let i = result.length - 1; i > 0; i -= 1) {
    if (cueMeaningChars(result[i]) > 0 && cueMeaningChars(result[i]) < 10 && countChars(result[i - 1] + result[i]) <= mergeLimit) {
      result[i - 1] = `${result[i - 1]}${result[i]}`;
      result.splice(i, 1);
    }
  }
  for (let i = 0; i < result.length - 1; i += 1) {
    if (cueMeaningChars(result[i]) > 0 && cueMeaningChars(result[i]) < 10 && countChars(result[i] + result[i + 1]) <= mergeLimit) {
      result[i + 1] = `${result[i]}${result[i + 1]}`;
      result.splice(i, 1);
      i = Math.max(-1, i - 2);
    }
  }
  return result;
}

function mapImagesToSegments(images, segmentCount) {
  return Array.from({ length: segmentCount }, (_, i) => {
    const imageIndex = Math.min(images.length - 1, Math.floor(i * images.length / segmentCount));
    return images[imageIndex];
  });
}

function assignMotionPlans(segments) {
  const modes = ["zoom_in", "zoom_out", "pan_up", "pan_right", "pan_left"];
  let groupIndex = 0;
  for (let i = 0; i < segments.length;) {
    let j = i + 1;
    while (j < segments.length && segments[j].image === segments[i].image) j += 1;
    const group = segments.slice(i, j);
    const groupDuration = group.reduce((sum, segment) => sum + segment.duration, 0);
    const mode = modes[groupIndex % modes.length];
    let offset = 0;
    for (const segment of group) {
      segment.motion = {
        groupIndex: groupIndex + 1,
        mode,
        offset,
        groupDuration,
        amplitude: 0.055,
      };
      offset += segment.duration;
    }
    groupIndex += 1;
    i = j;
  }
  return segments;
}

function buildImageGroups(segments) {
  const groups = [];
  for (let i = 0; i < segments.length;) {
    let j = i + 1;
    while (j < segments.length && segments[j].image === segments[i].image) j += 1;
    const groupSegments = segments.slice(i, j);
    groups.push({
      index: groups.length + 1,
      image: segments[i].image,
      firstScene: groupSegments[0].index,
      lastScene: groupSegments[groupSegments.length - 1].index,
      start: groupSegments[0].start,
      end: groupSegments[groupSegments.length - 1].end,
      duration: groupSegments.reduce((sum, segment) => sum + segment.duration, 0),
      motion: {
        ...(groupSegments[0].motion || { mode: "none" }),
        offset: 0,
        groupDuration: groupSegments.reduce((sum, segment) => sum + segment.duration, 0),
      },
    });
    i = j;
  }
  return groups;
}

function buildCuePlan(raw, body, images, story) {
  const pages = extractPagedSections(raw);
  const usePageAware = story.page_aware_mapping !== false && pages.length > 1;
  if (!usePageAware) {
    const targetCount = story.max_scenes || Math.max(images.length, Math.ceil(countChars(body) / maxCharsPerSegment));
    const textSegments = splitLongSegments(splitIntoSegments(body, targetCount), maxCharsPerSegment);
    return {
      textSegments,
      selectedImages: mapImagesToSegments(images, textSegments.length),
      mappingMode: "uniform",
      pageCount: 0,
      contentImageOffset: 0,
      warning: "",
    };
  }

  const configuredOffset = story.content_image_offset;
  const contentImageOffset = Number.isInteger(configuredOffset)
    ? configuredOffset
    : images.length === pages.length + 1 ? 1 : 0;
  const expectedImageCount = pages.length + contentImageOffset;
  const warning = images.length < expectedImageCount
    ? `page-aware mapping expected at least ${expectedImageCount} images for ${pages.length} pages and offset ${contentImageOffset}, got ${images.length}`
    : images.length > expectedImageCount
      ? `page-aware mapping has ${images.length - expectedImageCount} extra image(s) beyond ${pages.length} pages and offset ${contentImageOffset}`
      : "";
  const textSegments = [];
  const selectedImages = [];
  for (let i = 0; i < pages.length; i += 1) {
    const page = pages[i];
    const targetCount = Math.max(1, Math.ceil(countChars(page.text) / maxCharsPerSegment));
    const pageSegments = splitLongSegments(splitIntoSegments(page.text, targetCount), maxCharsPerSegment);
    const image = images[Math.min(images.length - 1, Math.max(0, i + contentImageOffset))];
    for (const segment of pageSegments) {
      textSegments.push(segment);
      selectedImages.push(image);
    }
  }
  return {
    textSegments,
    selectedImages,
    mappingMode: "page-aware",
    pageCount: pages.length,
    contentImageOffset,
    warning,
  };
}

function countChars(text) {
  return Array.from(String(text).replace(/\s+/g, "")).length;
}

function cleanSubtitleText(text) {
  return String(text)
    .replace(/[，。？！、；：「」『』（）()《》〈〉…,.!?;:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function splitSubtitleLines(text, maxChars = 14) {
  return splitSubtitleBlockLines(text, maxChars);
}

function analyzeSubtitleContent({ title, textSegments, titleRemovals, selectedImages }) {
  const issues = [];
  const titleNorm = normalizeAuditText(title);
  const addIssue = (severity, code, message, extra = {}) => {
    issues.push({ severity, code, message, ...extra });
  };

  textSegments.forEach((text, index) => {
    const cue = index + 1;
    const clean = normalizeAuditText(text);
    const trimmed = String(text).trim();
    const subtitleLines = splitSubtitleLines(text);

    if (cue === 1 && titleNorm && clean.startsWith(titleNorm)) {
      addIssue("error", "title_leakage_first_cue", "First cue starts with the story title.", { cue, text });
    }
    const firstChar = Array.from(trimmed)[0] || "";
    if (firstChar && /[，。？！、；：,.!?！？）)\]」』》〉]/u.test(firstChar)) {
      addIssue("error", "leading_punctuation", "Cue starts with punctuation.", { cue, text });
    }
    if (subtitleLines.length > 2) {
      addIssue("error", "subtitle_over_two_lines", "Rendered subtitle would exceed two lines.", { cue, text, lines: subtitleLines });
    }
    const maxLineChars = Math.max(0, ...subtitleLines.map((line) => countChars(line)));
    if (maxLineChars > 16) {
      addIssue("warning", "long_subtitle_line", "Rendered subtitle line exceeds 16 characters.", { cue, text, max_line_chars: maxLineChars, lines: subtitleLines });
    }
    if (!/[。！？!?]$/u.test(trimmed) && /(讓|或是|每當|隨著|有|多|最|在|把|被|將|與|和|或|但|而|的|地|得|著|了|會|就|才|都|也|又|正|真)$/u.test(clean)) {
      addIssue("error", "dangling_suffix", "Cue ends with a dangling connector or incomplete predicate.", { cue, text });
    }
  });

  for (let i = 0; i < textSegments.length - 1; i += 1) {
    if (hasAwkwardCueBoundary(textSegments[i], textSegments[i + 1])) {
      addIssue("error", "awkward_boundary", "Adjacent cue boundary appears to split a phrase, name, or connector.", {
        cue: i + 1,
        text: textSegments[i],
        next_text: textSegments[i + 1],
      });
    }
  }

  const imageMismatchCount = selectedImages.filter((image, index) => index > 0 && image !== selectedImages[index - 1]).length;
  return {
    status: issues.some((issue) => issue.severity === "error") ? "fail" : "pass",
    generated_at: new Date().toISOString(),
    title,
    cue_count: textSegments.length,
    title_removals: titleRemovals,
    first_cue: textSegments[0] || "",
    image_change_count: imageMismatchCount,
    checks: {
      title_not_in_first_cue: !(titleNorm && textSegments[0] && normalizeAuditText(textSegments[0]).startsWith(titleNorm)),
      no_leading_punctuation: !issues.some((issue) => issue.code === "leading_punctuation"),
      no_awkward_boundaries: !issues.some((issue) => issue.code === "awkward_boundary"),
      max_two_subtitle_lines: !issues.some((issue) => issue.code === "subtitle_over_two_lines"),
    },
    issues,
  };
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

function writeASS(file, segments) {
  const lines = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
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
  for (const segment of segments) {
    const subtitleLines = splitSubtitleLines(segment.text);
    const subtitleStart = segment.subtitleStart ?? segment.start;
    const subtitleEnd = segment.subtitleEnd ?? segment.end;
    if (subtitleEnd - subtitleStart >= 0.5 && subtitleLines.length > 0) {
      const block = subtitleLines.slice(0, 2).map(escapeASS).join("\\N");
      lines.push(`Dialogue: 0,${assTime(Math.max(0, subtitleStart - 0.22))},${assTime(subtitleEnd + 0.1)},Default,,0,0,0,,${block}`);
    }
  }
  fs.writeFileSync(file, `${lines.join("\n")}\n`);
}

function findImages(story) {
  const dir = path.resolve(story.image_dir || path.dirname(story.text));
  const files = fs.readdirSync(dir)
    .filter((name) => /\.(png|jpe?g|webp)$/i.test(name))
    .map((name) => path.join(dir, name))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  if (files.length === 0) throw new Error(`no images found: ${dir}`);
  return files;
}

function imageFilterComplex() {
  return [
    `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},boxblur=18:1,setsar=1[bg]`,
    `[0:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,setsar=1[fg]`,
    `[bg][fg]overlay=(W-w)/2:(H-h)/2,fps=${fps},format=yuv420p[v]`,
  ].join(";");
}

function withClipFades(inputLabel, duration, fadeIn, fadeOut) {
  const steps = [];
  if (fadeIn > 0) steps.push(`fade=t=in:st=0:d=${fadeIn.toFixed(3)}`);
  if (fadeOut > 0) steps.push(`fade=t=out:st=${Math.max(0, duration - fadeOut).toFixed(3)}:d=${fadeOut.toFixed(3)}`);
  steps.push(`fps=${fps}`);
  steps.push("format=yuv420p");
  return `${inputLabel}${steps.join(",")}[v]`;
}

function motionFilter(inputLabel, duration, motion) {
  if (!motion || motion.mode === "none") return `${inputLabel}null[motion]`;
  const groupDuration = Math.max(0.001, Number(motion.groupDuration || duration));
  const offset = Math.max(0, Number(motion.offset || 0));
  const progress = `min(1\\,(${offset.toFixed(3)}+t)/${groupDuration.toFixed(3)})`;
  const amp = Number(motion.amplitude || 0.055);
  const zoomExpr = motion.mode === "zoom_out"
    ? `${(1 + amp).toFixed(5)}-${amp.toFixed(5)}*${progress}`
    : `1+${amp.toFixed(5)}*${progress}`;
  const panAmount = Math.max(0, Math.round(Math.min(width, height) * 0.018));
  const xShift = motion.mode === "pan_left"
    ? `-${panAmount}*${progress}`
    : motion.mode === "pan_right"
      ? `+${panAmount}*${progress}`
      : "";
  const yShift = motion.mode === "pan_up"
    ? `-${panAmount}*${progress}`
    : motion.mode === "pan_down"
      ? `+${panAmount}*${progress}`
      : "";
  return [
    `${inputLabel}scale=w='${width}*(${zoomExpr})':h='${height}*(${zoomExpr})':eval=frame[mz]`,
    `[mz]crop=${width}:${height}:x='(in_w-${width})/2${xShift}':y='(in_h-${height})/2${yShift}'[motion]`,
  ].join(";");
}

function imageWithSubtitleFilterComplex(duration, fadeIn, fadeOut, motion) {
  const motionSteps = motionFilter("[base]", duration, motion);
  return [
    `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},boxblur=18:1,setsar=1[bg]`,
    `[0:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,setsar=1[fg]`,
    `[bg][fg]overlay=(W-w)/2:(H-h)/2[base]`,
    motionSteps,
    `[motion][1:v]overlay=0:0:shortest=1[v0]`,
    withClipFades("[v0]", duration, fadeIn, fadeOut),
  ].join(";");
}

function imageMotionFilterComplex(duration, fadeIn, fadeOut, motion) {
  const motionSteps = motionFilter("[base]", duration, motion);
  return [
    `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},boxblur=18:1,setsar=1[bg]`,
    `[0:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,setsar=1[fg]`,
    `[bg][fg]overlay=(W-w)/2:(H-h)/2[base]`,
    motionSteps,
    withClipFades("[motion]", duration, fadeIn, fadeOut),
  ].join(";");
}

function cardFilterComplex(duration, fadeIn, fadeOut) {
  return [
    `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1[v0]`,
    withClipFades("[v0]", duration, fadeIn, fadeOut),
  ].join(";");
}

function quoteConcatPath(file) {
  return String(file).replace(/'/g, "'\\''");
}

function escapeFilterPath(file) {
  return String(file)
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'");
}

function synthesizeSegmentVoice(text, outputFile, storyVoice) {
  const textFile = `${outputFile}.txt`;
  runWithRetries(`xai voice ${path.basename(outputFile)}`, shand, [
    "xai", "voice", "probe",
    "--voice", storyVoice,
    "--language", "zh",
    "--codec", "mp3",
    "--text", text,
    "--output", outputFile,
  ], 2);
  fs.writeFileSync(textFile, `${text}\n`);
}

function existingVoiceMatches(outputFile, text) {
  const textFile = `${outputFile}.txt`;
  return fs.existsSync(outputFile) &&
    fs.statSync(outputFile).size > 0 &&
    fs.existsSync(textFile) &&
    fs.readFileSync(textFile, "utf8").trim() === text.trim();
}

function concatAudio(segmentFiles, outputFile, workDir) {
  const listFile = path.join(workDir, "voice_segments.ffconcat");
  fs.writeFileSync(listFile, [
    "ffconcat version 1.0",
    ...segmentFiles.map((file) => `file '${quoteConcatPath(file)}'`),
  ].join("\n") + "\n");
  run("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y",
    "-f", "concat",
    "-safe", "0",
    "-i", listFile,
    "-vn",
    "-c:a", "libmp3lame",
    "-b:a", "128k",
    outputFile,
  ]);
}

function createSubtitlePng(file, text) {
  const lines = splitSubtitleLines(text, 17);
  const payload = JSON.stringify({ file, width, height, lines });
  const script = String.raw`
import json
import sys
from PIL import Image, ImageDraw, ImageFont

payload = json.loads(sys.stdin.read())
width = int(payload["width"])
height = int(payload["height"])
lines = payload["lines"][:2]
font_paths = [
    "/System/Library/Fonts/STHeiti Medium.ttc",
    "/Library/Fonts/Arial Unicode.ttf",
]
font = None
for font_path in font_paths:
    try:
        font = ImageFont.truetype(font_path, 34)
        break
    except Exception:
        pass
if font is None:
    font = ImageFont.load_default()

image = Image.new("RGBA", (width, height), (0, 0, 0, 0))
draw = ImageDraw.Draw(image)
line_height = 40
padding_x = 28
padding_y = 18
block_height = line_height * len(lines) + padding_y * 2
y0 = height - block_height - 54
x0 = 24
x1 = width - 24
y1 = y0 + block_height
try:
    draw.rounded_rectangle((x0, y0, x1, y1), radius=18, fill=(0, 0, 0, 150))
except Exception:
    draw.rectangle((x0, y0, x1, y1), fill=(0, 0, 0, 150))
for i, line in enumerate(lines):
    bbox = draw.textbbox((0, 0), line, font=font, stroke_width=3)
    text_width = bbox[2] - bbox[0]
    x = max(padding_x, (width - text_width) / 2)
    y = y0 + padding_y + i * line_height
    draw.text((x, y), line, font=font, fill=(255, 255, 255, 255), stroke_width=3, stroke_fill=(0, 0, 0, 210))
image.save(payload["file"])
`;
  const result = spawnSync("python3", ["-c", script], {
    input: payload,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
  });
  if (result.status !== 0) {
    throw new Error(`subtitle png failed: ${result.stderr || result.error || `exit ${result.status}`}`);
  }
}

function createCardPng(file, title, subtitle) {
  const payload = JSON.stringify({ file, width, height, title, subtitle });
  const script = String.raw`
import json
import sys
from PIL import Image, ImageDraw, ImageFont

payload = json.loads(sys.stdin.read())
width = int(payload["width"])
height = int(payload["height"])
title = payload["title"]
subtitle = payload.get("subtitle") or ""
font_paths = [
    "/System/Library/Fonts/STHeiti Medium.ttc",
    "/Library/Fonts/Arial Unicode.ttf",
]
def load_font(size):
    for font_path in font_paths:
        try:
            return ImageFont.truetype(font_path, size)
        except Exception:
            pass
    return ImageFont.load_default()

title_font = load_font(44)
subtitle_font = load_font(24)
image = Image.new("RGB", (width, height), (24, 28, 32))
draw = ImageDraw.Draw(image)
for y in range(height):
    shade = int(24 + 28 * (y / max(1, height - 1)))
    draw.line((0, y, width, y), fill=(shade, shade + 2, shade + 6))

def wrap(text, limit):
    chars = list(text)
    return ["".join(chars[i:i+limit]) for i in range(0, len(chars), limit)]

title_lines = wrap(title, 11)
subtitle_lines = wrap(subtitle, 16) if subtitle else []
line_gap = 14
title_boxes = [draw.textbbox((0, 0), line, font=title_font) for line in title_lines]
subtitle_boxes = [draw.textbbox((0, 0), line, font=subtitle_font) for line in subtitle_lines]
title_height = sum(b[3] - b[1] for b in title_boxes) + line_gap * max(0, len(title_lines)-1)
subtitle_height = sum(b[3] - b[1] for b in subtitle_boxes) + 8 * max(0, len(subtitle_lines)-1)
total_height = title_height + (34 if subtitle_lines else 0) + subtitle_height
y = (height - total_height) / 2
for line, box in zip(title_lines, title_boxes):
    tw = box[2] - box[0]
    draw.text(((width - tw) / 2, y), line, font=title_font, fill=(255, 255, 255))
    y += (box[3] - box[1]) + line_gap
if subtitle_lines:
    y += 20
    for line, box in zip(subtitle_lines, subtitle_boxes):
        tw = box[2] - box[0]
        draw.text(((width - tw) / 2, y), line, font=subtitle_font, fill=(210, 218, 224))
        y += (box[3] - box[1]) + 8
image.save(payload["file"])
`;
  const result = spawnSync("python3", ["-c", script], {
    input: payload,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
  });
  if (result.status !== 0) {
    throw new Error(`card png failed: ${result.stderr || result.error || `exit ${result.status}`}`);
  }
}

function createCoverTitlePng(file, coverImage, title) {
  const payload = JSON.stringify({ file, coverImage, width, height, title });
  const script = String.raw`
import json
import sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

payload = json.loads(sys.stdin.read())
width = int(payload["width"])
height = int(payload["height"])
title = payload["title"]
cover_image = payload["coverImage"]
font_paths = [
    "/System/Library/Fonts/STHeiti Medium.ttc",
    "/Library/Fonts/Arial Unicode.ttf",
]
def load_font(size):
    for font_path in font_paths:
        try:
            return ImageFont.truetype(font_path, size)
        except Exception:
            pass
    return ImageFont.load_default()

title_font = load_font(44)
base = Image.open(cover_image).convert("RGB")
bg = base.copy()
bg.thumbnail((width * 2, height * 2), Image.Resampling.LANCZOS)
scale = max(width / bg.width, height / bg.height)
bg = bg.resize((int(bg.width * scale), int(bg.height * scale)), Image.Resampling.LANCZOS)
left = (bg.width - width) // 2
top = (bg.height - height) // 2
bg = bg.crop((left, top, left + width, top + height)).filter(ImageFilter.GaussianBlur(12))
overlay = Image.new("RGBA", (width, height), (0, 0, 0, 55))
image = Image.alpha_composite(bg.convert("RGBA"), overlay)

fg = base.copy()
fg.thumbnail((width, height), Image.Resampling.LANCZOS)
x = (width - fg.width) // 2
y = (height - fg.height) // 2
image.alpha_composite(fg.convert("RGBA"), (x, y))

draw = ImageDraw.Draw(image)
def wrap(text, limit):
    chars = list(text)
    return ["".join(chars[i:i+limit]) for i in range(0, len(chars), limit)]

lines = wrap(title, 11)
line_gap = 14
boxes = [draw.textbbox((0, 0), line, font=title_font, stroke_width=3) for line in lines]
block_height = sum(b[3] - b[1] for b in boxes) + line_gap * max(0, len(lines)-1)
padding_x = 38
padding_y = 26
panel_top = height - block_height - padding_y * 2 - 76
panel_bottom = height - 44
try:
    draw.rounded_rectangle((28, panel_top, width - 28, panel_bottom), radius=20, fill=(0, 0, 0, 145))
except Exception:
    draw.rectangle((28, panel_top, width - 28, panel_bottom), fill=(0, 0, 0, 145))

text_y = panel_top + padding_y
for line, box in zip(lines, boxes):
    text_width = box[2] - box[0]
    draw.text(((width - text_width) / 2, text_y), line, font=title_font, fill=(255, 255, 255, 255), stroke_width=3, stroke_fill=(0, 0, 0, 220))
    text_y += (box[3] - box[1]) + line_gap

image.convert("RGB").save(payload["file"])
`;
  const result = spawnSync("python3", ["-c", script], {
    input: payload,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
  });
  if (result.status !== 0) {
    throw new Error(`cover title png failed: ${result.stderr || result.error || `exit ${result.status}`}`);
  }
}

function createContactSheet(videoFile, outputFile, duration) {
  const frameDir = path.join(path.dirname(outputFile), "contact_frames");
  fs.rmSync(frameDir, { recursive: true, force: true });
  fs.mkdirSync(frameDir, { recursive: true });
  const points = [0, duration * 0.25, duration * 0.5, duration * 0.75, Math.max(0, duration - 0.5)];
  points.forEach((point, i) => {
    run("ffmpeg", [
      "-hide_banner", "-loglevel", "error", "-y",
      "-ss", point.toFixed(2),
      "-i", videoFile,
      "-frames:v", "1",
      path.join(frameDir, `frame_${String(i + 1).padStart(2, "0")}.jpg`),
    ]);
  });
  run("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y",
    "-pattern_type", "glob",
    "-i", path.join(frameDir, "*.jpg"),
    "-vf", "scale=180:320,tile=5x1:margin=8:padding=4:color=white",
    "-frames:v", "1",
    outputFile,
  ]);
}

function readAudioTags(file) {
  try {
    const out = run("ffprobe", [
      "-v", "error",
      "-show_entries", "format_tags=title,artist,comment,copyright",
      "-of", "json",
      file,
    ], { capture: true });
    return JSON.parse(out).format?.tags || null;
  } catch {
    return null;
  }
}

function readMusicMetadata(story, bgmFile) {
  if (story.bgm_info && typeof story.bgm_info === "object") return story.bgm_info;
  const metadataFile = story.bgm_metadata ? path.resolve(story.bgm_metadata) : "";
  if (metadataFile && fs.existsSync(metadataFile)) {
    try {
      return JSON.parse(fs.readFileSync(metadataFile, "utf8"));
    } catch {
      return null;
    }
  }
  const tags = readAudioTags(bgmFile);
  if (tags) {
    return {
      name: tags.title,
      artist: tags.artist,
      license: tags.copyright,
      source: tags.comment,
    };
  }
  return null;
}

function readJamendoSelection(story, bgmFile) {
  const metadata = readMusicMetadata(story, bgmFile);
  if (metadata) return metadata;
  const selectionFiles = [
    path.join(path.dirname(bgmFile), "music_selection.json"),
    path.join(path.dirname(bgmFile), "jamendo_selection.json"),
  ];
  const selectionFile = selectionFiles.find((file) => fs.existsSync(file));
  if (!selectionFile) return null;
  try {
    return JSON.parse(fs.readFileSync(selectionFile, "utf8"));
  } catch {
    return null;
  }
}

function writeProductionNotes(file, storyMeta, finalVideo, contactSheet, duration, storyVoice, bgmFile) {
  const jamendo = readJamendoSelection(storyMeta.story || {}, bgmFile);
  const musicLines = jamendo
    ? [
        `- BGM: ${jamendo.name || jamendo.title || "unknown track"}`,
        `- Artist: ${jamendo.artist || jamendo.artist_name || "unknown artist"}`,
        `- Jamendo track id: ${jamendo.id || "unknown"}`,
        `- Source audio: ${jamendo.audio || jamendo.source || bgmFile}`,
        `- License: ${jamendo.license || jamendo.license_ccurl || "unknown"}`,
        `- Selection mode: ${jamendo.mode || "metadata"}`,
        `- Music tone/query: ${jamendo.profile?.tone || "unknown"} / ${jamendo.profile?.query || "unknown"}`,
        `- Selection reason: ${jamendo.profile?.reason || "metadata only"}`,
        `- Search tags: ${Array.isArray(jamendo.search_tags) ? jamendo.search_tags.join(", ") : "unknown"}`,
      ]
    : [
        `- BGM file: ${bgmFile}`,
        "- Jamendo metadata: unavailable",
      ];
  fs.writeFileSync(file, [
    `# ${storyMeta.title}`,
    "",
    "- Artifact type: static production MP4",
    `- Presentation profile: ${presentationProfile || "default"}`,
    `- Output: ${finalVideo}`,
    `- Contact sheet: ${contactSheet}`,
    `- Duration: ${duration.toFixed(3)} seconds`,
    `- Video: ${width}x${height}, ${fps} fps, H.264 yuv420p, ${videoBitrate}`,
    `- Audio: xAI OAuth voice (${storyVoice}) + BGM, AAC ${audioBitrate}`,
    `- BGM mix volume: ${bgmVolume}`,
    "- Subtitle/voice source: cue-driven narration segments generated from narration.txt",
    "- Content audit: narration_clean_audit.json + subtitle_content_audit.json",
    "- Motion: subtle per-still Ken Burns plan recorded in motion_plan.tsv",
    "",
    "## Music",
    "",
    ...musicLines,
    "",
  ].join("\n"));
}

async function buildStory(story) {
  const title = story.title || path.basename(story.text, path.extname(story.text));
  const slug = story.slug || slugify(title);
  const outDir = path.join(outputRoot, slug);
  const artifactDirName = production ? "final" : "review";
  const artifactDir = path.join(outDir, artifactDirName);
  const filenameSuffix = production ? "static-xai-voice-v1" : "static-review-low-540p";
  const clipsDir = path.join(outDir, "clips");
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(artifactDir, { recursive: true });
  fs.mkdirSync(clipsDir, { recursive: true });
  const storyVoice = selectVoice(story, outDir);
  const titleCardPosition = titleCardPositionFor(story);
  const effectiveIntroDuration = titleCardPosition === "intro" ? introDuration : 0;
  const effectiveOutroDuration = outroDuration;
  const loopFriendly = titleCardPosition === "end";
  const effectiveFinalFade = loopFriendly ? 0 : finalFade;

  const finalVideo = path.join(artifactDir, `${slug}-${filenameSuffix}.mp4`);
  if (skipExisting && fs.existsSync(finalVideo) && fs.statSync(finalVideo).size > 0) {
    console.error(`skip existing: ${title}`);
    return { title, slug, status: "skipped", output: finalVideo };
  }

  const raw = readText(path.resolve(story.text));
  const cleanedBody = cleanText(raw);
  const narrationClean = stripLeadingTitleFromNarration(cleanedBody, title);
  const body = narrationClean.text;
  const narrationCleanAuditFile = path.join(outDir, "narration_clean_audit.json");
  fs.writeFileSync(narrationCleanAuditFile, `${JSON.stringify({
    status: "pass",
    generated_at: new Date().toISOString(),
    title,
    input_chars: countChars(cleanedBody),
    output_chars: countChars(body),
    title_removals: narrationClean.removals,
    first_120_chars: body.slice(0, 120),
  }, null, 2)}\n`);
  const storyBgm = selectBgm(story, body, outDir);
  const storyBgmPath = storyBgm.path;
  if (musicOnly) {
    return {
      title,
      slug,
      profile,
      status: "music-selected",
      presentation_profile: presentationProfile || null,
      title_card_position: titleCardPosition,
      bgm: storyBgmPath,
      music_selection: storyBgm.selection || null,
    };
  }
  const images = findImages(story);
  const coverImage = path.resolve(story.cover_image || images[0]);
  const cuePlan = buildCuePlan(raw, body, images, story);
  const textSegments = cuePlan.textSegments;
  const selectedImages = cuePlan.selectedImages;
  const subtitleContentAudit = analyzeSubtitleContent({
    title,
    textSegments,
    titleRemovals: narrationClean.removals,
    selectedImages,
  });
  const subtitleContentAuditFile = path.join(outDir, "subtitle_content_audit.json");
  fs.writeFileSync(subtitleContentAuditFile, `${JSON.stringify(subtitleContentAudit, null, 2)}\n`);
  const strictSubtitleAudit = story.strict_subtitle_audit ?? manifest.strict_subtitle_audit ?? production;
  if (strictSubtitleAudit && subtitleContentAudit.status !== "pass") {
    throw new Error(`subtitle content audit failed for ${title}: ${subtitleContentAudit.issues.map((issue) => issue.code).join(", ")}`);
  }
  const narration = textSegments.join("\n\n");
  const narrationFile = path.join(outDir, "narration.txt");
  fs.writeFileSync(narrationFile, `${narration}\n`);

  const voiceFile = path.join(outDir, `narration_xai_${storyVoice}.mp3`);
  const voiceDir = path.join(outDir, "voice_segments");
  fs.mkdirSync(voiceDir, { recursive: true });
  const segmentVoiceFiles = textSegments.map((text, i) =>
    path.join(voiceDir, `voice_${String(i + 1).padStart(3, "0")}_${storyVoice}.mp3`)
  );
  const allSegmentVoicesMatch = textSegments.every((text, i) => existingVoiceMatches(segmentVoiceFiles[i], text));
  if (!(skipExisting && fs.existsSync(voiceFile) && fs.statSync(voiceFile).size > 0 && allSegmentVoicesMatch)) {
    textSegments.forEach((text, i) => {
      if (!(skipExisting && existingVoiceMatches(segmentVoiceFiles[i], text))) {
        synthesizeSegmentVoice(text, segmentVoiceFiles[i], storyVoice);
      }
    });
    concatAudio(segmentVoiceFiles, voiceFile, voiceDir);
  }

  const segmentDurations = textSegments.map((_, i) => {
    return ffprobeDuration(segmentVoiceFiles[i]);
  });
  const voiceDuration = segmentDurations.reduce((sum, duration) => sum + duration, 0);
  const contentDuration = voiceDuration + tailHold;
  const totalDuration = effectiveIntroDuration + contentDuration + effectiveOutroDuration;
  let cursor = effectiveIntroDuration;
  const segments = textSegments.map((text, i) => {
    const speechDuration = segmentDurations[i];
    const duration = i === textSegments.length - 1 ? speechDuration + tailHold : speechDuration;
    const start = cursor;
    const end = start + duration;
    const subtitleEnd = start + speechDuration;
    cursor = end;
    return {
      index: i + 1,
      image: selectedImages[i],
      text,
      start,
      end,
      duration: end - start,
      subtitleStart: start,
      subtitleEnd,
      speechDuration,
    };
  });
  if (segments.length > 0) {
    const contentEnd = effectiveIntroDuration + contentDuration;
    segments[segments.length - 1].end = contentEnd;
    segments[segments.length - 1].duration = contentEnd - segments[segments.length - 1].start;
  }
  assignMotionPlans(segments);

  const scriptTsv = path.join(outDir, "script.tsv");
  fs.writeFileSync(scriptTsv, [
    "scene\tstart\tend\timage\tmotion\tmotion_offset\tmotion_group_duration\tnarration",
    ...segments.map((segment) => [
      segment.index,
      segment.start.toFixed(3),
      segment.end.toFixed(3),
      segment.image,
      segment.motion?.mode || "none",
      (segment.motion?.offset || 0).toFixed(3),
      (segment.motion?.groupDuration || segment.duration).toFixed(3),
      segment.text.replace(/\s+/g, " "),
    ].join("\t")),
  ].join("\n") + "\n");
  const motionPlanTsv = path.join(outDir, "motion_plan.tsv");
  fs.writeFileSync(motionPlanTsv, [
    "scene\timage\tmotion\tmotion_offset\tmotion_group_duration\tduration",
    ...segments.map((segment) => [
      segment.index,
      segment.image,
      segment.motion?.mode || "none",
      (segment.motion?.offset || 0).toFixed(3),
      (segment.motion?.groupDuration || segment.duration).toFixed(3),
      segment.duration.toFixed(3),
    ].join("\t")),
  ].join("\n") + "\n");

  const assFile = path.join(outDir, "subtitles.ass");
  writeASS(assFile, segments);

  const clipList = path.join(outDir, "clips.ffconcat");
  const subtitlePngDir = path.join(outDir, "subtitle_pngs");
  const cardsDir = path.join(outDir, "cards");
  fs.mkdirSync(subtitlePngDir, { recursive: true });
  fs.mkdirSync(cardsDir, { recursive: true });
  const subtitlePngs = segments.map((segment) => {
    const subtitlePng = path.join(subtitlePngDir, `subtitle_${String(segment.index).padStart(3, "0")}.png`);
    createSubtitlePng(subtitlePng, segment.text);
    return subtitlePng;
  });
  const concatLines = ["ffconcat version 1.0"];
  if (titleCardPosition === "intro" && effectiveIntroDuration > 0) {
    const titlePng = path.join(cardsDir, "title.png");
    const titleClip = path.join(clipsDir, "title.mp4");
    createCoverTitlePng(titlePng, coverImage, title);
    run("ffmpeg", [
      "-hide_banner", "-loglevel", "error", "-y",
      "-loop", "1",
      "-t", effectiveIntroDuration.toFixed(3),
      "-i", titlePng,
      "-filter_complex", cardFilterComplex(effectiveIntroDuration, 0.25, Math.min(0.35, effectiveIntroDuration / 2)),
      "-map", "[v]",
      "-an",
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", production ? "20" : "24",
      "-pix_fmt", "yuv420p",
      "-r", String(fps),
      titleClip,
    ]);
    concatLines.push(`file '${quoteConcatPath(titleClip)}'`);
  }
  const imageGroups = buildImageGroups(segments);
  for (const group of imageGroups) {
    const clipFile = path.join(clipsDir, `image_group_${String(group.index).padStart(3, "0")}.mp4`);
    const prev = imageGroups[group.index - 2];
    const next = imageGroups[group.index];
    const fadeIn = transitionDuration > 0 && !(loopFriendly && !prev)
      ? Math.min(transitionDuration, group.duration / 3)
      : 0;
    const fadeOut = transitionDuration > 0 && !(loopFriendly && !next)
      ? Math.min(transitionDuration, group.duration / 3)
      : 0;
    run("ffmpeg", [
      "-hide_banner", "-loglevel", "error", "-y",
      "-loop", "1",
      "-t", group.duration.toFixed(3),
      "-i", group.image,
      "-filter_complex", imageMotionFilterComplex(group.duration, fadeIn, fadeOut, group.motion),
      "-map", "[v]",
      "-an",
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", production ? "20" : "24",
      "-pix_fmt", "yuv420p",
      "-r", String(fps),
      clipFile,
    ]);
    concatLines.push(`file '${quoteConcatPath(clipFile)}'`);
  }
  if (effectiveOutroDuration > 0) {
    const endPng = path.join(cardsDir, "end.png");
    const endClip = path.join(clipsDir, "end.mp4");
    if (titleCardPosition === "end") {
      createCoverTitlePng(endPng, coverImage, title);
    } else {
      createCardPng(endPng, title, "感謝觀看");
    }
    run("ffmpeg", [
      "-hide_banner", "-loglevel", "error", "-y",
      "-loop", "1",
      "-t", effectiveOutroDuration.toFixed(3),
      "-i", endPng,
      "-filter_complex", cardFilterComplex(effectiveOutroDuration, Math.min(0.35, effectiveOutroDuration / 2), 0),
      "-map", "[v]",
      "-an",
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", production ? "20" : "24",
      "-pix_fmt", "yuv420p",
      "-r", String(fps),
      endClip,
    ]);
    concatLines.push(`file '${quoteConcatPath(endClip)}'`);
  }
  fs.writeFileSync(clipList, `${concatLines.join("\n")}\n`);

  const silentVideo = path.join(outDir, "timeline_static_silent.mp4");
  run("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y",
    "-f", "concat",
    "-safe", "0",
    "-i", clipList,
    "-c", "copy",
    "-movflags", "+faststart",
    silentVideo,
  ]);

  const fadeStart = Math.max(0, totalDuration - effectiveFinalFade);
  const voiceDelayMs = Math.max(0, Math.round(effectiveIntroDuration * 1000));
  const subtitleInputArgs = subtitlePngs.flatMap((file) => ["-loop", "1", "-i", file]);
  let subtitleOverlayFilter = "[0:v]null[vsub0];";
  segments.forEach((segment, index) => {
    const inputIndex = 3 + index;
    const inLabel = `vsub${index}`;
    const outLabel = `vsub${index + 1}`;
    const start = Math.max(0, (segment.subtitleStart ?? segment.start) - 0.22);
    const end = (segment.subtitleEnd ?? segment.end) + 0.1;
    subtitleOverlayFilter += `[${inLabel}][${inputIndex}:v]overlay=0:0:enable='between(t\\,${start.toFixed(3)}\\,${end.toFixed(3)})':shortest=0[${outLabel}];`;
  });
  const subtitleOutputLabel = `vsub${segments.length}`;
  const videoFadeFilter = effectiveFinalFade > 0
    ? `${subtitleOverlayFilter}[${subtitleOutputLabel}]fade=t=out:st=${fadeStart.toFixed(3)}:d=${effectiveFinalFade.toFixed(3)}[v];`
    : `${subtitleOverlayFilter}[${subtitleOutputLabel}]null[v];`;
  const bgmFadeFilter = effectiveFinalFade > 0
    ? `[2:a]volume=${bgmVolume},atrim=0:${totalDuration.toFixed(3)},afade=t=out:st=${fadeStart.toFixed(3)}:d=${effectiveFinalFade.toFixed(3)}[bgm];`
    : `[2:a]volume=${bgmVolume},atrim=0:${totalDuration.toFixed(3)}[bgm];`;
  run("ffmpeg", [
    "-hide_banner", "-y",
    "-i", silentVideo,
    "-i", voiceFile,
    "-stream_loop", "-1",
    "-i", storyBgmPath,
    ...subtitleInputArgs,
    "-filter_complex",
    videoFadeFilter +
      `[1:a]adelay=${voiceDelayMs}:all=1,volume=1.0[voice];` +
      bgmFadeFilter +
      `[voice][bgm]amix=inputs=2:duration=longest:dropout_transition=0[a]`,
    "-map", "[v]",
    "-map", "[a]",
    "-t", totalDuration.toFixed(3),
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-profile:v", "main",
    "-level", "3.1",
    "-pix_fmt", "yuv420p",
    "-b:v", videoBitrate,
    "-maxrate", videoMaxrate,
    "-bufsize", videoBufsize,
    "-c:a", "aac",
    "-b:a", audioBitrate,
    "-ac", "2",
    "-movflags", "+faststart",
    finalVideo,
  ]);

  const probeFile = path.join(outDir, `ffprobe_${profile}.json`);
  const probe = run("ffprobe", [
    "-v", "error",
    "-show_entries", "format=duration,size,bit_rate",
    "-show_streams",
    "-of", "json",
    finalVideo,
  ], { capture: true });
  fs.writeFileSync(probeFile, probe);
  const contactSheet = path.join(artifactDir, `${slug}-${filenameSuffix}-contact.jpg`);
  createContactSheet(finalVideo, contactSheet, totalDuration);
  if (production) {
    writeProductionNotes(path.join(outDir, "production_notes.md"), { title, slug, story }, finalVideo, contactSheet, totalDuration, storyVoice, storyBgmPath);
  }

  return {
    title,
    slug,
    profile,
    status: "ok",
    presentation_profile: presentationProfile || null,
    output: finalVideo,
    contact_sheet: contactSheet,
    narration: narrationFile,
    script: scriptTsv,
    motion_plan: motionPlanTsv,
    narration_clean_audit: narrationCleanAuditFile,
    subtitle_content_audit: subtitleContentAuditFile,
    subtitles: assFile,
    voice: voiceFile,
    voice_id: storyVoice,
    bgm: storyBgmPath,
    music_selection: storyBgm.selection || null,
    title_card_position: titleCardPosition,
    loop_friendly: loopFriendly,
    image_mapping_mode: cuePlan.mappingMode,
    page_count: cuePlan.pageCount,
    content_image_offset: cuePlan.contentImageOffset,
    image_mapping_warning: cuePlan.warning || "",
    cover_image: coverImage,
    duration: totalDuration,
    scenes: segments.length,
  };
}

(async () => {
  fs.mkdirSync(outputRoot, { recursive: true });
  const results = [];
  for (const story of stories) {
    console.error(`building: ${story.title || story.text}`);
    results.push(await buildStory(story));
  }
  const summary = { output_root: outputRoot, generated_at: new Date().toISOString(), results };
  const summaryName = musicOnly ? "music_selection_summary.json" : "batch_summary.json";
  fs.writeFileSync(path.join(outputRoot, summaryName), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify(summary, null, 2));
})().catch((err) => {
  console.error(err.stack || err.message || String(err));
  process.exit(1);
});
