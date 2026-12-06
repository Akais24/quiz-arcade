# YouTube Song Quiz Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A topic folder with `songs.txt` becomes a song topic: hidden YouTube clips that lengthen per step (0.5s → 16s), scored and reviewed through the existing pixel-quiz flow.

**Architecture:** `lib/quiz.mjs` parses song lines; `scripts/build-index.mjs` turns a `songs.txt` folder into a topic with `kind: "youtube"` and fixed clip levels. `app.js` swaps the canvas for one reused `YT.Player` under a cover button when the topic is a song topic; every other part of the round (setup dialog, scoring, give-up, results, best score) is shared. `tools/check-songs.mjs` loads every song in a real embedded player to catch blocked videos.

**Tech Stack:** vanilla ES modules, YouTube IFrame Player API, Node 22 stdlib (`node:test`), Playwright (already in `tools/`).

**Spec:** `docs/superpowers/specs/2026-12-06-youtube-quiz-design.md`

**Workspace:** `.worktrees/youtube-quiz` (branch `youtube-quiz`).

**Reference prototype:** `.worktrees/spike-youtube-quiz` (uncommitted, `git -C .worktrees/spike-youtube-quiz diff`) has working versions of Tasks 1–3. Read it for the player state handling; do not copy its untested parts blindly, and never copy its `datasets/블루 아카이브 OST/`.

## Global Constraints

- Clip levels (seconds) `[0.5, 1, 2, 4, 8, 16]`, points `[100, 80, 60, 40, 20, 10]`; fixed, not configurable by `quiz.json`.
- `quiz.json` `counts` applies to song topics; its `levels`, `points`, `cover` are ignored there.
- Image topics and their `index.json` entries are unchanged (no `kind` key); existing tests keep passing.
- Song item shape in `index.json`: `{ file: "<id>@<start>", youtube: "<11-char id>", start: <number>, answers: [...] }`.
- Thumbnail URL: `https://i.ytimg.com/vi/<id>/mqdefault.jpg`.
- One `YT.Player`, playerVars `{ controls: 0, disablekb: 1, playsinline: 1, rel: 0, iv_load_policy: 3, fs: 0 }`. No prefetch of the next song.
- Ad rule, verbatim, first line of every committed `songs.txt` and stated in README: `# 광고가 붙지 않는 영상만 넣으세요. 광고가 나오면 구간 재생 타이밍이 깨집니다.`
- Never commit a Blue Archive (or other subculture) song list; the repo is public.
- No new dependencies. No code comments (CLAUDE.md keep-list only).
- UI copy: button `더 길게` (song topics), cover `▶ {n}초 듣기` / `♪ 재생 중`, step `{n}초 · 오답 {k}회`, revealed step `전체 · 오답 {k}회`, result step `{n}초에서`, topic meta `노래 {n}곡`.

## Review Focus

1. `songs.txt` saved with a BOM or CRLF line endings must parse every line (Task 2 test).
2. Link variants with extra params (`watch?v=ID&t=30s`, `youtu.be/ID?si=x`, `/shorts/ID`, `/embed/ID`) must yield the ID; a non-numeric or negative start is a bad line, not `NaN` (Task 1 test).
3. The IFrame API script fails to load (offline, blocked) → round must not hang: go home with `YouTube를 불러오지 못했습니다.` (Task 3 manual check).
4. Every song in a round blocked → home with the existing "couldn't load" message, not a frozen screen (Task 3 manual check).
5. Leaving a round mid-clip (brand button, result → topic pick, image topic next) → audio stops and the canvas comes back for image topics (Task 3 manual check).

---

### Task 1: Song line rules

**Files:**
- Modify: `lib/quiz.mjs`
- Test: `test/quiz.test.mjs`

**Interfaces:**
- Produces: `CLIP_SECONDS`, `CLIP_POINTS`, `SONGS_FILE = 'songs.txt'`; `parseSongLine(line: string) → null | { error: string } | { file, youtube, start, answers }`; `youtubeThumbnail(id: string) → string`.

- [ ] **Step 1: Write the failing tests**

```js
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
```

- [ ] **Step 2: Run `make test`** — Expected: FAIL, `parseSongLine` not exported.
- [ ] **Step 3: Implement in `lib/quiz.mjs`.** NFC-normalize, split on `|`, answers split on `,` like `parseFileName`. ID: `/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/`, else a bare `^[\w-]{11}$`. Start: empty → 0; otherwise must be a finite number ≥ 0, else `{ error: <trimmed line> }`.
- [ ] **Step 4: Run `make test`** — Expected: all pass.
- [ ] **Step 5: Commit** `feat: parse song lines for YouTube topics`

