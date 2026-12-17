import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const outRoot = '/Users/baochen10luo/PaultoDo/agents/stagenthand/outputs/memoryark-copyright-bgm-remix-20260624';
const manifest = JSON.parse(readFileSync(join(outRoot, 'manifest.json'), 'utf8'));

function run(args) {
  const result = spawnSync('ffprobe', args, { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout);
  return result.stdout.trim();
}

const items = manifest.items.map((item) => {
  const streams = JSON.parse(run([
    '-v', 'error',
    '-show_streams',
    '-show_format',
    '-of', 'json',
    item.output_video,
  ]));
  const sourceStreams = JSON.parse(run([
    '-v', 'error',
    '-show_streams',
    '-of', 'json',
    item.source_video,
  ]));
  const video = streams.streams.find((s) => s.codec_type === 'video');
  const audio = streams.streams.find((s) => s.codec_type === 'audio');
  const sourceVideo = sourceStreams.streams.find((s) => s.codec_type === 'video');
  const dimensionsMatch = video && sourceVideo && video.width === sourceVideo.width && video.height === sourceVideo.height;
  return {
    slug: item.slug,
    output_video: item.output_video,
    duration_seconds: Number(streams.format.duration),
    video: video && { codec: video.codec_name, width: video.width, height: video.height, fps: video.r_frame_rate },
    audio: audio && { codec: audio.codec_name, channels: audio.channels, sample_rate: audio.sample_rate },
    ok: Boolean(dimensionsMatch && audio && video.height > video.width),
  };
});

const validation = {
  checked_at: new Date().toISOString(),
  ok: items.every((item) => item.ok),
  count: items.length,
  items,
};

writeFileSync(join(outRoot, 'validation.json'), `${JSON.stringify(validation, null, 2)}\n`);
console.log(JSON.stringify(validation, null, 2));
