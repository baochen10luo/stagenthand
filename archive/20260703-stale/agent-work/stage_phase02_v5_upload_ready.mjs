import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { createHash } from 'node:crypto';

const root = '/Users/baochen10luo/PaultoDo/agents/stagenthand';
const sourceRoot = join(root, 'outputs/memory-ark-phase02-static-v1');
const storySourceRoot = '/Users/baochen10luo/PaultoDo/apps/unylearn/memoryArk/phase-02/stories';
const batchDir = '/Users/baochen10luo/PaultoDo/apps/unylearn/memoryArk/phase-02/publish/upload-ready/v5-titlecard-20260621';
const batchID = 'memoryark-phase02-v5-titlecard-20260621';
const publicBase = 'https://all-ages-unylearn-svelte.pages.dev';
const youtubeChannel = 'https://www.youtube.com/@life-lumina';

const profiles = {
  'memoryark-amy-rose-dance': {
    hook: '一朵玫瑰、一段舞步，陪著艾米走過身體與記憶的變化。',
    summary: '這是一段關於長者生命力、藝術陪伴與溫柔記憶的故事。主角在舞動與花香之間，重新看見自己仍然可以被美與愛照亮。',
    themes: ['老年生命', '藝術陪伴', '溫柔記憶'],
    intro: '艾米的故事從一段看似簡單的玫瑰舞步開始。身體也許慢了，生活節奏也改變了，但記憶裡仍有能被喚醒的光。當陪伴者用耐心與創意靠近她，那些被歲月收藏起來的笑容與力量，慢慢又回到眼前。這不只是一次活動，也是一段關於尊嚴、陪伴與生命韌性的溫柔記錄。',
    hashtags: ['老年生命', '藝術陪伴', '生命故事'],
  },
  'memoryark-bloodline-jianghu': {
    hook: '當孩子聽見「我們家就是流氓」，那不是標籤，而是一段家族江湖的開端。',
    summary: '這是一段關於家族記憶、街頭義氣與自我理解的生命故事。主角回望血脈裡那些粗獷又真實的人，重新理解自己從哪裡來。',
    themes: ['家族記憶', '身份認同', '生命韌性'],
    intro: '故事從一句半開玩笑、半認真的家族宣告開始。那些被稱作江湖的片段，藏著上一代人的生存方式、情義與傷痕。主角在回憶中重新拼起家族的輪廓，也看見自己性格裡的倔強、保護與不退後。這不是為過去貼上浪漫標籤，而是誠實面對血脈如何塑造一個人。',
    hashtags: ['家族故事', '身份認同', '生命故事'],
  },
  'memoryark-cody-life-miracle': {
    hook: '從重病到重生，Cody 的故事讓人看見生命如何一步一步回來。',
    summary: '這是一段關於病痛、康復與愛的守候的生命故事。主角在艱難的身體考驗中，靠著陪伴與信念走過低谷。',
    themes: ['康復歷程', '生命奇蹟', '愛與陪伴'],
    intro: 'Cody 的生命旅程曾經被病痛狠狠打斷。面對未知的治療、漫長的等待與一次次不確定，家人與照顧者只能把每一天都當成新的盼望。故事記錄的不只是病情的變化，更是人在脆弱時如何被愛托住。當生命慢慢恢復，奇蹟也不只是結果，而是每一步沒有放棄的過程。',
    hashtags: ['康復故事', '生命奇蹟', '愛與陪伴'],
  },
  'memoryark-digital-navigator': {
    hook: '在數位洪流裡，有人選擇成為陪大家找到方向的導航者。',
    summary: '這是一段關於科技轉型、學習陪伴與世代橋接的生命故事。主角在快速變動的時代裡，用耐心把複雜的工具變成可以理解的路標。',
    themes: ['數位轉型', '終身學習', '世代陪伴'],
    intro: '科技不斷往前，許多人卻在新工具面前感到迷路。主角看見這份不安，也選擇站在浪潮之中，成為替人指路的導航者。他把冷冰冰的系統轉成能被理解的語言，把學習變成可以一步一步走的路。這是一段關於科技，也關於耐心、服務與人際連結的故事。',
    hashtags: ['數位轉型', '終身學習', '生命故事'],
  },
  'memoryark-golden-age-adventure': {
    hook: '銀髮不是尾聲，而是德明重新翻開人生篇章的開始。',
    summary: '這是一段關於退休後冒險、生命更新與持續探索的故事。主角在熟齡階段重新出發，讓日子長出新的可能。',
    themes: ['銀髮冒險', '人生下半場', '生命更新'],
    intro: '德明的人生不是在熟齡後慢慢收束，而是重新展開。當熟悉的角色與節奏改變，他沒有只停在回憶裡，而是把每一次學習、旅行與相遇都當成新的篇章。故事看見一個人如何在歲月之後仍保有好奇，也提醒我們，黃金年華可以不是過去式，而是正在發生的現在式。',
    hashtags: ['銀髮生活', '人生下半場', '生命故事'],
  },
  'memoryark-grace-ai-spectrum': {
    hook: '當信念遇見人工智慧，人心會失去溫度，還是看見新的光？',
    summary: '這是一段關於信仰、科技與陪伴的生命故事。主角在 AI 快速改變世界的時代裡，重新思考恩典如何透過新的工具被理解、被傳遞，也被更多人看見。',
    themes: ['信念', '創新', '人文關懷'],
    intro: '在人工智慧逐漸進入生活的時代，主角面對的不只是技術變化，也是內心信念的整理。她看見 AI 可以提高效率，也可能讓人感到陌生與不安。但在一次次接觸與實作中，她慢慢發現，工具本身不是答案，真正重要的是人如何帶著愛、理解與責任去使用它。於是，信仰與科技不再是對立，而像一道光譜，照見更多可能。',
    hashtags: ['人工智慧', '信仰與科技', '生命故事'],
  },
  'memoryark-jiangzicui-childhood': {
    hook: '江子翠的街道、家屋與童年聲音，成了麗蓉一生回望的起點。',
    summary: '這是一段關於童年記憶、地方生活與家庭情感的生命故事。主角回到江子翠的歲月裡，重新看見那些日常如何成為生命底色。',
    themes: ['童年記憶', '地方生活', '家庭情感'],
    intro: '麗蓉的江子翠回憶，不只是地名與年代的集合，而是一段被日常細節保存下來的童年。街道的氣味、家人的聲音、鄰里的互動，都在時間裡慢慢沉澱。當她重新說起那些片段，我們也看見一個人成長的根，往往藏在最平凡的地方。這是一封寫給童年，也寫給家與土地的溫柔信。',
    hashtags: ['童年回憶', '江子翠', '生命故事'],
  },
  'memoryark-lost-oasis-promise': {
    hook: '一個孩子與森林神的約定，讓失落的綠洲重新被守護。',
    summary: '這是一段帶有童話寓意的生命故事。小智在冒險中學會勇氣、承諾與守護，也讓自然與希望重新連在一起。',
    themes: ['勇氣', '承諾', '自然守護'],
    intro: '小智的旅程從一片失落的綠洲開始。面對乾涸、迷惘與未知，他不是靠力量征服世界，而是透過聆聽、選擇與承諾學會守護。森林神的約定像是一道提醒，讓人想起人與自然之間原本就有責任。這個故事用童話的方式，說出關於勇氣、信任與希望的生命功課。',
    hashtags: ['童話故事', '自然守護', '生命教育'],
  },
  'memoryark-nursing-warm-light': {
    hook: '在醫院的長廊與病房之間，林思妤把護理走成一束溫暖的光。',
    summary: '這是一段關於護理專業、照顧使命與溫柔堅持的生命故事。主角在辛苦的工作中，守住對人的關懷與責任。',
    themes: ['護理專業', '照顧使命', '溫柔堅持'],
    intro: '護理工作常常發生在最疲憊、最需要被理解的時刻。林思妤的故事帶我們看見，一位護理人員如何在壓力、輪班與病患需求之間，仍然保有溫柔與專業。她陪伴的不只是身體的康復，也是在脆弱時刻需要被接住的人心。這是一段關於照顧者如何成為光，也如何被使命支撐的故事。',
    hashtags: ['護理故事', '照顧者', '生命故事'],
  },
  'memoryark-rise-and-pray': {
    hook: '當人起來禱告，心裡的盼望也開始重新站立。',
    summary: '這是一段關於信仰、禱告與盼望的生命故事。主角在禱告中整理自己，也把目光轉向更大的國度與愛。',
    themes: ['信仰', '禱告', '盼望'],
    intro: '禱告有時不是立刻改變環境，而是先讓人的心重新對準。這個故事記錄主角如何在信仰裡學習等候、交託與站起來。當生活仍有重量，禱告成為一種回到盼望的方式，也成為連結人與上帝、個人與群體的路。願祢的國降臨，不只是口中的句子，也是一個願意被更新的生命方向。',
    hashtags: ['信仰故事', '禱告', '生命故事'],
  },
  'memoryark-starlight-xingrong': {
    hook: '二十三年的愛與勇氣，像星光一樣，在告別之後仍然照亮人心。',
    summary: '這是一段關於深情陪伴、疾病考驗與永恆記憶的生命故事。主角回望與星蓉走過的歲月，讓愛在時間裡繼續發光。',
    themes: ['愛與陪伴', '勇氣', '永恆記憶'],
    intro: '星蓉的故事不是一段容易說完的回憶。二十三年的相伴裡，有日常的親密，也有面對病痛與失去時的勇氣。主角在回望中整理思念，把那些曾經一起走過的日子，化成仍然照亮現在的星光。這是一段關於愛如何穿越時間、如何在告別後仍留下力量的生命記錄。',
    hashtags: ['愛與陪伴', '生命勇氣', '生命故事'],
  },
  'memoryark-wall-sakura-flavor': {
    hook: '圍牆內的一抹櫻花滋味，收藏著一段被歲月溫柔保存的記憶。',
    summary: '這是一段關於生活片段、地方記憶與情感味道的生命故事。主角透過一處場景與一種滋味，回到曾經深深影響自己的時光。',
    themes: ['地方記憶', '生活滋味', '情感回望'],
    intro: '有些記憶不是以大事件留下，而是藏在一道牆、一棵樹、一種味道裡。這個故事透過圍牆內的櫻花滋味，重新打開一段過去生活的感受。那些看似安靜的畫面，其實承載著人與地方、時間與情感的連結。當主角再次回望，記憶不只是懷舊，也成為理解自己的一條路。',
    hashtags: ['地方記憶', '生活故事', '生命故事'],
  },
};

