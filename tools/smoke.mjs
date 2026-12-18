// اختبار سريع: اللعبة بتفتح من غير أخطاء، والضغط على "ابدأ" بالماوس بيطلب قفل الماوس حتى على جهاز بيقول "مفيش ماوس".
// node tools/smoke.mjs [url]
import { open, sleep, closeAll } from './cdp.mjs';
const url = process.argv[2] || 'http://localhost:5173/';
const H = await open({ port: 9450, name: 'smoke', url, device: 'user' });
await sleep(3500);
const r = JSON.parse(await H.ev('JSON.stringify(document.getElementById("bPlay").getBoundingClientRect())'));
await H.click(r.x + r.width / 2, r.y + r.height / 2);
await sleep(800);
const s = JSON.parse(await H.ev('JSON.stringify({ device: __game.input.device, locks: window.__locks, rags: __game.rags.length, touchUI: !document.getElementById("touch").hidden })'));
console.log(s);
const ok = s.device === 'mouse' && s.locks >= 1 && s.rags > 0 && !s.touchUI;
console.log(ok ? 'PASS' : 'FAIL');
closeAll();
process.exit(ok ? 0 : 1);
