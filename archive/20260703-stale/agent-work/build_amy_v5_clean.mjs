import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const root = '/Users/baochen10luo/PaultoDo/agents/stagenthand';
const out = join(root, 'outputs/memory-ark-phase02-static-v1/memoryark-amy-rose-dance/hyperframes-final-jiangzicui-style-v5-duration');
const oldDir = join(out, 'voice_segments');
const voiceDir = join(out, 'voice_segments_clean');
const voice = 'ara';
const target = [150, 180];
const pauseSeconds = 0;

const imageBase = '/Users/baochen10luo/PaultoDo/apps/unylearn/memoryArk/phase-02/stories/吳慧美AMI';
const images = Array.from({ length: 11 }, (_, i) => join(imageBase, `艾米的玫瑰舞步_${i + 1}.png`));

const cues = [
  [1, '清晨的陽光灑進窗台，艾米伴著輕快旋律起床。'],
  [1, '她推開窗，深深吸一口新鮮空氣，雙腳自然踏出節奏。'],
  [1, '對她來說，每一天都是一場新的舞蹈；'],
  [1, '只要心中有音樂，平凡日子也能發亮。'],
  [2, '她最愛社區的舞蹈教室。'],
  [2, '經典西洋情歌響起時，艾米閉上眼旋轉、滑步，像走進電影裡。'],
  [2, '她的舞姿不只展現技巧，也帶著溫暖而堅定的力量。'],
  [2, '身邊的人都感受到她對生活的熱愛。'],
  [3, '除了跳舞，艾米還有一雙靈巧的手。'],
  [3, '夜深人靜時，她把絲緞、蕾絲和珠飾鋪在桌上。'],
  [3, '她低頭專注地穿針引線。'],
  [4, '柔軟緞帶一層層摺起來，在她手中變成不會凋謝的玫瑰花飾。'],
  [4, '她想著舞團朋友戴上花飾時的笑臉，手上的動作也變得更輕快。'],
  [4, '排練室角落，新加入的露美低著頭，撥弄著舞鞋緞帶。'],
  [4, '她擔心自己跟不上節奏。'],
  [5, '艾米看見了，帶著微笑坐到她身邊，輕聲安慰露美。'],
  [5, '她說：「別擔心，露美，音樂會告訴妳該怎麼做。」'],
  [6, '艾米牽起露美的手，耐心教她放鬆肩膀、踏出第一步。'],
  [6, '她一邊哼著旋律，一邊示範最基礎的舞步。'],
  [6, '露美的臉慢慢亮起來，也開始相信自己可以站上舞台。'],
  [6, '表演那天，後台充滿緊張氣氛，大家都在做最後準備。'],
  [7, '艾米拿出親手做的玫瑰花飾，別在露美的頭髮上。'],
  [7, '小小的禮物像一道鼓勵，讓露美露出笑容。'],
  [7, '大家的心也安定下來。'],
  [8, '舞台燈光亮起，艾米與舞團優雅步入中央。'],
  [8, '旋轉、跳躍、微笑，每個動作都散發著她熱愛生命的氣息。'],
  [8, '手工配件在燈光下閃耀，也映出她願意服務他人的心。'],
  [8, '那一刻，艾米感覺自己與音樂融為一體。'],
  [9, '掌聲響起後，露美在後台抱住艾米。'],
  [9, '她開心地說：「艾米姐姐，謝謝妳，我做到了！」'],
  [9, '艾米笑了。'],
  [10, '她明白，舞蹈不只是自己的表演。'],
  [10, '舞蹈也是把快樂與勇氣傳給別人的方式。'],
  [10, '回到家，艾米看著鏡中燦爛的自己。'],
  [10, '透過舞蹈，她表達力量；'],
  [11, '透過縫紉，她傳遞溫暖。'],
  [11, '只要保持積極，也願意為人服務。'],
  [11, '生活本身就是一場最動人的舞蹈。'],
];

