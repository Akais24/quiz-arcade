import {
  countChoices, parseCount, imageUrl, bestKey, mosaicSize, isCorrect, normalizeAnswer, pickRound,
  mediaKind, animatedImageType, youtubeThumbnail, youtubeWatchUrl, topicCategory, filterTopics, CATEGORIES,
} from './lib/quiz.mjs';

const $ = (id) => document.getElementById(id);
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

export const state = { index: null };

const isTube = (topic) => topic.kind === 'youtube';
const categorizedName = (topic) => `[${topicCategory(topic)}] ${topic.name}`;
const unitLabel = (topic) => (isTube(topic) ? `노래 ${topic.images.length}곡` : `이미지 ${topic.images.length}장`);

function itemUrl(topic, item) {
  return item.youtube ? youtubeThumbnail(item.youtube) : imageUrl(topic.dir, item.file);
}

const YOUTUBE_TIMEOUT_MS = 10000;
const PLAYING_TIMEOUT_MS = 8000;
let youtubeApi = null;
let playerReady = null;
let player = null;
const tube = { ready: null, waiter: null, clipTimer: 0 };

class Superseded extends Error {}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}

function loadYouTubeApi() {
  youtubeApi ??= new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = resolve;
    const script = el('script', { src: 'https://www.youtube.com/iframe_api' });
    script.onerror = () => {
      youtubeApi = null;
      script.remove();
      reject(new Error('YouTube API'));
    };
    document.head.append(script);
  });
  return youtubeApi;
}

function markCurrentSongUnplayable() {
  if (round?.media?.kind === 'youtube') round.media.markUnplayable();
}

function createPlayer() {
  return new Promise((resolve) => {
    const p = new YT.Player('yt', {
      playerVars: { controls: 0, disablekb: 1, playsinline: 1, rel: 0, iv_load_policy: 3, fs: 0 },
      events: {
        onReady: () => resolve(p),
        onStateChange: (e) => {
          if (e.data === YT.PlayerState.PLAYING) settleWaiter();
        },
        onError: markCurrentSongUnplayable,
      },
    });
  });
}

function getPlayer() {
  playerReady ??= withTimeout(loadYouTubeApi().then(createPlayer), YOUTUBE_TIMEOUT_MS).then(
    (p) => {
      player = p;
      return p;
    },
    (e) => {
      playerReady = null;
      throw e;
    },
  );
  return playerReady;
}

function settleWaiter() {
  const waiter = tube.waiter;
  tube.waiter = null;
  waiter?.resolve();
}

function cancelWaiter() {
  const waiter = tube.waiter;
  tube.waiter = null;
  waiter?.reject(new Superseded());
}

function waitForPlaying(action) {
  cancelWaiter();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (tube.waiter === waiter) tube.waiter = null;
      reject(new Error('timeout'));
    }, PLAYING_TIMEOUT_MS);
    const waiter = {
      resolve: () => { clearTimeout(timer); resolve(); },
      reject: (e) => { clearTimeout(timer); reject(e); },
    };
    tube.waiter = waiter;
    action();
  });
}

async function cueSong(p, item) {
  p.mute();
  await waitForPlaying(() => p.loadVideoById({ videoId: item.youtube, startSeconds: item.start }));
  p.pauseVideo();
  p.seekTo(item.start, true);
  return p;
}

function youtubeMedia(item) {
  const isCurrent = () => round?.media === media;
  const ready = async () => {
    const p = await tube.ready.catch(() => null);
    return p && isCurrent() ? p : null;
  };
  const media = {
    kind: 'youtube',
    unplayable: false,
    start() {
      tube.ready = getPlayer().then(
        (p) => cueSong(p, item).catch((e) => {
          if (!(e instanceof Superseded) && isCurrent()) media.markUnplayable();
          throw e;
        }),
        (e) => {
          if (isCurrent()) media.markUnplayable();
          throw e;
        },
      );
      tube.ready.catch(() => {});
    },
    stop() {
      clearTimeout(tube.clipTimer);
      cancelWaiter();
      $('tube').classList.remove('playing', 'revealed', 'unplayable');
      player?.stopVideo();
    },
    markUnplayable() {
      media.unplayable = true;
      clearTimeout(tube.clipTimer);
      cancelWaiter();
      player?.stopVideo();
      $('watch-link').href = $('watch-link').textContent = youtubeWatchUrl(item);
      $('tube').classList.remove('playing');
      $('tube').classList.add('unplayable');
    },
    async play(seconds) {
      const p = await ready();
      if (!p || round.revealed || media.unplayable) return;
      clearTimeout(tube.clipTimer);
      p.pauseVideo();
      p.seekTo(item.start, true);
      p.unMute();
      $('tube').classList.add('playing');
      try {
        await waitForPlaying(() => p.playVideo());
      } catch (e) {
        if (!(e instanceof Superseded) && isCurrent()) media.markUnplayable();
        return;
      }
      if (!isCurrent() || round.revealed) return;
      tube.clipTimer = setTimeout(() => {
        p.pauseVideo();
        $('tube').classList.remove('playing');
      }, seconds * 1000);
    },
    async reveal() {
      const p = await ready();
      if (!p || media.unplayable) return;
      clearTimeout(tube.clipTimer);
      cancelWaiter();
      $('tube').classList.remove('playing');
      $('tube').classList.add('revealed');
      p.seekTo(item.start, true);
      p.unMute();
      p.playVideo();
    },
  };
  return media;
}

