import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = '/Users/baochen10luo/PaultoDo/agents/stagenthand';
const outRoot = join(root, 'outputs/memoryark-copyright-bgm-remix-20260624');

const tracks = {
  eyesOfFaith: {
    file: join(root, 'outputs/memory-ark-phase01-static-v1/memoryark-phase01-mengjuan/copyright-fix-20260623/jamendo_974305_eyes-of-faith.mp3'),
    meta: join(root, 'outputs/memory-ark-phase01-static-v1/memoryark-phase01-mengjuan/copyright-fix-20260623/jamendo_974305.json'),
  },
  todoVaBien: {
    file: join(root, 'outputs/memory-ark-phase01-static-v1/memoryark-phase01-peng-yuting/music/jamendo_1235608.mp3'),
    meta: join(root, 'outputs/memory-ark-phase01-static-v1/memoryark-phase01-peng-yuting/music/music_selection.json'),
  },
  monoMultiModal: {
    file: join(root, 'outputs/memory-ark-phase01-static-v1/memoryark-phase01-joan/music/jamendo_1334705.mp3'),
    meta: join(root, 'outputs/memory-ark-phase01-static-v1/memoryark-phase01-joan/music/music_selection.json'),
  },
};

const jobs = [
  {
    slug: 'memoryark-phase01-jia-xiaoling',
    title: '城市之魂與曠野之歌：筱玲的黃石深度紀行｜記憶方舟AI生命光影',
    source: join(root, 'outputs/memory-ark-phase01-static-v1/memoryark-phase01-jia-xiaoling/hyperframes-final-v5-titlecard/memoryark-phase01-jia-xiaoling-static-v5-titlecard.mp4'),
    voice: join(root, 'outputs/memory-ark-phase01-static-v1/memoryark-phase01-jia-xiaoling/hyperframes-final-v5-titlecard/hyperframes/assets/audio/audio_001.mp3'),
    bgm: tracks.todoVaBien,
    bgmVolume: 0.28,
  },
  {
    slug: 'memoryark-phase01-gu-shimu',
    title: '不虛此生｜顧師母的故事｜記憶方舟AI生命光影',
    source: join(root, 'outputs/memory-ark-phase01-static-v1/memoryark-phase01-gu-shimu/hyperframes-final-v5-titlecard/memoryark-phase01-gu-shimu-static-v5-titlecard.mp4'),
    voice: join(root, 'outputs/memory-ark-phase01-static-v1/memoryark-phase01-gu-shimu/hyperframes-final-v5-titlecard/hyperframes/assets/audio/audio_001.mp3'),
    bgm: tracks.eyesOfFaith,
    bgmVolume: 0.28,
  },
  {
    slug: 'memoryark-grace-ai-spectrum',
    title: '恩典的光譜：當信念遇見人工智慧｜記憶方舟AI生命光影',
    source: join(root, 'outputs/memory-ark-phase02-static-v1/memoryark-grace-ai-spectrum/hyperframes-final-v5-titlecard/memoryark-grace-ai-spectrum-static-v5-titlecard.mp4'),
    voice: join(root, 'outputs/memory-ark-phase02-static-v1/memoryark-grace-ai-spectrum/hyperframes-final-v5-titlecard/hyperframes/assets/audio/audio_001.mp3'),
    bgm: tracks.eyesOfFaith,
    bgmVolume: 0.28,
  },
  {
    slug: 'memoryark-lost-oasis-promise',
    title: '勇者小智與森林神的約定：守護失落的綠洲｜記憶方舟AI生命光影',
    source: join(root, 'outputs/memory-ark-phase02-static-v1/memoryark-lost-oasis-promise/hyperframes-final-v5-titlecard/memoryark-lost-oasis-promise-static-v5-titlecard.mp4'),
    voice: join(root, 'outputs/memory-ark-phase02-static-v1/memoryark-lost-oasis-promise/hyperframes-final-v5-titlecard/hyperframes/assets/audio/audio_001.mp3'),
    bgm: tracks.monoMultiModal,
    bgmVolume: 0.28,
  },
];

function run(cmd, args) {
  const result = spawnSync(cmd, args, { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`${cmd} failed\n${result.stderr || result.stdout}`);
  }
  return result.stdout.trim();
}

function duration(path) {
  return Number(run('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    path,
  ]));
}

function trackMeta(track) {
  const data = JSON.parse(readFileSync(track.meta, 'utf8'));
  return {
    id: data.id,
    title: data.title || data.name,
    artist: data.artist_name || data.artist,
    license: data.license_ccurl || data.license,
    content_id_free: data.content_id_free === true,
    source_metadata: track.meta,
  };
}

mkdirSync(outRoot, { recursive: true });

const manifest = [];
for (const job of jobs) {
  const dir = join(outRoot, job.slug);
  mkdirSync(dir, { recursive: true });

  const bgmCopy = join(dir, basename(job.bgm.file));
  copyFileSync(job.bgm.file, bgmCopy);

  const output = join(dir, `${job.slug}-static-v5-titlecard-bgm-remix.mp4`);
  const total = duration(job.source);
  run('ffmpeg', [
    '-y',
    '-i', job.source,
    '-i', job.voice,
    '-stream_loop', '-1',
    '-i', bgmCopy,
    '-filter_complex',
    `[1:a]volume=1.0,atrim=0:${total.toFixed(3)},asetpts=PTS-STARTPTS[voice];` +
      `[2:a]volume=${job.bgmVolume},atrim=0:${total.toFixed(3)},asetpts=PTS-STARTPTS[bgm];` +
      `[voice][bgm]amix=inputs=2:duration=longest:dropout_transition=2,atrim=0:${total.toFixed(3)}[a]`,
    '-map', '0:v:0',
    '-map', '[a]',
    '-c:v', 'copy',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-movflags', '+faststart',
    output,
  ]);

  const outputDuration = duration(output);
  const meta = {
    slug: job.slug,
    title: job.title,
    source_video: job.source,
    source_voice: job.voice,
    output_video: output,
    duration_seconds: outputDuration,
    bgm_volume: job.bgmVolume,
    replacement_bgm: trackMeta(job.bgm),
    replaced_bgm_reason: 'Replace YouTube Content ID-flagged Jamendo BGM while preserving rendered video and subtitles.',
  };
  writeFileSync(join(dir, 'bgm_remix_metadata.json'), `${JSON.stringify(meta, null, 2)}\n`);
  manifest.push(meta);
}

writeFileSync(join(outRoot, 'manifest.json'), `${JSON.stringify({ created_at: new Date().toISOString(), items: manifest }, null, 2)}\n`);
console.log(JSON.stringify({ outRoot, count: manifest.length, outputs: manifest.map((m) => m.output_video) }, null, 2));