---

### Task 2: Song topics in the index

**Files:**
- Modify: `scripts/build-index.mjs`
- Test: `test/build-index.test.mjs` (reuse `makeTopics`, `byName`)

**Interfaces:**
- Consumes: Task 1 exports.
- Produces: topic `{ dir, name, kind: 'youtube', images: SongItem[], levels: CLIP_SECONDS, points: CLIP_POINTS, counts, cover: null }`.

- [ ] **Step 1: Write the failing tests**

```js
test('a songs.txt folder becomes a youtube topic with fixed clip levels', () => {
  const root = makeTopics({ 노래: {
    'songs.txt': '﻿# 광고\r\nA,에이 | _Ag9J8cBADQ\r\nB | x55nuYHo4D0 | 3\r\n',
    'quiz.json': '{ "counts": [3, 5], "levels": [4, 0], "points": [10, 1], "cover": "x.png" }',
    'x.png': '', '고양이.jpg': '',
  } });
  const { index } = buildIndex(root);
  const t = byName(index, '노래');
  assert.equal(t.kind, 'youtube');
  assert.deepEqual(t.levels, [0.5, 1, 2, 4, 8, 16]);
  assert.deepEqual(t.points, [100, 80, 60, 40, 20, 10]);
  assert.deepEqual(t.counts, [3, 5]);
  assert.equal(t.cover, null);
  assert.deepEqual(t.images.map((i) => i.file), ['_Ag9J8cBADQ@0', 'x55nuYHo4D0@3']);
});

test('bad song lines warn with the folder name; an all-bad songs.txt drops the topic', () => {
  const root = makeTopics({ 노래: { 'songs.txt': 'A | _Ag9J8cBADQ\nbroken line\n' }, 빈노래: { 'songs.txt': '# only comments\n' } });
  const { index, warnings } = buildIndex(root);
  assert.equal(byName(index, '노래').images.length, 1);
  assert.equal(byName(index, '빈노래'), undefined);
  assert.ok(warnings.some((w) => w.includes('노래/songs.txt') && w.includes('broken line')));
});

test('image topics carry no kind key', () => {
  assert.equal('kind' in buildIndex(makeTree()).index.topics[0], false);
});
```

- [ ] **Step 2: Run `make test`** — Expected: the first two FAIL.
- [ ] **Step 3: Implement.** In the topic loop, after `readConfig`: if `files` includes `SONGS_FILE`, read it, strip a leading `﻿`, split on `/\r?\n/`, map `parseSongLine`; push `${dir}/songs.txt: 정답이나 영상 ID를 읽지 못해 제외했습니다 (${line})` (NFC) for each `error`; push the topic only if it has songs; `continue` so the folder's images are skipped. Spread `config` first, then override `levels`, `points`, `cover`.
- [ ] **Step 4: Run `make test`** — Expected: all pass.
- [ ] **Step 5: Commit** `feat: build song topics from songs.txt`

---

### Task 3: Hidden YouTube clips on the play screen

**Files:**
- Modify: `index.html` (inside `.stage`, after `#board`: `<div id="tube" class="tube" hidden><div id="yt"></div><button id="listen" class="listen" type="button"></button></div>`)
- Modify: `style.css` (`#board[hidden]`, `.tube[hidden]` → `display: none`; `.tube` 16:9 relative box; iframe fills it; `.listen` covers it fully and opaquely; `.tube.playing` shows `♪ 재생 중`; `.tube.revealed .listen` hidden)
- Modify: `app.js`

**Interfaces:**
- Consumes: `youtubeThumbnail`, topic `kind`, song items (Task 2).
- Produces (module-internal): `isTube(topic) → boolean`; `itemUrl(topic, item) → string` (thumbnail for songs, `imageUrl` otherwise; replaces every `imageUrl(topic.dir, item.file)` call, including topic thumbnails and result rows); `youtubeMedia(item) → { kind: 'youtube', start(), stop(), play(seconds): Promise<void>, reveal(): Promise<void> }`, returned by `loadItem` via `Promise.resolve` so the round's existing load/prefetch path is untouched.

