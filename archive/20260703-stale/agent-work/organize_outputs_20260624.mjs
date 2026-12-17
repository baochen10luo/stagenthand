import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = '/Users/baochen10luo/PaultoDo/agents/stagenthand/outputs';
const moves = [
  ['memory-ark-static-review-batch', 'archive/20260624-deprecated/memory-ark-static-review-batch'],
  ['memory-ark-static-title-at-end-sample', 'archive/20260624-deprecated/memory-ark-static-title-at-end-sample'],
  ['memory-ark-phase02-i2v-test', 'archive/20260624-deprecated/memory-ark-phase02-i2v-test'],
  ['memory-ark-phase01-v5-titlecard-audit', 'archive/20260624-deprecated/memory-ark-phase01-v5-titlecard-audit'],
  ['memory-ark-phase02-v5-titlecard-audit', 'archive/20260624-deprecated/memory-ark-phase02-v5-titlecard-audit'],
  ['memory-ark-v5-titlecard-audit', 'archive/20260624-deprecated/memory-ark-v5-titlecard-audit'],
  ['angel-wish-age-twist', 'archive/20260624-deprecated/smoke/angel-wish-age-twist'],
  ['angel-wish-age-twist-v2', 'archive/20260624-deprecated/smoke/angel-wish-age-twist-v2'],
  ['moose-giraffe-grok-reference', 'archive/20260624-deprecated/smoke/moose-giraffe-grok-reference'],
  ['moose-giraffe-static-hyperframes', 'archive/20260624-deprecated/smoke/moose-giraffe-static-hyperframes'],
  ['moose-giraffe-xai-voice-hyperframes', 'archive/20260624-deprecated/smoke/moose-giraffe-xai-voice-hyperframes'],
  ['default-xai-pipeline-smoke', 'archive/20260624-deprecated/smoke/default-xai-pipeline-smoke'],
  ['live-xai-local-images', 'archive/20260624-deprecated/smoke/live-xai-local-images'],
  ['live-xai-oauth-video-test', 'archive/20260624-deprecated/smoke/live-xai-oauth-video-test'],
  ['live-xai-oauth-video-3shot', 'archive/20260624-deprecated/smoke/live-xai-oauth-video-3shot'],
  ['xai-pipeline', 'archive/20260624-deprecated/smoke/xai-pipeline'],
  ['xai-voice-capability-probe', 'archive/20260624-deprecated/smoke/xai-voice-capability-probe'],
  ['xai-voice-probe', 'archive/20260624-deprecated/smoke/xai-voice-probe'],
  ['live-xai-baseline-render.mp4', 'smoke/live-xai-baseline-render.mp4'],
  ['live-xai-baseline-render-frame.jpg', 'smoke/live-xai-baseline-render-frame.jpg'],
  ['live-xai-outline.json', 'smoke/live-xai-outline.json'],
  ['live-xai-panels.json', 'smoke/live-xai-panels.json'],
  ['live-xai-props.json', 'smoke/live-xai-props.json'],
  ['live-xai-storyboard.json', 'smoke/live-xai-storyboard.json'],
  ['test-run-xai-render.mp4', 'smoke/test-run-xai-render.mp4'],
  ['test-run-xai-render-frame.jpg', 'smoke/test-run-xai-render-frame.jpg'],
  ['test-run-xai-outline.json', 'smoke/test-run-xai-outline.json'],
  ['test-run-xai-panels.json', 'smoke/test-run-xai-panels.json'],
  ['test-run-xai-props.json', 'smoke/test-run-xai-props.json'],
  ['test-run-xai-storyboard.json', 'smoke/test-run-xai-storyboard.json'],
  ['test-run-xai-panels.json', 'smoke/test-run-xai-panels.json'],
  ['xai-oauth-production-smoke.mp4', 'smoke/xai-oauth-production-smoke.mp4'],
  ['xai-oauth-production-smoke-frame.jpg', 'smoke/xai-oauth-production-smoke-frame.jpg'],
  ['xai-oauth-outline.json', 'smoke/xai-oauth-outline.json'],
  ['xai-oauth-panels.json', 'smoke/xai-oauth-panels.json'],
  ['xai-oauth-remotion-props.json', 'smoke/xai-oauth-remotion-props.json'],
  ['xai-oauth-storyboard.json', 'smoke/xai-oauth-storyboard.json'],
  ['shand-smoke-xai-oauth-test.mp4', 'smoke/shand-smoke-xai-oauth-test.mp4'],
  ['scene_1_panel_1.png', 'smoke/scene_1_panel_1.png'],
  ['memoryark-youtube-links-20260622.csv', 'reports/youtube/memoryark-youtube-links-20260622.csv'],
  ['memoryark-youtube-links-20260622.json', 'reports/youtube/memoryark-youtube-links-20260622.json'],
  ['memoryark-youtube-links-20260622.md', 'reports/youtube/memoryark-youtube-links-20260622.md'],
  ['memoryark-youtube-unlisted-current-20260623.csv', 'reports/youtube/memoryark-youtube-unlisted-current-20260623.csv'],
  ['memoryark-youtube-unlisted-current-20260623.json', 'reports/youtube/memoryark-youtube-unlisted-current-20260623.json'],
  ['memoryark-youtube-unlisted-current-20260623.md', 'reports/youtube/memoryark-youtube-unlisted-current-20260623.md'],
  ['memoryark-bloodline-jianghu-i2v-v8-youtube-draft-20260622.json', 'reports/youtube/memoryark-bloodline-jianghu-i2v-v8-youtube-draft-20260622.json'],
  ['memoryark-phase01-plus-bloodline-i2v-youtube-upload-20260622.json', 'reports/youtube/memoryark-phase01-plus-bloodline-i2v-youtube-upload-20260622.json'],
  ['memoryark-youtube-delete-unlisted-2026-06-24T04-43-11-038Z.json', 'reports/youtube/memoryark-youtube-delete-unlisted-2026-06-24T04-43-11-038Z.json'],
  ['music-content-id-blocklist.json', 'reports/music/music-content-id-blocklist.json'],
  ['pixabay-bgm-api-evaluation-20260623.md', 'reports/music/pixabay-bgm-api-evaluation-20260623.md'],
];

const done = [];
const skipped = [];
for (const [from, to] of moves) {
  const src = join(root, from);
  const dst = join(root, to);
  if (!existsSync(src)) {
    skipped.push({ from, reason: 'missing' });
    continue;
  }
  if (existsSync(dst)) {
    skipped.push({ from, to, reason: 'destination_exists' });
    continue;
  }
  mkdirSync(join(dst, '..'), { recursive: true });
  renameSync(src, dst);
  done.push({ from, to });
}

const manifest = { created_at: new Date().toISOString(), done, skipped };
writeFileSync(join(root, 'organization-20260624.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(JSON.stringify({ done: done.length, skipped: skipped.length, manifest: join(root, 'organization-20260624.json') }, null, 2));
