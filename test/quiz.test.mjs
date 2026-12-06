import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEVELS, POINTS, DEFAULT_COUNTS, countChoices, parseCount, parseFileName, isCorrect, mosaicSize, pickRound, imageUrl, bestKey,
  mediaKind, animatedImageType, parseSongLine, youtubeThumbnail, topicCategory, filterTopics, youtubeWatchUrl } from '../lib/quiz.mjs';

test('parseFileName splits aliases, drops # suffix, trims, and rejects unsupported extensions', () => {
  assert.deepEqual(parseFileName('고양이,냥이, cat.jpg'), ['고양이', '냥이', 'cat']);
  assert.deepEqual(parseFileName('고양이#2.PNG'), ['고양이']);
  assert.deepEqual(parseFileName(' 에펠탑 ,, .webp'), ['에펠탑']);
  assert.deepEqual(parseFileName('#only.jpg'), []);
  assert.equal(parseFileName('notes.txt'), null);
  assert.equal(parseFileName('noext'), null);
});

test('parseFileName returns NFC answers for NFD file names', () => {
  const answers = parseFileName('고양이.jpg'.normalize('NFD'));
  assert.deepEqual(answers, ['고양이']);
  assert.equal(answers[0], '고양이'.normalize('NFC'));
});

test('isCorrect ignores spacing, case, punctuation and Unicode form', () => {
  assert.equal(isCorrect('에펠 탑!', ['에펠탑']), true);
  assert.equal(isCorrect('CAT', ['고양이', 'cat']), true);
  assert.equal(isCorrect('개', ['고양이']), false);
  assert.equal(isCorrect('  ?! ', ['?!']), false);
  assert.equal(isCorrect('고양이'.normalize('NFD'), ['고양이']), true);
});

test('mosaicSize keeps aspect ratio with the long side equal to the level', () => {
  assert.equal(mosaicSize(0, 400, 300), null);
  assert.deepEqual(mosaicSize(1, 400, 300), { cols: 1, rows: 1 });
  assert.deepEqual(mosaicSize(8, 400, 300), { cols: 8, rows: 6 });
  assert.deepEqual(mosaicSize(8, 300, 400), { cols: 6, rows: 8 });
  assert.deepEqual(mosaicSize(4, 2000, 50), { cols: 4, rows: 1 });
  assert.deepEqual(mosaicSize(64, 20, 10), { cols: 64, rows: 32 });
});

test('levels start at 4 cells and end at the original', () => {
  assert.deepEqual(LEVELS, [4, 6, 8, 12, 16, 24, 32, 0]);
});

test('default points match the levels one to one', () => {
  assert.deepEqual(POINTS, [100, 80, 65, 50, 35, 20, 10, 5]);
  assert.equal(POINTS.length, LEVELS.length);
});

test('default round sizes', () => {
  assert.deepEqual(DEFAULT_COUNTS, [10, 20, 30, 50]);
});

test('pickRound caps at the available items and does not mutate input', () => {
  const items = [1, 2, 3];
  assert.equal(pickRound(items, 10).length, 3);
  assert.equal(pickRound(items, 2).length, 2);
  assert.deepEqual([...pickRound(items, 3)].sort(), [1, 2, 3]);
  assert.deepEqual(items, [1, 2, 3]);
});

test('imageUrl encodes each path segment', () => {
  assert.equal(
    imageUrl('동물', '고양이,냥이#2 a.jpg'),
    'datasets/%EB%8F%99%EB%AC%BC/%EA%B3%A0%EC%96%91%EC%9D%B4%2C%EB%83%A5%EC%9D%B4%232%20a.jpg',
  );
});

test('bestKey uses topic and count', () => {
  assert.equal(bestKey('동물', 10), 'quiz-arcade:best:동물:10');
});

test('parseFileName accepts video and APNG files', () => {
  assert.deepEqual(parseFileName('공,ball.mp4'), ['공', 'ball']);
  assert.deepEqual(parseFileName('파도.WEBM'), ['파도']);
  assert.deepEqual(parseFileName('불꽃.apng'), ['불꽃']);
  assert.equal(parseFileName('영상.mov'), null);
});

test('mediaKind tells videos from images, also for encoded URLs', () => {
  assert.equal(mediaKind('공,ball.mp4'), 'video');
  assert.equal(mediaKind('datasets/%EA%B3%B5/%EA%B3%B5.WebM'), 'video');
  assert.equal(mediaKind('고양이.gif'), 'image');
  assert.equal(mediaKind('고양이.jpg'), 'image');
  assert.equal(mediaKind('notes.txt'), null);
});

test('animatedImageType returns a MIME type only for formats that can animate', () => {
  assert.equal(animatedImageType('a.gif'), 'image/gif');
  assert.equal(animatedImageType('a.WEBP'), 'image/webp');
  assert.equal(animatedImageType('a.png'), 'image/png');
  assert.equal(animatedImageType('a.apng'), 'image/apng');
  assert.equal(animatedImageType('a.avif'), 'image/avif');
  assert.equal(animatedImageType('a.jpg'), null);
  assert.equal(animatedImageType('a.mp4'), null);
});