export function show(screenId) {
  for (const id of ['start', 'play', 'result']) $(id).hidden = id !== screenId;
  window.scrollTo(0, 0);
}

export function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`이미지를 불러오지 못했습니다: ${url}`));
    img.src = url;
  });
}

function staticMedia(img) {
  return { el: img, width: img.naturalWidth, height: img.naturalHeight, start() {}, stop() {} };
}

function loadVideo(url) {
  return new Promise((resolve, reject) => {
    const video = el('video', { muted: true, loop: true, playsInline: true, preload: 'auto', src: url });
    let raf = 0;
    video.addEventListener('loadeddata', () => resolve({
      el: video,
      width: video.videoWidth,
      height: video.videoHeight,
      start(onFrame) {
        video.play().catch(() => {});
        const tick = () => {
          onFrame();
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      },
      stop() {
        cancelAnimationFrame(raf);
        video.pause();
      },
    }), { once: true });
    video.addEventListener('error', () => reject(new Error(`동영상을 불러오지 못했습니다: ${url}`)), { once: true });
  });
}

function frameDelay(frame) {
  const ms = (frame.duration ?? 0) / 1000;
  return ms < 20 ? 100 : ms;
}

async function loadDecodedImage(url, type) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`이미지를 불러오지 못했습니다: ${url}`);
  const decoder = new ImageDecoder({ data: await res.arrayBuffer(), type });
  await Promise.all([decoder.tracks.ready, decoder.completed]);
  const { frameCount } = decoder.tracks.selectedTrack;
  let index = 0;
  let timer = 0;
  let playing = false;
  let closed = false;
  const first = (await decoder.decode({ frameIndex: 0 })).image;
  const media = {
    el: first,
    width: first.displayWidth,
    height: first.displayHeight,
    start(onFrame) {
      if (frameCount < 2) return;
      playing = true;
      const advance = async () => {
        index = (index + 1) % frameCount;
        let frame;
        try {
          frame = (await decoder.decode({ frameIndex: index })).image;
        } catch {
          return;
        }
        if (!playing) {
          frame.close();
          return;
        }
        media.el.close();
        media.el = frame;
        onFrame();
        timer = setTimeout(advance, frameDelay(frame));
      };
      timer = setTimeout(advance, frameDelay(media.el));
    },
    stop() {
      if (closed) return;
      closed = true;
      playing = false;
      clearTimeout(timer);
      media.el.close();
      decoder.close();
    },
  };
  return media;
}

async function loadStill(url) {
  return staticMedia(await loadImage(url));
}

export async function loadMedia(url) {
  if (mediaKind(url) === 'video') return loadVideo(url);
  const type = animatedImageType(url);
  if (type && 'ImageDecoder' in window && await ImageDecoder.isTypeSupported(type)) {
    return loadDecodedImage(url, type).catch(() => loadStill(url));
  }
  return loadStill(url);
}

export function readBest(topic, count) {
  try {
    const v = localStorage.getItem(bestKey(topic, count));
    return v === null ? null : Number(v);
  } catch {
    return null;
  }
}

export function writeBest(topic, count, score) {
  const prev = readBest(topic, count);
  if (prev !== null && prev >= score) return false;
  try {
    localStorage.setItem(bestKey(topic, count), String(score));
    return true;
  } catch {
    return false;
  }
}

function showStartMessage(text) {
  $('start-message').textContent = text;
  $('start-message').hidden = !text;
}

function topicThumbnail(topic) {
  return mediaThumbnail(imageUrl(topic.dir, topic.cover));
}

const topicFilter = { category: '', query: '' };

