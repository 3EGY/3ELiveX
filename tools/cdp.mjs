// أداة اختبار: بتفتح Chrome مخفي (headless) وبتتحكم فيه عن طريق CDP.
// الاستخدام: import { open, sleep, closeAll } from './cdp.mjs'
//   const H = await open({ port: 9361, name: 'host', url: 'http://localhost:5173/', device: 'user' })
//   await H.ev('__game.player.hp')    // تنفيذ كود في الصفحة
//   await H.shot('out/host.jpg')       // صورة
// device:
//   'user'  = زي جهاز صاحب المشروع: المتصفح بيقول "مفيش ماوس دقيق" وفيه لمس (ده اللي خبّى مشكلة قفل الماوس)
//   'fine'  = ماوس عادي
// ملاحظة: Chrome المخفي مبيقدرش يقفل الماوس أصلاً (WrongDocumentError)، فبنعدّ طلبات القفل بدل كده: window.__locks
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kids = [];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

export async function open({ port, name = 'p' + port, url = 'http://localhost:5173/', device = 'user', gpu = false }) {
  const args = ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${join(tmpdir(), '3elivex-cdp-' + name)}`, '--window-size=1280,720'];
  if (!gpu) args.push('--use-angle=swiftshader', '--enable-unsafe-swiftshader');
  kids.push(spawn(CHROME, [...args, 'about:blank'], { stdio: 'ignore' }));
  let ws;
  for (let i = 0; i < 40 && !ws; i++) {
    try {
      const l = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const p = l.find((x) => x.type === 'page');
      if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); break; }
    } catch { /* لسه بيفتح */ }
    await sleep(250);
  }
  if (ws.readyState !== WebSocket.OPEN) await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pend = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
    if (d.method === 'Runtime.exceptionThrown') console.log(name, 'EXCEPTION', d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warn'].includes(d.params.type)) console.log(name, 'CONSOLE', d.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300));
  };
  const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (e) => {
    const r = await cmd('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true, userGesture: true });
    return r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description;
  };
  const shot = async (file) => {
    const s = await cmd('Page.captureScreenshot', { format: 'jpeg', quality: 70 });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from(s.result.data, 'base64'));
  };
  const mouse = (type, x, y, o = {}) => cmd('Input.dispatchMouseEvent', { type, x, y, button: o.button || 'none', buttons: o.buttons || 0, clickCount: o.cc || 0 });
  const click = async (x, y) => { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, { button: 'left', buttons: 1, cc: 1 }); await sleep(40); await mouse('mouseReleased', x, y, { button: 'left', cc: 1 }); };
  const key = async (code, key, vk, ms = 60) => {
    await cmd('Input.dispatchKeyEvent', { type: 'keyDown', code, key, windowsVirtualKeyCode: vk });
    await sleep(ms);
    await cmd('Input.dispatchKeyEvent', { type: 'keyUp', code, key, windowsVirtualKeyCode: vk });
  };
  await cmd('Runtime.enable');
  await cmd('Page.enable');
  const fine = device === 'fine';
  await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{
    const mm = window.matchMedia.bind(window);
    window.matchMedia = (q) => /pointer/.test(q) ? { matches: ${fine} && /fine/.test(q), media: q, addEventListener(){}, removeEventListener(){} } : mm(q);
    ${fine ? '' : "Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 10 });"}
    window.__locks = 0;
    const o = HTMLCanvasElement.prototype.requestPointerLock;
    HTMLCanvasElement.prototype.requestPointerLock = function () { window.__locks++; return o.apply(this, arguments); };
  })()` });
  await cmd('Page.navigate', { url });
  return { ev, cmd, shot, mouse, click, key, ws, name };
}

export function closeAll() {
  for (const k of kids) k.kill();
}