test('countChoices picks the first usable preset or falls back to custom', () => {
  assert.deepEqual(countChoices([3, 6], 6), {
    presets: [{ count: 3, enabled: true }, { count: 6, enabled: true }], initial: 3, custom: 6,
  });
  assert.deepEqual(countChoices([10, 20], 6).presets.map((p) => p.enabled), [false, false]);
  assert.equal(countChoices([10, 20], 6).initial, 'custom');
  assert.equal(countChoices([10, 20], 6).custom, 6);
  assert.equal(countChoices([10, 20], 42).custom, 10);
  assert.equal(countChoices([30, 10], 20).initial, 10);
});

test('parseCount accepts whole numbers from 1 to the image count', () => {
  assert.equal(parseCount('5', 6), 5);
  assert.equal(parseCount(' 6 ', 6), 6);
  assert.equal(parseCount('1', 6), 1);
  for (const bad of ['', '0', '7', '2.5', '-1', 'abc', '1e1']) assert.equal(parseCount(bad, 6), null, bad);
});

test('parseSongLine reads answers, id or link, and optional start', () => {
  assert.deepEqual(parseSongLine('Pixel Time, 픽셀 타임 | https://www.youtube.com/watch?v=x55nuYHo4D0&t=30s | 12.5'),
    { file: 'x55nuYHo4D0@12.5', youtube: 'x55nuYHo4D0', start: 12.5, answers: ['Pixel Time', '픽셀 타임'] });
  assert.equal(parseSongLine('A | https://youtu.be/_Ag9J8cBADQ?si=abc').youtube, '_Ag9J8cBADQ');
  assert.equal(parseSongLine('A | https://www.youtube.com/shorts/_Ag9J8cBADQ').youtube, '_Ag9J8cBADQ');
  assert.equal(parseSongLine('A | https://www.youtube.com/embed/_Ag9J8cBADQ').youtube, '_Ag9J8cBADQ');
  assert.deepEqual(parseSongLine('A | _Ag9J8cBADQ'), { file: '_Ag9J8cBADQ@0', youtube: '_Ag9J8cBADQ', start: 0, answers: ['A'] });
});

test('parseSongLine skips comments and blanks, flags bad lines', () => {
  assert.equal(parseSongLine('# 광고가 붙지 않는 영상만'), null);
  assert.equal(parseSongLine('   '), null);
  assert.ok(parseSongLine('No link |').error);
  assert.ok(parseSongLine(' | _Ag9J8cBADQ').error);
  assert.ok(parseSongLine('A | _Ag9J8cBADQ | abc').error);
  assert.ok(parseSongLine('A | _Ag9J8cBADQ | -3').error);
  assert.equal(parseSongLine('고양이'.normalize('NFD') + ' | _Ag9J8cBADQ').answers[0], '고양이');
});

test('youtubeThumbnail builds the mqdefault URL', () => {
  assert.equal(youtubeThumbnail('x55nuYHo4D0'), 'https://i.ytimg.com/vi/x55nuYHo4D0/mqdefault.jpg');
});

test('parseSongLine takes the start from a t= link parameter when no start is written', () => {
  assert.equal(parseSongLine('A | https://youtu.be/_Ag9J8cBADQ?si=abc&t=12').start, 12);
  assert.equal(parseSongLine('A | https://www.youtube.com/watch?v=x55nuYHo4D0&t=90s').start, 90);
  assert.equal(parseSongLine('A | https://www.youtube.com/watch?v=x55nuYHo4D0&t=1m30s').start, 90);
  assert.equal(parseSongLine('A | https://www.youtube.com/watch?t=1h2m3s&v=x55nuYHo4D0').start, 3723);
  assert.equal(parseSongLine('A | https://www.youtube.com/watch?v=x55nuYHo4D0&t=30s | 5').start, 5);
  assert.equal(parseSongLine('A | https://youtu.be/_Ag9J8cBADQ?t=12').file, '_Ag9J8cBADQ@12');
  assert.ok(parseSongLine('A | https://youtu.be/_Ag9J8cBADQ?t=abc').error);
});

test('topicCategory names the quiz kind shown before a topic name', () => {
  assert.equal(topicCategory({ name: '동물' }), '픽셀 퀴즈');
  assert.equal(topicCategory({ name: '노래', kind: 'youtube' }), '1초 퀴즈');
});

test('filterTopics keeps topics of the chosen category whose name contains the query', () => {
  const topics = [
    { name: '블루아카이브 메모리얼' },
    { name: '블루아카이브 OST', kind: 'youtube' },
    { name: '명조 스플래시 아트' },
  ];
  const names = (filter) => filterTopics(topics, filter).map((t) => t.name);
  assert.deepEqual(names({ category: '', query: '' }), ['블루아카이브 메모리얼', '블루아카이브 OST', '명조 스플래시 아트']);
  assert.deepEqual(names({ category: '1초 퀴즈', query: '' }), ['블루아카이브 OST']);
  assert.deepEqual(names({ category: '픽셀 퀴즈', query: '블루 아카이브' }), ['블루아카이브 메모리얼']);
  assert.deepEqual(names({ category: '', query: 'ost' }), ['블루아카이브 OST']);
  assert.deepEqual(names({ category: '1초 퀴즈', query: '명조' }), []);
});

test('youtubeWatchUrl links the song at its start second', () => {
  assert.equal(youtubeWatchUrl({ youtube: '_Ag9J8cBADQ', start: 0 }), 'https://youtu.be/_Ag9J8cBADQ');
  assert.equal(youtubeWatchUrl({ youtube: 'x55nuYHo4D0', start: 12.7 }), 'https://youtu.be/x55nuYHo4D0?t=12');
});
