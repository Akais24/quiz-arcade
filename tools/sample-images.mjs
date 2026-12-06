import fs from 'node:fs';
import { chromium } from 'playwright';
import gifenc from 'gifenc';

const { GIFEncoder, quantize, applyPalette } = gifenc;
const OUT = new URL('../datasets/샘플/', import.meta.url);
const ANIMATED_OUT = new URL('../datasets/움직이는 샘플/', import.meta.url);
const SONG_OUT = new URL('../datasets/노래 샘플/', import.meta.url);
const W = 480;
const H = 360;

function drawAll() {
  const W = 480, H = 360;
  const sky = (g, top = '#4aa3ff', bottom = '#cfeaff') => {
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, top); grad.addColorStop(1, bottom);
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
  };
  const ground = (g, y = 280, color = '#4caf50') => { g.fillStyle = color; g.fillRect(0, y, W, H - y); };
  const circle = (g, x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  const poly = (g, pts, color) => {
    g.fillStyle = color; g.beginPath(); g.moveTo(...pts[0]);
    pts.slice(1).forEach((p) => g.lineTo(...p)); g.closePath(); g.fill();
  };
  const roundRect = (g, x, y, w, h, r, color) => { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };

  const scenes = {
    '집,house.png': (g) => {
      sky(g); ground(g);
      g.fillStyle = '#8d5524'; g.fillRect(300, 70, 30, 70);
      g.fillStyle = '#e4572e'; g.fillRect(140, 160, 200, 130);
      poly(g, [[120, 165], [240, 70], [360, 165]], '#6b3e26');
      g.fillStyle = '#fff3c4'; g.fillRect(165, 190, 45, 40); g.fillRect(270, 190, 45, 40);
      g.fillStyle = '#4b2e1e'; g.fillRect(222, 215, 36, 75);
    },
    '해,태양,sun.png': (g) => {
      sky(g, '#2f80ed', '#9fd3ff');
      g.strokeStyle = '#ffb703'; g.lineWidth = 14; g.lineCap = 'round';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        g.beginPath(); g.moveTo(240 + Math.cos(a) * 105, 180 + Math.sin(a) * 105);
        g.lineTo(240 + Math.cos(a) * 150, 180 + Math.sin(a) * 150); g.stroke();
      }
      circle(g, 240, 180, 85, '#ffd60a');
    },
    '나무,tree.png': (g) => {
      sky(g); ground(g, 290);
      g.fillStyle = '#7a4a24'; g.fillRect(220, 190, 40, 110);
      circle(g, 240, 140, 80, '#2d8a3e'); circle(g, 180, 175, 55, '#2d8a3e'); circle(g, 300, 175, 55, '#2d8a3e');
      circle(g, 225, 120, 30, '#3fae52');
    },
    '사과,apple.png': (g) => {
      g.fillStyle = '#fdf6e3'; g.fillRect(0, 0, W, H);
      circle(g, 205, 200, 95, '#d62828'); circle(g, 275, 200, 95, '#d62828');
      circle(g, 210, 165, 25, '#ef6f6f');
      g.fillStyle = '#5a3a1a'; g.fillRect(234, 70, 12, 50);
      g.fillStyle = '#4caf50'; g.beginPath(); g.ellipse(285, 85, 40, 18, -0.4, 0, Math.PI * 2); g.fill();
    },
    '신호등,traffic light.png': (g) => {
      g.fillStyle = '#d9ecf7'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#555'; g.fillRect(232, 250, 16, 110);
      roundRect(g, 190, 20, 100, 240, 24, '#222');
      circle(g, 240, 70, 30, '#ff3b30'); circle(g, 240, 140, 30, '#5a4a00'); circle(g, 240, 210, 30, '#0a4a1f');
    },
    '무지개,rainbow.png': (g) => {
      sky(g, '#5aa9e6', '#d6eeff');
      const colors = ['#e63946', '#f77f00', '#fcbf49', '#2a9d8f', '#277da1', '#3a0ca3', '#7209b7'];
      colors.forEach((c, i) => {
        g.strokeStyle = c; g.lineWidth = 18;
        g.beginPath(); g.arc(240, 320, 200 - i * 18, Math.PI, 0); g.stroke();
      });
      [[60, 315], [420, 315]].forEach(([x, y]) => {
        circle(g, x - 30, y, 32, '#fff'); circle(g, x + 10, y - 15, 38, '#fff'); circle(g, x + 45, y, 30, '#fff');
      });
    },
  };

  const canvases = Object.fromEntries(Object.entries(scenes).map(([file, draw]) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    draw(c.getContext('2d'));
    return [file, c];
  }));
  const cover = document.createElement('canvas'); cover.width = H; cover.height = H;
  Object.values(canvases).slice(0, 4).forEach((c, i) => {
    cover.getContext('2d').drawImage(c, (W - H) / 2, 0, H, H, (i % 2) * (H / 2), Math.floor(i / 2) * (H / 2), H / 2, H / 2);
  });
  canvases['표지.png'] = cover;
  return Object.fromEntries(Object.entries(canvases).map(([file, c]) => [file, c.toDataURL('image/png')]));
}