Behavior to implement (spec "플레이 화면", "구간 재생", "재생할 수 없는 영상"):
- API loaded once by injecting `https://www.youtube.com/iframe_api` and awaiting `onYouTubeIframeAPIReady`; script `onerror` → `goHome('YouTube를 불러오지 못했습니다.')`.
- `start()` cues: mute → `loadVideoById({ videoId, startSeconds })` → on first `PLAYING` pause and `seekTo(start, true)`; store the promise as the "ready" gate.
- `play(seconds)`: await ready; ignore if the round moved on or is revealed; clear the previous clip timer; `seekTo(start)`, `unMute()`, `playVideo()`; start the timer at the next `PLAYING` state, not at the call; on timeout pause and clear the playing class.
- `reveal()`: clear timer, add `revealed`, seek to start, unmute, play.
- `stop()`: clear timer and pending `PLAYING` waiter, remove `playing`/`revealed`, pause.
- `onError` while the current song is not revealed: `stop()`, splice it from `round.items`, call `loadCurrent()`.
- `beginQuestion`: toggle `#board`/`#tube` hidden by media kind; size the canvas only for images; for songs call `media.play(levels[0])` after `start()`.
- `renderPlay`: skip `drawBoard` for songs; set cover text, sharpen label, step text per Global Constraints.
- Sharpen click on a song topic plays the new step's length; `#listen` click replays the current length and refocuses the guess box.
- `reveal(correct)` calls `media.reveal()` for songs; `stepLabel` returns `{n}초에서`; topic card and setup dialog meta use `노래 {n}곡`.

- [ ] **Step 1: Implement the markup, styles, and `app.js` changes above.**
- [ ] **Step 2: Run `make test`** — Expected: all pass (no regressions).
- [ ] **Step 3: Manual check** with a temporary local song folder (not committed) holding one blocked line `Blocked | S3x9xVTaST8` and two playable lines (`x55nuYHo4D0`, `_Ag9J8cBADQ`): `make run`, then in a real browser confirm — first clip sounds after 시작; 더 길게 lengthens and replays; wrong answers stack; reveal shows the video with sound; the blocked song is skipped (progress shows 2 total); brand button mid-clip silences audio; an image topic afterwards shows the canvas; result rows show thumbnails and `…초에서`. Also block `www.youtube.com` in DevTools request blocking and confirm Review Focus 3, and a folder with only the blocked line for Review Focus 4. Delete the temporary folder.
- [ ] **Step 4: Commit** `feat: play song topics as hidden YouTube clips`

---

### Task 4: check-songs tool

**Files:**
- Create: `tools/check-songs.mjs`
- Modify: `tools/package.json` (`"check-songs": "node check-songs.mjs"`)

**Interfaces:**
- Consumes: served `datasets/index.json` (song topics only).

- [ ] **Step 1: Implement.** Follow `tools/readme-images.mjs`: `BASE_URL` default `http://localhost:9000/`, the same "run make run first" error, `chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--autoplay-policy=no-user-gesture-required'] })`. Open `BASE`, load the IFrame API in the page, create one muted player, and for each song call `loadVideoById` and wait up to 10 s for `PLAYING` (OK), `onError` (error code), or timeout. Print one line per song: topic, first answer, id, result. Exit 1 if any song is not OK.
- [ ] **Step 2: Verify.** With the Task 3 temporary folder restored, `make run`, then `cd tools && npm run check-songs` — Expected: the two playable songs `OK`, `S3x9xVTaST8` reported with `150`, exit code 1. Delete the folder again.
- [ ] **Step 3: Commit** `feat: add a check for songs whose embed playback is blocked`

---

### Task 5: Sample song topic and README

**Files:**
- Create: `datasets/노래 샘플/songs.txt` (exact content from the spec section "샘플 데이터셋")
- Create: `datasets/노래 샘플/quiz.json` → `{ "counts": [3, 5, 7] }`
- Modify: `README.md`

- [ ] **Step 1: Create the sample files.** For each of the 7 songs, listen to its first seconds; if there is silence or a title card before the music, add a start second.
- [ ] **Step 2: Run** `make run`, then `cd tools && npm run check-songs` — Expected: 7 × OK, exit 0.
- [ ] **Step 3: Update README.** Add a "노래 주제" section next to "데이터셋 추가하기": the `songs.txt` line format and rules table (spec "데이터셋"), the ad rule as a stated requirement, the hint that a blocked video often has another official upload of the same song that plays, the clip/point table (`0.5초 100` … `16초 10`), and `npm run check-songs` (with the existing tools setup steps). Mention the first-clip autoplay fallback (`▶ 듣기`).
- [ ] **Step 4: Run `make test`** — Expected: all pass.
- [ ] **Step 5: Commit** `docs: add a classical song sample and document song topics`