function renderCategories() {
  for (const b of $('categories').children) {
    b.setAttribute('aria-checked', String(b.dataset.category === topicFilter.category));
  }
}

function initTopicFilter() {
  $('categories').replaceChildren(...['', ...CATEGORIES].map((category) => {
    const button = el('button', { type: 'button', textContent: category || '전체' });
    button.setAttribute('role', 'radio');
    button.dataset.category = category;
    button.addEventListener('click', () => {
      topicFilter.category = category;
      renderCategories();
      renderTopics();
    });
    return button;
  }));
  renderCategories();
  $('search').addEventListener('input', () => {
    topicFilter.query = $('search').value;
    renderTopics();
  });
}

function renderTopics() {
  const topics = filterTopics(state.index.topics, topicFilter);
  $('no-topics').hidden = topics.length > 0;
  $('topics').replaceChildren(...topics.map((topic) => {
    const thumbnail = topicThumbnail(topic);
    thumbnail.setAttribute('aria-hidden', 'true');
    const card = el('button', { type: 'button', className: 'topic' },
      thumbnail,
      el('span', { className: 'info' },
        el('span', { className: 'name', textContent: categorizedName(topic) }),
        el('span', { className: 'meta', textContent: unitLabel(topic) })));
    card.addEventListener('click', () => openSetup(topic));
    return card;
  }));
}

const setup = { topic: null, choice: 'custom' };

function selectedCount() {
  if (setup.choice !== 'custom') return setup.choice;
  return parseCount($('setup-value').value, setup.topic.images.length);
}

function renderSetup() {
  for (const b of $('setup-counts').children) {
    b.setAttribute('aria-checked', String(b.dataset.choice === String(setup.choice)));
  }
  $('setup-custom').hidden = setup.choice !== 'custom';
  const count = selectedCount();
  $('setup-start').disabled = count === null;
  $('setup-start').textContent = count === null
    ? `1~${setup.topic.images.length} 사이로 입력하세요`
    : `${count}문제 시작`;
}

function choiceButton(choice, label, note) {
  const button = el('button', { type: 'button' }, label, el('small', { textContent: note }));
  button.setAttribute('role', 'radio');
  button.dataset.choice = String(choice);
  button.addEventListener('click', () => {
    setup.choice = choice;
    renderSetup();
    if (choice === 'custom') $('setup-value').select();
  });
  return button;
}

function openSetup(topic) {
  const total = topic.images.length;
  const { presets, initial, custom } = countChoices(topic.counts, total);
  Object.assign(setup, { topic, choice: initial });
  Object.assign($('setup-value'), { max: total, value: custom });
  $('setup-thumb').replaceChildren(topicThumbnail(topic));
  $('setup-name').textContent = categorizedName(topic);
  $('setup-total').textContent = unitLabel(topic);
  $('setup-range').textContent = `직접 입력 (1~${total})`;
  $('setup-counts').replaceChildren(
    ...presets.map(({ count, enabled }) => {
      const best = readBest(topic.name, count);
      const button = choiceButton(count, String(count), best === null ? '' : `최고 ${best}`);
      button.disabled = !enabled;
      return button;
    }),
    choiceButton('custom', '직접', ''),
  );
  renderSetup();
  $('setup').showModal();
}

const BOARD_MAX_SIDE = 720;

export let round = null;

export function pixelate(media, cols, rows) {
  let src = media.el;
  let w = media.width;
  let h = media.height;
  while (w / 2 >= cols && h / 2 >= rows) {
    const c = el('canvas', { width: Math.max(cols, Math.floor(w / 2)), height: Math.max(rows, Math.floor(h / 2)) });
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, c.width, c.height);
    src = c;
    w = c.width;
    h = c.height;
  }
  const out = el('canvas', { width: cols, height: rows });
  const g = out.getContext('2d');
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, cols, rows);
  return out;
}

const isTouch = () => matchMedia('(pointer: coarse)').matches;
const KEYBOARD_SETTLE_MS = 350;
const KEYBOARD_RESIZE_QUIET_MS = 150;

function focusGuess() {
  if (!isTouch()) $('guess').focus();
}

function alignPlayAboveKeyboard() {
  $('play').scrollIntoView({ block: 'start' });
  const viewport = window.visualViewport;
  if (viewport && $('guess').getBoundingClientRect().bottom > viewport.offsetTop + viewport.height) {
    $('guess').scrollIntoView({ block: 'end' });
  }
}

let keyboardTimer = 0;