function drawSongCover() {
  const S = 360;
  const c = Object.assign(document.createElement('canvas'), { width: S, height: S });
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, S, S);
  grad.addColorStop(0, '#7c5cff'); grad.addColorStop(1, '#ff7eb6');
  g.fillStyle = grad; g.fillRect(0, 0, S, S);
  g.fillStyle = '#ffffff';
  g.beginPath(); g.ellipse(120, 262, 42, 30, -0.4, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(250, 232, 42, 30, -0.4, 0, Math.PI * 2); g.fill();
  g.fillRect(148, 92, 16, 170);
  g.fillRect(278, 62, 16, 170);
  g.beginPath(); g.moveTo(148, 92); g.lineTo(294, 62); g.lineTo(294, 102); g.lineTo(148, 132); g.closePath(); g.fill();
  return c.toDataURL('image/png');
}

function animatedScenes() {
  const W = 480, H = 360;
  const circle = (g, x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  return {
    pinwheel(g, t) {
      g.fillStyle = '#bde0fe'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#6c757d'; g.fillRect(234, 180, 12, 180);
      const colors = ['#ef476f', '#ffd166', '#06d6a0', '#118ab2'];
      for (let i = 0; i < 4; i++) {
        const a = t * Math.PI * 2 + (i * Math.PI) / 2;
        g.fillStyle = colors[i]; g.beginPath(); g.moveTo(240, 180);
        g.lineTo(240 + Math.cos(a) * 130, 180 + Math.sin(a) * 130);
        g.lineTo(240 + Math.cos(a + 0.9) * 70, 180 + Math.sin(a + 0.9) * 70);
        g.closePath(); g.fill();
      }
      circle(g, 240, 180, 12, '#343a40');
    },
    clock(g, t) {
      g.fillStyle = '#f1faee'; g.fillRect(0, 0, W, H);
      circle(g, 240, 180, 140, '#1d3557'); circle(g, 240, 180, 125, '#ffffff');
      g.fillStyle = '#1d3557';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        circle(g, 240 + Math.cos(a) * 108, 180 + Math.sin(a) * 108, 6, '#1d3557');
      }
      g.lineCap = 'round';
      const hand = (a, len, width, color) => {
        g.strokeStyle = color; g.lineWidth = width; g.beginPath(); g.moveTo(240, 180);
        g.lineTo(240 + Math.cos(a - Math.PI / 2) * len, 180 + Math.sin(a - Math.PI / 2) * len); g.stroke();
      };
      hand(Math.PI * 0.35, 60, 12, '#1d3557');
      hand(t * Math.PI * 2, 100, 6, '#e63946');
      circle(g, 240, 180, 10, '#e63946');
    },
    ball(g, t) {
      g.fillStyle = '#fff3e0'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#8d6e63'; g.fillRect(0, 320, W, 40);
      const y = 300 - Math.abs(Math.sin(t * Math.PI * 2)) * 220;
      const squash = y > 285 ? 1.25 : 1;
      g.fillStyle = 'rgba(0,0,0,.15)'; g.beginPath(); g.ellipse(240, 322, 50, 8, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#e53935'; g.beginPath(); g.ellipse(240, y - (squash > 1 ? -6 : 0), 40 * squash, 40 / squash, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(226, y - 14, 10, 6, -0.5, 0, Math.PI * 2); g.fill();
    },
  };
}

async function gifFrames(page, scene, count) {
  const frames = [];
  for (let i = 0; i < count; i++) {
    frames.push(await page.evaluate(({ src, scene, t }) => {
      const draw = new Function(`return (${src})()`)()[scene];
      const c = Object.assign(document.createElement('canvas'), { width: 480, height: 360 });
      const g = c.getContext('2d');
      draw(g, t);
      return Array.from(g.getImageData(0, 0, 480, 360).data);
    }, { src: animatedScenes.toString(), scene, t: i / count }));
  }
  return frames;
}

function writeGif(file, frames, delay) {
  const gif = GIFEncoder();
  for (const data of frames) {
    const rgba = new Uint8ClampedArray(data);
    const palette = quantize(rgba, 256);
    gif.writeFrame(applyPalette(rgba, palette), W, H, { palette, delay });
  }
  gif.finish();
  fs.writeFileSync(new URL(file, ANIMATED_OUT), gif.bytes());
  console.log(`움직이는 샘플/${file}`);
}

async function recordWebm(page, scene, seconds) {
  const base64 = await page.evaluate(async ({ src, scene, seconds }) => {
    const draw = new Function(`return (${src})()`)()[scene];
    const c = Object.assign(document.createElement('canvas'), { width: 480, height: 360 });
    const g = c.getContext('2d');
    const recorder = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 1_500_000 });
    const chunks = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    const done = new Promise((ok) => { recorder.onstop = ok; });
    const start = performance.now();
    draw(g, 0);
    recorder.start();
    await new Promise((ok) => {
      const tick = () => {
        const t = (performance.now() - start) / 1000;
        draw(g, (t % 1.2) / 1.2);
        if (t < seconds) requestAnimationFrame(tick); else ok();
      };
      requestAnimationFrame(tick);
    });
    recorder.stop();
    await done;
    const buf = await new Blob(chunks, { type: 'video/webm' }).arrayBuffer();
    let bin = '';
    new Uint8Array(buf).forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin);
  }, { src: animatedScenes.toString(), scene, seconds });
  fs.writeFileSync(new URL('공,ball.webm', ANIMATED_OUT), Buffer.from(base64, 'base64'));
  console.log('움직이는 샘플/공,ball.webm');
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const page = await browser.newPage();
const images = await page.evaluate(drawAll);

