import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const base = path.join(root, 'outputs/memory-ark-phase01-static-v1');
const brand = '記憶方舟AI生命光影';
const channel = '生命光影印象台';

const items = [
  ['memoryark-phase01-gu-shimu', '不虛此生｜顧師母的故事', ['生命故事', '信仰見證', '人生回憶']],
  ['memoryark-phase01-wang-guixin', '一個屏東囝仔的故事：山海之間與台北的三十七年旅程', ['生命故事', '台灣故事', '人生回憶']],
  ['memoryark-phase01-mengjuan', '被神找到的孩子', ['生命故事', '信仰見證', '人生回憶']],
  ['memoryark-phase01-wu-huimei', '我的活力人生', ['生命故事', '樂齡生活', '人生回憶']],
  ['memoryark-phase01-lian-mingyao', '林湯玉秀姊妹的生命故事：愛與信心的旅程', ['生命故事', '家庭故事', '信仰見證']],
  ['memoryark-phase01-zhuang-yongxin', '阿嬤與金光黨', ['生命故事', '家庭記憶', '人生回憶']],
  ['memoryark-phase01-chen-xiujuan', '秀娟的新生命', ['生命故事', '信仰見證', '人生回憶']],
  ['memoryark-phase01-peng-yuting', '歲月靜好，閨蜜情深', ['生命故事', '友誼故事', '人生回憶']],
  ['memoryark-phase01-zeng-yueman', '豐盛的生命旅程', ['生命故事', '人生回憶', '生命旅程']],
  ['memoryark-phase01-jia-xiaoling', '城市之魂與曠野之歌：筱玲的黃石深度紀行', ['黃石國家公園', '旅行故事', '生命故事']],
  ['memoryark-phase01-xie-shuru', '永恆的愛與感恩', ['生命故事', '家庭故事', '感恩']],
  ['memoryark-phase01-joan', '愛的密碼｜JC：Joan的故事', ['生命故事', '愛的故事', '人生回憶']],
];

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function cleanText(value) {
  return String(value || '').replace(/&amp;/g, '&').trim();
}

function musicFor(slug) {
  const file = path.join(base, slug, 'music/music_selection.json');
  if (!fs.existsSync(file)) return null;
  const music = readJson(file);
  return {
    title: cleanText(music.title || music.track_title || music.name),
    artist: cleanText(music.artist || music.artist_name),
    license: cleanText(music.license || music.license_ccurl || music.license_url),
  };
}

function description(title, tags, music) {
  const lines = [
    `${title}`,
    '',
    '這是一段來自「記憶方舟」的生命故事，透過 AI 影像、旁白與音樂，保存個人記憶中的珍貴片段。',
    '',
    '每一段人生都有值得被聽見的光。這支影片以溫柔的影像節奏，記錄生命中的關係、轉折、信念與感謝。',
    '',
    '【故事簡介】',
    `${title}，是一段關於記憶、陪伴與生命經驗的光影紀錄。故事從個人的真實回望出發，讓那些平凡卻重要的片段，被重新整理、保存，也被更多人看見。`,
    '',
  ];
  if (music?.title && music?.artist) {
    lines.push('【音樂】', `${music.title} - ${music.artist}`);
    if (music.license) lines.push(music.license);
    lines.push('');
  }
  lines.push(
    tags.map((tag) => `#${tag}`).join(' ') + ' #記憶方舟 #生命光影印象台',
    '',
    '【邀請投稿與相關連結】',
    `「${channel}」致力於運用 AI 技術，結合人文關懷，記錄並傳承每個獨特的人生故事。如果您也有珍貴的生命故事想分享，歡迎投稿給我們，讓您的生命光影也能被看見！`,
    '',
    '* 了解更多「記憶方舟」計劃：https://all-ages-unylearn-svelte.pages.dev/memory-ark',
    `* 訂閱「${channel}」：https://www.youtube.com/@life-lumina`,
    '* 投稿您的生命故事：https://all-ages-unylearn-svelte.pages.dev/lifes-lumina',
    ''
  );
  return `${lines.join('\n')}`;
}

const forbidden = /BGM修正版|版權|Content ID|警告|remix|copyright|工作紀錄|重新配樂|移除原先/i;
const written = [];

for (const [slug, title, tags] of items) {
  const dir = path.join(base, slug, 'hyperframes-final-v5-titlecard');
  const video = path.join(dir, `${slug}-static-v5-titlecard.mp4`);
  if (!fs.existsSync(video)) throw new Error(`missing video: ${video}`);

  const music = musicFor(slug);
  const fullTitle = `${title}｜${brand}`;
  const desc = description(title, tags, music);
  const metadata = {
    title: fullTitle,
    description: desc,
    tags: [...tags, '記憶方舟', '生命光影印象台'],
    visibility: 'unlisted',
    category: 'People & Blogs',
    made_for_kids: false,
  };
  const text = JSON.stringify(metadata) + desc;
  if (fullTitle.length > 100) throw new Error(`title too long: ${slug}`);
  if (forbidden.test(text)) throw new Error(`forbidden metadata text: ${slug}`);

  const metadataFile = path.join(dir, 'youtube_metadata.json');
  const descriptionFile = path.join(dir, 'youtube_description.txt');
  fs.writeFileSync(metadataFile, `${JSON.stringify(metadata, null, 2)}\n`);
  fs.writeFileSync(descriptionFile, desc);
  written.push({ slug, title: fullTitle, metadataFile, descriptionFile });
}

console.log(JSON.stringify({ count: written.length, written }, null, 2));