function json(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function htmlEscape(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function csvEscape(value) {
  const text = String(value ?? '');
  if (/[",\n]/u.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function sha256(file) {
  const hash = createHash('sha256');
  hash.update(readFileSync(file));
  return hash.digest('hex');
}

function copyIfExists(src, destDir, outName = basename(src)) {
  if (!src || !existsSync(src)) return null;
  mkdirSync(destDir, { recursive: true });
  const dest = join(destDir, outName);
  copyFileSync(src, dest);
  return dest;
}

function findStoryText(title) {
  const stack = [storySourceRoot];
  while (stack.length) {
    const dir = stack.pop();
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile() && entry.name === `${title}.txt`) return full;
    }
  }
  return '';
}

function findValidationFiles() {
  const files = [];
  for (const storyDir of readdirSync(sourceRoot, { withFileTypes: true })) {
    if (!storyDir.isDirectory()) continue;
    for (const renderDir of ['hyperframes-final-v5-titlecard', 'hyperframes-final-jiangzicui-style-v5-duration']) {
      const validation = join(sourceRoot, storyDir.name, renderDir, 'validation_v5_titlecard.json');
      if (existsSync(validation)) files.push(validation);
    }
  }
  return files.sort((a, b) => {
    const aj = json(a);
    const bj = json(b);
    return String(aj.slug).localeCompare(String(bj.slug));
  });
}

function youtubeMetadata(slug, title) {
  const profile = profiles[slug];
  if (!profile) throw new Error(`missing YouTube metadata profile for ${slug}`);
  const description = `${profile.hook}

${profile.summary}
這不只是一段個人記憶，也是一段關於${profile.themes.join('、')}的生命光影。

【故事簡介】
${profile.intro}

${profile.hashtags.map((tag) => `#${tag}`).join(' ')} #記憶方舟 #生命光影印象台

【邀請投稿與相關連結】
「生命光影印象台」致力於運用 AI 技術，結合人文關懷，記錄並傳承每個獨特的人生故事。如果您也有珍貴的生命故事想分享，歡迎投稿給我們，讓您的生命光影也能被看見！

* 了解更多「記憶方舟」計劃：${publicBase}/memory-ark
* 訂閱「生命光影印象台」：${youtubeChannel}
* 投稿您的生命故事：${publicBase}/lifes-lumina
`;
  return {
    title: `${title}｜記憶方舟AI生命光影`,
    description,
    tags: [...profile.hashtags, '記憶方舟', '生命光影印象台'],
    visibility: 'unlisted',
    category: 'People & Blogs',
    made_for_kids: false,
  };
}

function musicInfoFor(slug, validation) {
  const selectionPath = join(sourceRoot, slug, 'music/music_selection.json');
  if (existsSync(selectionPath)) {
    const selection = json(selectionPath);
    return {
      provider: 'jamendo',
      id: selection.id || '',
      title: selection.title || selection.name || '',
      artist: selection.artist || selection.artist_name || '',
      license: selection.license || selection.license_ccurl || '',
      source_file: selection.file || validation.render_inputs?.music || '',
      replaced_track_id: selection.replaced_track_id || null,
    };
  }
  return {
    provider: 'unknown',
    id: '',
    title: '',
    artist: '',
    license: '',
    source_file: validation.render_inputs?.music || '',
    replaced_track_id: null,
  };
}

function detailHTML(item) {
  return `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${htmlEscape(item.title)} upload metadata</title>
  <style>
    body { margin: 0; background: #111; color: #f5f2ea; font-family: -apple-system, BlinkMacSystemFont, "PingFang TC", sans-serif; }
    main { max-width: 1040px; margin: 0 auto; padding: 24px; }
    h1 { font-size: 22px; margin: 0 0 8px; }
    p { color: #c9c1b4; }
    video, img { width: min(100%, 540px); display: block; background: #000; }
    img { margin-top: 14px; border: 1px solid rgba(255,255,255,.14); }
    pre { white-space: pre-wrap; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.14); padding: 14px; border-radius: 8px; }
    a { color: #f1cf80; }
  </style>
</head>
<body>
  <main>
    <h1>${htmlEscape(item.youtube.title)}</h1>
    <p>${Number(item.duration_seconds).toFixed(1)}s · validation ${htmlEscape(item.status)} · subtitles ${htmlEscape(item.subtitle_audit_status)} · duration ${htmlEscape(item.duration_gate_status)}</p>
    <video controls playsinline src="${htmlEscape(basename(item.mp4))}"></video>
    <p><a href="${htmlEscape(basename(item.mp4))}">MP4</a> · <a href="metadata.json">metadata</a> · <a href="youtube_metadata.json">YouTube metadata</a> · <a href="validation_v5_titlecard.json">validation</a></p>
    <img src="${htmlEscape(basename(item.thumbnail))}" alt="${htmlEscape(item.title)} end card">
    <h2>YouTube Description</h2>
    <pre>${htmlEscape(item.youtube.description)}</pre>
  </main>
</body>
</html>
`;
}

function galleryHTML(items, validationPassCount) {
  const cards = items.map((item) => `      <article>
        <h2>${htmlEscape(item.title)}</h2>
        <p>${Number(item.duration_seconds).toFixed(1)}s · ${htmlEscape(item.status)} · subtitles ${htmlEscape(item.subtitle_audit_status)} · duration ${htmlEscape(item.duration_gate_status)}</p>
        <video controls playsinline preload="metadata" src="${htmlEscape(item.mp4)}"></video>
        <p><a href="${htmlEscape(item.mp4)}">MP4</a> · <a href="${htmlEscape(item.metadata)}">metadata</a> · <a href="${htmlEscape(dirname(item.metadata))}/youtube_description.txt">description</a> · <a href="${htmlEscape(dirname(item.metadata))}/validation_v5_titlecard.json">validation</a></p>
        <img src="${htmlEscape(item.thumbnail)}" alt="${htmlEscape(item.title)} end card">
      </article>`).join('\n');
  return `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${batchID}</title>
  <style>
    body { margin: 0; background: #111; color: #f5f2ea; font-family: -apple-system, BlinkMacSystemFont, "PingFang TC", sans-serif; }
    main { max-width: 1280px; margin: 0 auto; padding: 24px; }
    h1 { font-size: 24px; margin: 0 0 8px; }
    p { color: #c9c1b4; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 20px; }
    article { border: 1px solid rgba(255,255,255,.14); border-radius: 8px; padding: 14px; background: rgba(255,255,255,.04); }
    h2 { font-size: 18px; margin: 0 0 8px; }
    video, img { width: 100%; display: block; background: #000; }
    img { margin-top: 12px; border: 1px solid rgba(255,255,255,.14); }
    a { color: #f1cf80; }
  </style>
</head>
<body>
  <main>
    <h1>${batchID}</h1>
    <p>${items.length} item(s), ${validationPassCount} validation pass. Static v5 titlecard upload-ready staging; i2v and low-bitrate files excluded.</p>
    <p><a href="batch_metadata.json">batch metadata</a> · <a href="upload_manifest.csv">upload manifest CSV</a> · <a href="upload_plan.json">upload plan</a> · <a href="cleanup_plan.md">cleanup plan</a></p>
    <section class="grid">
${cards}
    </section>
  </main>
</body>
</html>
`;
}

function writeCleanupPlan() {
  const cleanupPlan = {
    created_at: new Date().toISOString(),
    status: 'plan_only_no_deletion_performed',
    current_upload_ready_batch: batchDir,
    protected_paths: [
      join(root, 'outputs/memory-ark-phase02-v5-titlecard-audit'),
      sourceRoot,
      batchDir,
    ],
    excluded_patterns: ['*i2v*', '*I2V*', '*image-to-video*', '*low-540p*'],
    required_before_delete: [
      'Confirm upload succeeded for every row in upload_manifest.csv.',
      'Confirm batch_metadata.json item_count and pass count match expected deliverables.',
      'Run a dry-run delete list and manually inspect for any i2v path before removing files.',
      'Do not remove source stories under phase-02/stories.',
    ],
    candidates: [
      {
        path: join(root, 'outputs/memory-ark-bloodline-jianghu-static-v1'),
        reason: 'Legacy MemoryArk render/audit output candidate; verify it is not referenced by publish/upload-ready before deletion.',
      },
      {
        path: join(root, 'outputs/memory-ark-static-review-batch'),
        reason: 'Legacy MemoryArk render/audit output candidate; verify it is not referenced by publish/upload-ready before deletion.',
      },
      {
        path: join(root, 'outputs/memory-ark-static-title-at-end-sample'),
        reason: 'Legacy MemoryArk render/audit output candidate; verify it is not referenced by publish/upload-ready before deletion.',
      },
      {
        path: join(root, 'outputs/memory-ark-v5-titlecard-audit'),
        reason: 'Legacy MemoryArk render/audit output candidate; verify it is not referenced by publish/upload-ready before deletion.',
      },
    ],
  };
  writeFileSync(join(batchDir, 'cleanup_plan.json'), `${JSON.stringify(cleanupPlan, null, 2)}\n`);
  writeFileSync(join(batchDir, 'cleanup_plan.md'), `# Cleanup Plan - ${batchID}

Status: plan only. No deletion was performed.

Current upload-ready batch:

\`${batchDir}\`

Protected paths:

${cleanupPlan.protected_paths.map((path) => `- \`${path}\``).join('\n')}

Required before delete:

${cleanupPlan.required_before_delete.map((item, index) => `${index + 1}. ${item}`).join('\n')}

Candidates:

${cleanupPlan.candidates.map((item) => `- \`${item.path}\` - ${item.reason}`).join('\n')}
`);
}

rmSync(batchDir, { recursive: true, force: true });
mkdirSync(batchDir, { recursive: true });

const validationFiles = findValidationFiles();
if (validationFiles.length !== 12) {
  throw new Error(`expected 12 phase02 v5 validations, found ${validationFiles.length}`);
}

const items = [];
for (const validationFile of validationFiles) {
  const validation = json(validationFile);
  const slug = validation.slug;
  const title = validation.title;
  const outDir = dirname(validationFile);
  const renderInputs = validation.render_inputs || {};
  const mp4Src = validation.video;
  const thumbnailSrc = validation.end_card;
  if (!existsSync(mp4Src)) throw new Error(`missing MP4 for ${slug}: ${mp4Src}`);
  if (!existsSync(thumbnailSrc)) throw new Error(`missing end card for ${slug}: ${thumbnailSrc}`);
  if (basename(mp4Src).includes('low-540p') || mp4Src.toLowerCase().includes('i2v')) {
    throw new Error(`refusing non-final v5 MP4 for ${slug}: ${mp4Src}`);
  }

  const storyDir = join(batchDir, slug);
  mkdirSync(storyDir, { recursive: true });
  const mp4Dest = copyIfExists(mp4Src, storyDir);
  const thumbnailDest = copyIfExists(thumbnailSrc, storyDir);
  copyIfExists(validationFile, storyDir);
  for (const [src, name] of [
    [join(outDir, 'memoryark_static_v5_render_inputs.json'), 'memoryark_static_v5_render_inputs.json'],
    [join(outDir, 'subtitle_ass_audit_v5.json'), 'subtitle_ass_audit_v5.json'],
    [join(outDir, 'duration_gate_v5.json'), 'duration_gate_v5.json'],
    [join(outDir, 'cue_plan_v5.json'), 'cue_plan_v5.json'],
    [join(outDir, 'script_v5.tsv'), 'script_v5.tsv'],
    [join(outDir, 'subtitles.ass'), 'subtitles.ass'],
    [join(sourceRoot, slug, 'music/music_selection.json'), 'music_selection.json'],
  ]) {
    copyIfExists(src, storyDir, name);
  }

  const duration = Number(validation.ffprobe?.format?.duration || 0);
  const width = validation.ffprobe?.streams?.find((stream) => stream.codec_type === 'video')?.width || null;
  const height = validation.ffprobe?.streams?.find((stream) => stream.codec_type === 'video')?.height || null;
  const videoStream = validation.ffprobe?.streams?.find((stream) => stream.codec_type === 'video') || {};
  const audioStream = validation.ffprobe?.streams?.find((stream) => stream.codec_type === 'audio') || {};
  const declaredTimeline = Number(renderInputs.total_timeline_seconds || 0);
  const music = musicInfoFor(slug, validation);
  const sourceText = renderInputs.source_text || findStoryText(title);
  const youtube = youtubeMetadata(slug, title);
  const item = {
    slug,
    title,
    status: 'pass',
    upload_status: 'ready',
    mp4: relative(batchDir, mp4Dest),
    thumbnail: relative(batchDir, thumbnailDest),
    metadata: `${slug}/metadata.json`,
    youtube_metadata: `${slug}/youtube_metadata.json`,
    youtube_description: `${slug}/youtube_description.txt`,
    duration_seconds: duration,
    sha256: sha256(mp4Dest),
    subtitle_audit_status: validation.subtitle_audit?.status || '',
    duration_gate_status: validation.duration_gate?.status || '',
    bgm: music,
    youtube,
  };
  if (item.subtitle_audit_status !== 'pass' || item.duration_gate_status !== 'pass') {
    throw new Error(`${slug} validation not ready: subtitle=${item.subtitle_audit_status} duration=${item.duration_gate_status}`);
  }
  const metadata = {
    slug,
    title,
    phase: 'phase-02',
    batch_id: batchID,
    pipeline: 'static',
    version: 'static-v5-titlecard',
    upload_status: 'ready',
    source: {
      audit_gallery: 'outputs/memory-ark-phase02-v5-titlecard-audit',
      gallery_entry: `outputs/memory-ark-phase02-v5-titlecard-audit/${slug}`,
      final_render_dir: outDir,
      source_story_path: sourceText,
      image_dir: renderInputs.image_dir || (sourceText ? dirname(sourceText) : ''),
    },
    files: {
      mp4: item.mp4,
      thumbnail: item.thumbnail,
      validation: `${slug}/validation_v5_titlecard.json`,
      render_inputs: `${slug}/memoryark_static_v5_render_inputs.json`,
      detail_index: `${slug}/index.html`,
      subtitle_audit: `${slug}/subtitle_ass_audit_v5.json`,
      duration_gate: `${slug}/duration_gate_v5.json`,
      cue_plan: `${slug}/cue_plan_v5.json`,
      script: `${slug}/script_v5.tsv`,
      subtitles: `${slug}/subtitles.ass`,
      music_selection: `${slug}/music_selection.json`,
      youtube_metadata: item.youtube_metadata,
      youtube_description: item.youtube_description,
    },
    media: {
      duration_seconds: duration,
      declared_timeline_seconds: declaredTimeline,
      duration_delta_seconds: declaredTimeline ? Number(Math.abs(duration - declaredTimeline).toFixed(6)) : null,
      width,
      height,
      fps: videoStream.r_frame_rate || '',
      video_codec: videoStream.codec_name || '',
      audio_codec: audioStream.codec_name || '',
      audio_channels: audioStream.channels || null,
      audio_sample_rate: audioStream.sample_rate || '',
      file_size_bytes: statSync(mp4Dest).size,
      sha256: item.sha256,
    },
    validation: {
      subtitle_audit_status: item.subtitle_audit_status,
      duration_gate_status: item.duration_gate_status,
      validation_json_status: 'pass',
      ffprobe_readable: true,
    },
    audio: {
      voice_id: renderInputs.voice_id || '',
      voice_file: renderInputs.voice || '',
      bgm_volume: renderInputs.bgm_volume ?? null,
      bgm_loop: renderInputs.bgm_loop ?? null,
      music,
    },
    youtube,
    gallery_url: `http://127.0.0.1:38080/memoryark-phase02-v5-titlecard-audit/${slug}/index.html`,
    prepared_at: new Date().toISOString(),
  };
  writeFileSync(join(storyDir, 'metadata.json'), `${JSON.stringify(metadata, null, 2)}\n`);
  writeFileSync(join(storyDir, 'youtube_metadata.json'), `${JSON.stringify(youtube, null, 2)}\n`);
  writeFileSync(join(storyDir, 'youtube_description.txt'), youtube.description);
  writeFileSync(join(storyDir, 'index.html'), detailHTML({ ...item, youtube }));
  items.push(item);
}

const validationPassCount = items.filter((item) => item.status === 'pass').length;
const batchMetadata = {
  batch_id: batchID,
  phase: 'phase-02',
  version: 'static-v5-titlecard',
  created_at: new Date().toISOString(),
  source_audit_gallery: 'outputs/memory-ark-phase02-v5-titlecard-audit/index.html',
  local_gallery_url: 'http://127.0.0.1:38080/memoryark-phase02-v5-titlecard-audit/index.html',
  output_root: batchDir,
  item_count: items.length,
  validation_summary: {
    pass: validationPassCount,
    fail: items.length - validationPassCount,
  },
  i2v_policy: 'excluded',
  notes: [
    {
      note: 'This upload-ready batch was generated only from static v5 titlecard validation_v5_titlecard.json entries. Any path containing i2v or low-540p was skipped/refused.',
    },
    {
      note: `YouTube descriptions use the current public domain ${publicBase}.`,
    },
  ],
  items,
};
writeFileSync(join(batchDir, 'batch_metadata.json'), `${JSON.stringify(batchMetadata, null, 2)}\n`);

const uploadPlan = {
  batch_id: batchID,
  channel: {
    platform: 'youtube',
    name: '生命光影印象台',
    handle: '@life-lumina',
    url: youtubeChannel,
  },
  policy: {
    upload_mode: 'draft_first',
    visibility: 'unlisted',
    publish_after_human_review: true,
    postiz_integration_id: 'cmqhu0e9m000xo1807q1g0mwg',
  },
  items: items.map((item) => ({
    slug: item.slug,
    title: item.youtube.title,
    description_file: item.youtube_description,
    metadata_file: item.youtube_metadata,
    mp4: item.mp4,
    thumbnail: item.thumbnail,
    duration_seconds: item.duration_seconds,
    sha256: item.sha256,
  })),
};
writeFileSync(join(batchDir, 'upload_plan.json'), `${JSON.stringify(uploadPlan, null, 2)}\n`);

const fields = [
  'slug',
  'title',
  'youtube_title',
  'mp4',
  'thumbnail',
  'youtube_metadata',
  'youtube_description',
  'duration_seconds',
  'validation_status',
  'subtitle_status',
  'duration_gate_status',
  'bgm_title',
  'bgm_artist',
  'bgm_track_id',
  'sha256',
];
const csvRows = [fields.join(',')];
for (const item of items) {
  csvRows.push([
    item.slug,
    item.title,
    item.youtube.title,
    item.mp4,
    item.thumbnail,
    item.youtube_metadata,
    item.youtube_description,
    item.duration_seconds,
    item.status,
    item.subtitle_audit_status,
    item.duration_gate_status,
    item.bgm.title,
    item.bgm.artist,
    item.bgm.id,
    item.sha256,
  ].map(csvEscape).join(','));
}
writeFileSync(join(batchDir, 'upload_manifest.csv'), `${csvRows.join('\n')}\n`);
writeFileSync(join(batchDir, 'index.html'), galleryHTML(items, validationPassCount));
writeCleanupPlan();

console.log(JSON.stringify({
  batchDir,
  itemCount: items.length,
  validationPassCount,
  manifest: join(batchDir, 'upload_manifest.csv'),
  index: join(batchDir, 'index.html'),
}, null, 2));
