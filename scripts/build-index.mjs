import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  parseFileName, mediaKind, LEVELS, POINTS, DEFAULT_COUNTS, CLIP_SECONDS, CLIP_POINTS, SONGS_FILE, parseSongLine,
} from '../lib/quiz.mjs';

const byKo = (a, b) => a.localeCompare(b, 'ko');
const CONFIG_FILE = 'quiz.json';
const MAX_COUNTS = 4;

const isIntArray = (v, min) => Array.isArray(v) && v.length > 0
  && v.every((n) => Number.isInteger(n) && n >= min);

function validLevels(levels) {
  if (!isIntArray(levels, 0)) return false;
  const cells = levels.at(-1) === 0 ? levels.slice(0, -1) : levels;
  return cells.length > 0 && cells.every((n, i) => n > 0 && (i === 0 || n > cells[i - 1]));
}

function levelsProblem(levels, points) {
  if (levels === undefined || points === undefined) return 'levels와 points는 함께 적어야 합니다';
  if (!validLevels(levels)) return 'levels는 오름차순 양의 정수여야 하고, 0(원본)은 마지막에만 올 수 있습니다';
  if (!isIntArray(points, 0)) return 'points는 0 이상의 정수여야 합니다';
  if (points.length !== levels.length) return 'levels와 points의 개수가 다릅니다';
  return null;
}

function readConfig(dirPath, files, warn, fail) {
  const config = { levels: LEVELS, points: POINTS, counts: DEFAULT_COUNTS, cover: null };
  if (!files.includes(CONFIG_FILE)) {
    fail('파일이 없습니다. cover로 표지 이미지를 지정해야 합니다');
    return config;
  }
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(path.join(dirPath, CONFIG_FILE), 'utf8').replace(/^\uFEFF/, ''));
  } catch (e) {
    fail(`JSON을 읽지 못했습니다 (${e.message})`);
    return config;
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    fail('JSON 객체가 아닙니다');
    return config;
  }
  if (raw.levels !== undefined || raw.points !== undefined) {
    const problem = levelsProblem(raw.levels, raw.points);
    if (problem) {
      warn(`${problem}. levels와 points 모두 기본값을 씁니다`);
    } else {
      config.levels = raw.levels;
      config.points = raw.points;
    }
  }
  if (raw.counts !== undefined) {
    if (isIntArray(raw.counts, 1)) {
      const counts = [...new Set(raw.counts)].sort((a, b) => a - b);
      if (counts.length > MAX_COUNTS) {
        warn(`counts는 최대 ${MAX_COUNTS}개까지 쓸 수 있어 작은 ${MAX_COUNTS}개만 씁니다`);
      }
      config.counts = counts.slice(0, MAX_COUNTS);
    } else {
      warn('counts 값이 잘못되어 기본값을 씁니다');
    }
  }
  const cover = typeof raw.cover === 'string'
    && files.find((f) => f.normalize('NFC') === raw.cover.normalize('NFC'));
  if (cover && mediaKind(cover)) config.cover = cover;
  else if (raw.cover == null) fail('cover로 표지 이미지를 지정해야 합니다');
  else fail(`cover 파일(${raw.cover})이 없거나 이미지가 아닙니다`);
  return config;
}

function readSongs(dirPath, warn) {
  const text = fs.readFileSync(path.join(dirPath, SONGS_FILE), 'utf8').replace(/^\uFEFF/, '');
  const songs = [];
  for (const song of text.split(/\r?\n/).map(parseSongLine)) {
    if (song?.error) warn(`정답이나 영상 ID를 읽지 못해 제외했습니다 (${song.error})`);
    else if (song) songs.push(song);
  }
  return songs;
}

export function buildIndex(root) {
  const warnings = [];
  const errors = [];
  const topics = [];
  const dirs = fs.readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'));

  for (const d of dirs) {
    const images = [];
    const files = fs.readdirSync(path.join(root, d.name), { withFileTypes: true })
      .filter((f) => f.isFile() && !f.name.startsWith('.'))
      .map((f) => f.name)
      .sort(byKo);
    const note = (list) => (text) => list.push(`${d.name}/${CONFIG_FILE}: ${text}`.normalize('NFC'));
    const config = readConfig(path.join(root, d.name), files, note(warnings), note(errors));
    if (files.includes(SONGS_FILE)) {
      const warnSongs = (text) => warnings.push(`${d.name}/${SONGS_FILE}: ${text}`.normalize('NFC'));
      const songs = readSongs(path.join(root, d.name), warnSongs);
      if (songs.length > 0) {
        topics.push({
          dir: d.name, name: d.name.normalize('NFC'), kind: 'youtube', images: songs,
          ...config, levels: CLIP_SECONDS, points: CLIP_POINTS,
        });
      }
      continue;
    }
    for (const file of files) {
      if (file === config.cover) continue;
      const answers = parseFileName(file);
      if (answers === null) continue;
      if (answers.length === 0) {
        warnings.push(`${d.name}/${file}: 정답이 없어 제외했습니다`.normalize('NFC'));
        continue;
      }
      images.push({ file, answers });
    }
    if (images.length > 0) topics.push({ dir: d.name, name: d.name.normalize('NFC'), images, ...config });
  }

  topics.sort((a, b) => byKo(a.name, b.name));
  return { index: { topics }, warnings, errors };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = fileURLToPath(new URL('../datasets/', import.meta.url));
  if (!fs.existsSync(root)) {
    console.error(`datasets 폴더가 없습니다: ${root}`);
    process.exit(1);
  }
  const { index, warnings, errors } = buildIndex(root);
  for (const e of errors) console.error(`오류: ${e}`);
  if (errors.length > 0) process.exit(1);
  fs.writeFileSync(path.join(root, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
  for (const t of index.topics) console.log(`${t.name}: ${t.images.length}`);
  for (const w of warnings) console.warn(`경고: ${w}`);
}
