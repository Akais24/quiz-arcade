import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:9000/';
const TIMEOUT_MS = 10000;

let index;
try {
  const res = await fetch(new URL('datasets/index.json', BASE));
  if (!res.ok) throw new Error(String(res.status));
  index = await res.json();
} catch {
  console.error(`${BASE} 에 사이트가 떠 있지 않습니다. 저장소 루트에서 make run 을 먼저 실행하세요.`);
  process.exit(1);
}

const songs = index.topics
  .filter((topic) => topic.kind === 'youtube')
  .flatMap((topic) => topic.images.map((song) => ({ topic: topic.name, answer: song.answers[0], id: song.youtube })));
if (songs.length === 0) {
  console.log('노래 주제가 없습니다.');
  process.exit(0);
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage();
await page.goto(BASE);
const results = await page.evaluate(async ({ ids, timeoutMs }) => {
  await new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = resolve;
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = () => reject(new Error('YouTube IFrame API를 불러오지 못했습니다.'));
    document.head.append(script);
  });
  const host = document.createElement('div');
  host.id = 'check-songs';
  document.body.append(host);
  let report = null;
  const player = await new Promise((resolve) => {
    const p = new YT.Player(host.id, {
      events: {
        onReady: () => resolve(p),
        onStateChange: (e) => { if (e.data === YT.PlayerState.PLAYING) report?.('OK'); },
        onError: (e) => report?.(`오류 ${e.data}`),
      },
    });
  });
  const out = [];
  for (const id of ids) {
    out.push(await new Promise((resolve) => {
      const timer = setTimeout(() => resolve('시간 초과'), timeoutMs);
      report = (result) => {
        clearTimeout(timer);
        report = null;
        resolve(result);
      };
      player.mute();
      player.loadVideoById(id);
    }));
  }
  player.stopVideo();
  return out;
}, { ids: songs.map((s) => s.id), timeoutMs: TIMEOUT_MS });
await browser.close();

songs.forEach((song, i) => console.log(`${results[i] === 'OK' ? 'OK ' : 'NG '} ${song.topic} · ${song.answer} · ${song.id} · ${results[i]}`));
const failed = results.filter((r) => r !== 'OK').length;
console.log(failed === 0 ? `${songs.length}곡 모두 재생됩니다.` : `${songs.length}곡 중 ${failed}곡을 재생할 수 없습니다.`);
process.exit(failed === 0 ? 0 : 1);
