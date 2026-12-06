import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { buildIndex } from '../scripts/build-index.mjs';

function makeTree() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pq-'));
  const animals = path.join(root, '동물'.normalize('NFD'));
  fs.mkdirSync(path.join(animals, 'sub'), { recursive: true });
  for (const f of ['고양이,냥이.jpg', '기린.png'.normalize('NFD'), '.DS_Store', 'notes.txt', '#bad.jpg', 'sub/x.jpg']) {
    fs.writeFileSync(path.join(animals, f), '');
  }
  fs.mkdirSync(path.join(root, '빈폴더'));
  fs.mkdirSync(path.join(root, '가구'));
  fs.writeFileSync(path.join(root, '가구', '의자.jpg'), '');
  return root;
}

test('buildIndex turns topic folders into an index', () => {
  const { index, warnings } = buildIndex(makeTree());

  assert.deepEqual(index.topics.map((t) => t.name), ['가구', '동물']);
  const animals = index.topics[1];
  assert.equal(animals.dir, '동물'.normalize('NFD'));
  assert.deepEqual(animals.images, [
    { file: '고양이,냥이.jpg', answers: ['고양이', '냥이'] },
    { file: '기린.png'.normalize('NFD'), answers: ['기린'] },
  ]);
  assert.equal(animals.images[1].answers[0], '기린'.normalize('NFC'));
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /#bad\.jpg/);
});

test('build-index can be imported without a script path (node -e)', () => {
  const script = `import(${JSON.stringify(new URL('../scripts/build-index.mjs', import.meta.url).href)})`;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

function makeTopics(spec) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pq-'));
  for (const [dir, files] of Object.entries(spec)) {
    fs.mkdirSync(path.join(root, dir));
    for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(root, dir, name), body);
  }
  return root;
}

const byName = (index, name) => index.topics.find((t) => t.name === name);

test('quiz.json without levels, points or counts gets the defaults', () => {
  const { index, errors } = buildIndex(makeTopics({ 기본: { 'a.jpg': '', '표지.png': '', 'quiz.json': '{"cover":"표지.png"}' } }));
  const t = byName(index, '기본');
  assert.deepEqual(t.levels, [4, 6, 8, 12, 16, 24, 32, 0]);
  assert.deepEqual(t.points, [100, 80, 65, 50, 35, 20, 10, 5]);
  assert.deepEqual(t.counts, [10, 20, 30, 50]);
  assert.deepEqual(errors, []);
});

test('every topic must name a cover image in quiz.json', () => {
  const { errors } = buildIndex(makeTopics({
    없음: { 'a.jpg': '' },
    빠짐: { 'b.jpg': '', 'quiz.json': '{"counts":[5]}' },
    널: { 'c.jpg': '', 'quiz.json': '{"cover":null}' },
    없는파일: { 'd.jpg': '', 'quiz.json': '{"cover":"표지.png"}' },
    이미지아님: { 'e.jpg': '', 'notes.txt': '', 'quiz.json': '{"cover":"notes.txt"}' },
    깨짐: { 'f.jpg': '', 'quiz.json': '{oops' },
    객체아님: { 'g.jpg': '', 'quiz.json': 'null' },
  }));
  const about = (name) => errors.filter((e) => e.startsWith(`${name}/`));
  for (const name of ['없음', '빠짐', '널', '없는파일', '이미지아님', '깨짐', '객체아님']) {
    assert.equal(about(name).length, 1, name);
  }
  assert.match(about('없음')[0], /파일이 없습니다/);
  assert.match(about('빠짐')[0], /cover로 표지/);
  assert.match(about('없는파일')[0], /표지\.png/);
});

test('build-index exits with an error and writes no index when a cover is missing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pq-cli-'));
  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.mkdirSync(path.join(dir, 'datasets', '표지없음'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'datasets', '표지없음', 'a.jpg'), '');
  fs.cpSync(new URL('../scripts/build-index.mjs', import.meta.url), path.join(dir, 'scripts', 'build-index.mjs'));
  fs.cpSync(new URL('../lib/', import.meta.url), path.join(dir, 'lib'), { recursive: true });
  const r = spawnSync(process.execPath, [path.join(dir, 'scripts', 'build-index.mjs')], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /표지없음\/quiz\.json/);
  assert.equal(fs.existsSync(path.join(dir, 'datasets', 'index.json')), false);
});

test('quiz.json sets levels, points, counts and cover; the cover leaves the quiz', () => {
  const { index, warnings } = buildIndex(makeTopics({
    탈것: {
      '버스.jpg': '',
      '표지.png': '',
      'quiz.json': '﻿{"levels":[4,8,16,0],"points":[100,60,30,5],"counts":[5,15],"cover":"표지.png"}\n',
    },
  }));
  const t = byName(index, '탈것');
  assert.deepEqual(t.levels, [4, 8, 16, 0]);
  assert.deepEqual(t.points, [100, 60, 30, 5]);
  assert.deepEqual(t.counts, [5, 15]);
  assert.equal(t.cover, '표지.png');
  assert.deepEqual(t.images.map((i) => i.file), ['버스.jpg']);
  assert.deepEqual(warnings, []);
});

