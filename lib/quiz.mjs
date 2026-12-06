export const LEVELS = [4, 6, 8, 12, 16, 24, 32, 0];
export const POINTS = [100, 80, 65, 50, 35, 20, 10, 5];
export const DEFAULT_COUNTS = [10, 20, 30, 50];
export const CLIP_SECONDS = [0.5, 1, 2, 4, 8, 16];
export const CLIP_POINTS = [100, 80, 60, 40, 20, 10];
export const SONGS_FILE = 'songs.txt';
const ANIMATABLE_TYPES = {
  gif: 'image/gif', webp: 'image/webp', png: 'image/png', apng: 'image/apng', avif: 'image/avif',
};
const IMAGE_EXTENSIONS = ['jpg', 'jpeg', ...Object.keys(ANIMATABLE_TYPES)];
const VIDEO_EXTENSIONS = ['mp4', 'webm'];
export const EXTENSIONS = [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS];

function extensionOf(file) {
  const dot = file.lastIndexOf('.');
  return dot < 0 ? '' : file.slice(dot + 1).toLowerCase();
}

export function mediaKind(file) {
  const ext = extensionOf(file);
  if (VIDEO_EXTENSIONS.includes(ext)) return 'video';
  if (IMAGE_EXTENSIONS.includes(ext)) return 'image';
  return null;
}

export function animatedImageType(file) {
  return ANIMATABLE_TYPES[extensionOf(file)] ?? null;
}

export function parseFileName(file) {
  const name = file.normalize('NFC');
  const dot = name.lastIndexOf('.');
  if (mediaKind(name) === null) return null;
  return name.slice(0, dot).split('#')[0]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

const YOUTUBE_LINK = /(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/;
const YOUTUBE_ID = /^[\w-]{11}$/;

const LINK_TIME = /[?&#]t=([^&#]*)/;
const TIME_PARTS = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/;

function parseStart(text) {
  const start = Number(text);
  return text !== '' && Number.isFinite(start) && start >= 0 ? start : null;
}

function parseLinkTime(link) {
  const time = link.match(LINK_TIME)?.[1];
  if (time === undefined) return 0;
  const parts = time.match(TIME_PARTS);
  if (!time || !parts) return null;
  const [, h = 0, m = 0, sec = 0] = parts;
  return Number(h) * 3600 + Number(m) * 60 + Number(sec);
}

export function parseSongLine(line) {
  const text = line.normalize('NFC').trim();
  if (text === '' || text.startsWith('#')) return null;
  const [names = '', link = '', startText = ''] = text.split('|').map((s) => s.trim());
  const answers = names.split(',').map((s) => s.trim()).filter(Boolean);
  const youtube = link.match(YOUTUBE_LINK)?.[1] ?? (YOUTUBE_ID.test(link) ? link : null);
  const start = startText === '' ? parseLinkTime(link) : parseStart(startText);
  if (answers.length === 0 || !youtube || start === null) return { error: text };
  return { file: `${youtube}@${start}`, youtube, start, answers };
}

export function youtubeWatchUrl({ youtube, start }) {
  const second = Math.floor(start);
  return `https://youtu.be/${youtube}${second > 0 ? `?t=${second}` : ''}`;
}

export function youtubeThumbnail(id) {
  return `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
}

export function normalizeAnswer(s) {
  return s.normalize('NFC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
}

export function isCorrect(input, answers) {
  const given = normalizeAnswer(input);
  return given !== '' && answers.some((a) => normalizeAnswer(a) === given);
}

export function mosaicSize(level, width, height) {
  if (level === 0) return null;
  const short = (a, b) => Math.max(1, Math.round((level * a) / b));
  return width >= height
    ? { cols: level, rows: short(height, width) }
    : { cols: short(width, height), rows: level };
}

export function shuffle(items, rand = Math.random) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function pickRound(items, count, rand = Math.random) {
  return shuffle(items, rand).slice(0, count);
}

export function countChoices(counts, total) {
  const presets = counts.map((count) => ({ count, enabled: count <= total }));
  return {
    presets,
    initial: presets.find((p) => p.enabled)?.count ?? 'custom',
    custom: Math.min(10, total),
  };
}

export function parseCount(text, total) {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const count = Number(trimmed);
  return count >= 1 && count <= total ? count : null;
}

export function imageUrl(dir, file) {
  return `datasets/${encodeURIComponent(dir)}/${encodeURIComponent(file)}`;
}

export function bestKey(topic, count) {
  return `quiz-arcade:best:${topic}:${count}`;
}

export const CATEGORIES = ['픽셀 퀴즈', '1초 퀴즈'];

export function topicCategory(topic) {
  return topic.kind === 'youtube' ? '1초 퀴즈' : '픽셀 퀴즈';
}

export function filterTopics(topics, { category, query }) {
  const wanted = normalizeAnswer(query);
  return topics.filter((topic) => (!category || topicCategory(topic) === category)
    && normalizeAnswer(topic.name).includes(wanted));
}