function run(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, {
    cwd: root,
    encoding: 'utf8',
    stdio: opts.stdio ?? 'pipe',
  });
  if (result.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} failed\n${result.stdout}\n${result.stderr}`);
  }
  return result.stdout;
}

function ffprobeDuration(file) {
  const text = execFileSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    file,
  ], { encoding: 'utf8' }).trim();
  return Number(text);
}

function safeName(i) {
  return `voice_${String(i + 1).padStart(3, '0')}_${voice}.mp3`;
}

function buildOldCache() {
  const byText = new Map();
  for (const dir of [oldDir, voiceDir]) {
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.mp3.txt')) continue;
      const txtPath = join(dir, file);
      const mp3Path = join(dir, file.replace(/\.txt$/, ''));
      if (!existsSync(mp3Path)) continue;
      const text = readFileSync(txtPath, 'utf8').trim();
      if (text) byText.set(text, mp3Path);
    }
  }
  return byText;
}

const oldCache = buildOldCache();
rmSync(voiceDir, { recursive: true, force: true });
mkdirSync(voiceDir, { recursive: true });

const concatList = [];

for (let i = 0; i < cues.length; i += 1) {
  const text = cues[i][1];
  const mp3Path = join(voiceDir, safeName(i));
  const txtPath = `${mp3Path}.txt`;
  const cached = oldCache.get(text);
  if (cached) {
    copyFileSync(cached, mp3Path);
    console.log(`reuse ${i + 1}/${cues.length}: ${text}`);
  } else {
    console.log(`tts ${i + 1}/${cues.length}: ${text}`);
    run('./shand', [
      'xai', 'voice', 'probe',
      '--voice', voice,
      '--language', 'zh',
      '--codec', 'mp3',
      '--text', text,
      '--output', mp3Path,
    ], { stdio: 'inherit' });
  }
  writeFileSync(txtPath, text);
  concatList.push(`file '${mp3Path.replaceAll("'", "'\\''")}'`);
}

const concatFile = join(out, 'voice_segments_clean.txt');
writeFileSync(concatFile, `${concatList.join('\n')}\n`);
const narrationMp3 = join(out, `narration_xai_${voice}_v5_clean.mp3`);
run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', concatFile, '-c', 'copy', narrationMp3]);

const motionCycle = ['zoom_in', 'zoom_out', 'pan_up', 'pan_right', 'pan_left'];
const rows = [];
let t = 0;
for (let i = 0; i < cues.length; i += 1) {
  const [imageNo, text] = cues[i];
  const file = join(voiceDir, safeName(i));
  const dur = ffprobeDuration(file);
  const start = t;
  const end = start + dur + pauseSeconds;
  const motion = motionCycle[(imageNo - 1) % motionCycle.length];
  rows.push({
    scene: i + 1,
    start,
    end,
    image: images[imageNo - 1],
    imageNo,
    motion,
    narration: text,
  });
  t = end;
}

const groupDurations = new Map();
for (const row of rows) {
  groupDurations.set(row.image, (groupDurations.get(row.image) ?? 0) + (row.end - row.start));
}

let currentImage = '';
let offset = 0;
const script = ['scene\tstart\tend\timage\tmotion\tmotion_offset\tmotion_group_duration\tnarration'];
for (const row of rows) {
  if (row.image !== currentImage) {
    currentImage = row.image;
    offset = 0;
  }
  const groupDuration = groupDurations.get(row.image);
  script.push([
    row.scene,
    row.start.toFixed(3),
    row.end.toFixed(3),
    row.image,
    row.motion,
    offset.toFixed(3),
    groupDuration.toFixed(3),
    row.narration,
  ].join('\t'));
  offset += row.end - row.start;
}
writeFileSync(join(out, 'script_v5_clean.tsv'), `${script.join('\n')}\n`);

const motion = ['image\tmotion\tmotion_group_duration'];
for (const [image, dur] of groupDurations.entries()) {
  const imageNo = Number(basename(image).match(/_(\d+)\.png$/)?.[1] ?? 1);
  motion.push([image, motionCycle[(imageNo - 1) % motionCycle.length], dur.toFixed(3)].join('\t'));
}
writeFileSync(join(out, 'motion_plan_v5_clean.tsv'), `${motion.join('\n')}\n`);

const voiceSeconds = ffprobeDuration(narrationMp3);
const totalSeconds = rows.at(-1).end;
const gate = {
  target_seconds: target,
  narration_chars: cues.reduce((sum, cue) => sum + cue[1].length, 0),
  cue_count: cues.length,
  voice_seconds: Number(voiceSeconds.toFixed(3)),
  total_seconds: Number(totalSeconds.toFixed(3)),
  voice_id: voice,
  status: totalSeconds >= target[0] && totalSeconds <= target[1] ? 'pass' : 'fail',
};
writeFileSync(join(out, 'duration_gate_v5_clean.json'), `${JSON.stringify(gate, null, 2)}\n`);
console.log(JSON.stringify(gate, null, 2));