function alignAfterKeyboardSettles(delay = KEYBOARD_RESIZE_QUIET_MS) {
  clearTimeout(keyboardTimer);
  keyboardTimer = setTimeout(alignPlayAboveKeyboard, delay);
}

function followKeyboard() {
  if (!isTouch()) return;
  alignAfterKeyboardSettles(KEYBOARD_SETTLE_MS);
  window.visualViewport?.addEventListener('resize', alignAfterKeyboardSettles);
}

function stopFollowingKeyboard() {
  clearTimeout(keyboardTimer);
  window.visualViewport?.removeEventListener('resize', alignAfterKeyboardSettles);
}

function lastStep() {
  return round.topic.levels.length - 1;
}

function loadItem(item) {
  item.promise ??= item.youtube ? Promise.resolve(youtubeMedia(item)) : loadMedia(itemUrl(round.topic, item));
  return item.promise;
}

export function startRound(topic, count) {
  round = {
    topic,
    count,
    items: pickRound(topic.images, count).map((image) => ({ ...image })),
    index: 0,
    step: 0,
    wrong: [],
    total: 0,
    results: [],
    media: null,
    revealed: false,
  };
  hideControls();
  show('play');
  loadCurrent();
}

async function loadCurrent() {
  const r = round;
  while (r.index < r.items.length) {
    try {
      r.media = await loadItem(r.items[r.index]);
      break;
    } catch {
      r.items.splice(r.index, 1);
    }
  }
  if (round !== r) return;
  if (r.items.length === 0) {
    goHome('이미지를 불러오지 못했습니다.');
    return;
  }
  if (r.index >= r.items.length) {
    finishRound();
    return;
  }
  const next = r.items[r.index + 1];
  if (next) loadItem(next).catch(() => {});
  beginQuestion();
}

function beginQuestion() {
  round.step = 0;
  round.wrong = [];
  round.revealed = false;
  const { media } = round;
  const song = media.kind === 'youtube';
  $('board').hidden = song;
  $('tube').hidden = !song;
  if (!song) {
    const scale = BOARD_MAX_SIDE / Math.max(media.width, media.height);
    $('board').width = Math.round(media.width * scale);
    $('board').height = Math.round(media.height * scale);
  }
  $('guess').value = '';
  showAsk(true);
  renderPlay();
  media.start(() => {
    if (round?.media === media) drawBoard(round.revealed ? 0 : round.topic.levels[round.step]);
  });
  if (song) media.play(round.topic.levels[0]);
  focusGuess();
}

function drawBoard(level) {
  const board = $('board');
  const ctx = board.getContext('2d');
  const { media } = round;
  const size = mosaicSize(level, media.width, media.height);
  ctx.imageSmoothingEnabled = size === null;
  ctx.clearRect(0, 0, board.width, board.height);
  ctx.drawImage(size ? pixelate(media, size.cols, size.rows) : media.el, 0, 0, board.width, board.height);
  return size;
}

function renderPlay() {
  const { step, wrong, revealed, topic } = round;
  const song = isTube(topic);
  const size = song ? null : drawBoard(revealed ? 0 : topic.levels[step]);
  const seconds = topic.levels[step];
  $('listen').textContent = `▶ ${seconds}초 듣기`;
  $('sharpen').textContent = song ? '더 길게' : '더 선명하게';
  $('play-topic').textContent = `🧩 ${round.topic.name}`;
  $('play-progress').textContent = `${round.index + 1} / ${round.items.length}`;
  $('play-score').textContent = `${round.total}점`;
  $('steps').replaceChildren(...topic.levels.map((_, i) => el('span', { className: revealed || i <= step ? 'on' : '' })));
  const stepText = song ? (revealed ? '전체' : `${seconds}초`) : (size ? `${size.cols}×${size.rows}` : '원본');
  $('play-step').textContent = `${stepText} · 오답 ${wrong.length}회`;
  $('play-worth').textContent = revealed ? '' : `지금 맞히면 +${topic.points[step]}`;
  $('wrong').replaceChildren(...wrong.map((w) => el('span', { textContent: w })));
  $('sharpen').disabled = step === lastStep();
  disarmGiveUp();
}

function submitGuess() {
  if (!round || round.revealed) return;
  const guess = $('guess').value;
  if (normalizeAnswer(guess) === '') return;
  if (isCorrect(guess, round.items[round.index].answers)) {
    reveal(true);
    return;
  }
  round.wrong.push(guess.trim());
  $('guess').value = '';
  const play = $('play');
  play.classList.remove('shake');
  void play.offsetWidth;
  play.classList.add('shake');
  renderPlay();
}