fs.mkdirSync(ANIMATED_OUT, { recursive: true });
const animatedCover = await page.evaluate(({ src }) => {
  const c = Object.assign(document.createElement('canvas'), { width: 360, height: 360 });
  const g = c.getContext('2d');
  g.translate(-60, 0);
  new Function(`return (${src})()`)().pinwheel(g, 0);
  return c.toDataURL('image/png');
}, { src: animatedScenes.toString() });
fs.writeFileSync(new URL('표지.png', ANIMATED_OUT), Buffer.from(animatedCover.split(',')[1], 'base64'));
console.log('움직이는 샘플/표지.png');
const songCover = await page.evaluate(drawSongCover);
fs.writeFileSync(new URL('표지.png', SONG_OUT), Buffer.from(songCover.split(',')[1], 'base64'));
console.log('노래 샘플/표지.png');
writeGif('바람개비,pinwheel.gif', await gifFrames(page, 'pinwheel', 24), 50);
writeGif('시계,clock.gif', await gifFrames(page, 'clock', 30), 100);
await recordWebm(page, 'ball', 2.4);
await browser.close();

fs.mkdirSync(OUT, { recursive: true });
for (const [file, dataUrl] of Object.entries(images)) {
  fs.writeFileSync(new URL(file, OUT), Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log(file);
}