test('invalid quiz.json fields fall back to defaults with warnings', () => {
  const { index, warnings } = buildIndex(makeTopics({
    A: { 'a.jpg': '', '표지.png': '', 'quiz.json': '{"levels":[8,4],"points":[1,2],"counts":[0],"cover":"표지.png"}' },
    C: { '표지.png': '', 'quiz.json': '{"cover":"표지.png"}' },
    D: { 'd.jpg': '', '표지.png': '', 'quiz.json': '{"levels":[4,0],"cover":"표지.png"}' },
    E: { 'e.jpg': '', '표지.png': '', 'quiz.json': '{"levels":[4,0,8],"points":[9,5,1],"cover":"표지.png"}' },
  }));
  for (const name of ['A', 'D', 'E']) {
    const t = byName(index, name);
    assert.deepEqual(t.levels, [4, 6, 8, 12, 16, 24, 32, 0], name);
    assert.deepEqual(t.points, [100, 80, 65, 50, 35, 20, 10, 5], name);
    assert.deepEqual(t.counts, [10, 20, 30, 50], name);
  }
  assert.equal(byName(index, 'C'), undefined);
  assert.equal(warnings.filter((w) => w.startsWith('A/')).length, 2);
  assert.equal(warnings.filter((w) => w.startsWith('D/')).length, 1);
  assert.equal(warnings.filter((w) => w.startsWith('E/')).length, 1);
});

test('quiz.json warnings name the actual problem; counts are sorted and unique', () => {
  const { index, warnings } = buildIndex(makeTopics({
    순서: { 'a.jpg': '', 'quiz.json': '{"levels":[8,4],"points":[1,2]}' },
    짝: { 'b.jpg': '', 'quiz.json': '{"levels":[4,0]}' },
    길이: { 'c.jpg': '', 'quiz.json': '{"levels":[4,0],"points":[1]}' },
    정렬: { 'd.jpg': '', 'quiz.json': '{"counts":[30,10,10]}' },
  }));
  const about = (name) => warnings.filter((w) => w.startsWith(`${name}/`));
  assert.match(about('순서')[0], /오름차순/);
  assert.match(about('짝')[0], /함께/);
  assert.match(about('길이')[0], /개수/);
  assert.deepEqual(about('정렬'), []);
  assert.deepEqual(byName(index, '정렬').counts, [10, 30]);
});

test('quiz.json counts keep at most four presets', () => {
  const { index, warnings } = buildIndex(makeTopics({
    많음: { 'a.jpg': '', 'quiz.json': '{"counts":[50,5,10,15,20,25]}' },
    딱맞음: { 'b.jpg': '', 'quiz.json': '{"counts":[5,10,15,20]}' },
  }));
  assert.deepEqual(byName(index, '많음').counts, [5, 10, 15, 20]);
  assert.match(warnings.find((w) => w.startsWith('많음/')), /최대 4개/);
  assert.deepEqual(byName(index, '딱맞음').counts, [5, 10, 15, 20]);
  assert.equal(warnings.filter((w) => w.startsWith('딱맞음/')).length, 0);
});

test('a songs.txt folder becomes a youtube topic with fixed clip levels', () => {
  const root = makeTopics({ 노래: {
    'songs.txt': '﻿# 광고\r\nA,에이 | _Ag9J8cBADQ\r\nB | x55nuYHo4D0 | 3\r\n',
    'quiz.json': '{ "counts": [3, 5], "levels": [4, 0], "points": [10, 1], "cover": "x.png" }',
    'x.png': '',
    '고양이.jpg': '',
  } });
  const { index } = buildIndex(root);
  const t = byName(index, '노래');
  assert.equal(t.kind, 'youtube');
  assert.deepEqual(t.levels, [0.5, 1, 2, 4, 8, 16]);
  assert.deepEqual(t.points, [100, 80, 60, 40, 20, 10]);
  assert.deepEqual(t.counts, [3, 5]);
  assert.equal(t.cover, 'x.png');
  assert.deepEqual(t.images.map((i) => i.file), ['_Ag9J8cBADQ@0', 'x55nuYHo4D0@3']);
});

test('bad song lines warn with the folder name; an all-bad songs.txt drops the topic', () => {
  const root = makeTopics({
    노래: { 'songs.txt': 'A | _Ag9J8cBADQ\nbroken line\n', '표지.png': '', 'quiz.json': '{"cover":"표지.png"}' },
    빈노래: { 'songs.txt': '# only comments\n', '표지.png': '', 'quiz.json': '{"cover":"표지.png"}' },
  });
  const { index, warnings } = buildIndex(root);
  assert.equal(byName(index, '노래').images.length, 1);
  assert.equal(byName(index, '빈노래'), undefined);
  assert.ok(warnings.some((w) => w.includes('노래/songs.txt') && w.includes('broken line')));
});

test('a song folder without a cover is a build error like any topic', () => {
  const { errors } = buildIndex(makeTopics({ 노래: { 'songs.txt': 'A | _Ag9J8cBADQ\n' } }));
  assert.ok(errors.some((e) => e.startsWith('노래/quiz.json')));
});

test('image topics carry no kind key', () => {
  assert.equal('kind' in buildIndex(makeTree()).index.topics[0], false);
});