function reveal(correct) {
  const item = round.items[round.index];
  const points = correct ? round.topic.points[round.step] : 0;
  round.total += points;
  round.results.push({
    file: item.file,
    answers: item.answers,
    step: correct ? round.step : -1,
    wrong: round.wrong.length,
    points,
    url: itemUrl(round.topic, item),
  });
  round.revealed = true;
  renderPlay();
  if (round.media.kind === 'youtube') round.media.reveal();
  $('verdict').textContent = correct ? `🎉 정답! +${points}점` : '정답은';
  $('answer').textContent = item.answers[0];
  showAsk(false);
  $('next').focus();
}

function showAsk(asking) {
  $('ask').hidden = !asking;
  $('actions').hidden = !asking;
  $('outcome').hidden = asking;
  $('reveal').hidden = asking;
}

const GIVE_UP_ARM_MS = 3000;
let giveUpTimer = 0;

function disarmGiveUp() {
  clearTimeout(giveUpTimer);
  $('giveup').classList.remove('armed');
  $('giveup').textContent = '포기';
}

function pressGiveUp() {
  if ($('giveup').classList.contains('armed')) {
    reveal(false);
    return;
  }
  $('giveup').classList.add('armed');
  $('giveup').textContent = '한 번 더';
  giveUpTimer = setTimeout(disarmGiveUp, GIVE_UP_ARM_MS);
}

function hideControls() {
  $('ask').hidden = true;
  $('actions').hidden = true;
  $('outcome').hidden = true;
  $('reveal').hidden = true;
}

function nextQuestion() {
  if (!round?.revealed) return;
  round.revealed = false;
  round.media.stop();
  hideControls();
  round.index += 1;
  if (round.index >= round.items.length) finishRound();
  else loadCurrent();
}

function mediaThumbnail(url) {
  return mediaKind(url) === 'video'
    ? el('video', { src: url, muted: true, autoplay: true, loop: true, playsInline: true })
    : el('img', { src: url, alt: '' });
}

function stepLabel(step) {
  if (step < 0) return '포기';
  const level = round.topic.levels[step];
  if (isTube(round.topic)) return `${level}초에서`;
  return level ? `${level}px에서` : '원본에서';
}

export function finishRound() {
  const { topic, count, results, total } = round;
  const isRecord = writeBest(topic.name, count, total);
  $('result-title').textContent = `${topic.name} · ${results.length}문제`;
  $('result-total').textContent = `${total}점`;
  $('result-record').hidden = !isRecord;
  $('result-rows').replaceChildren(...results.map((r) => el('tr', {},
    el('td', {}, mediaThumbnail(r.url)),
    el('td', { className: 'answer' }, r.answers[0]),
    el('td', {}, stepLabel(r.step)),
    el('td', {}, `오답 ${r.wrong}`),
    el('td', { className: 'points' }, `+${r.points}`))));
  show('result');
  $('again').focus();
}

export function goHome(message = '') {
  round?.media?.stop();
  round = null;
  showStartMessage(message);
  show('start');
}

async function init() {
  const dialog = $('setup');
  $('setup-value').addEventListener('input', renderSetup);
  $('setup-value').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    $('setup-start').click();
  });
  $('setup-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  $('setup-start').addEventListener('click', () => {
    if (selectedCount() === null) return;
    dialog.close();
    startRound(setup.topic, selectedCount());
  });
  $('home').addEventListener('click', () => goHome());
  $('submit').addEventListener('click', submitGuess);
  $('guess').addEventListener('focus', followKeyboard);
  $('guess').addEventListener('blur', stopFollowingKeyboard);
  $('guess').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    submitGuess();
  });
  $('sharpen').addEventListener('click', () => {
    if (round.step < lastStep()) round.step += 1;
    renderPlay();
    if (round.media.kind === 'youtube') round.media.play(round.topic.levels[round.step]);
    focusGuess();
  });
  $('giveup').addEventListener('click', pressGiveUp);
  $('listen').addEventListener('click', () => {
    round.media.play(round.topic.levels[round.step]);
    focusGuess();
  });
  $('next').addEventListener('click', nextQuestion);
  $('again').addEventListener('click', () => startRound(round.topic, round.count));
  $('pick').addEventListener('click', () => goHome());

  try {
    const res = await fetch('datasets/index.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.statusText);
    state.index = await res.json();
  } catch {
    showStartMessage('목록 파일이 없습니다. make run 또는 node scripts/build-index.mjs를 실행하세요.');
    return;
  }
  initTopicFilter();
  renderTopics();
}

init();
