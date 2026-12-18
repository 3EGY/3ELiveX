// أصوات متولدة بالكود (من غير ملفات صوت)
let ctx = null;
let noise = null;
let master = null;

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  const len = ctx.sampleRate;
  noise = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
}

function burst({ dur = 0.15, freq = 1200, q = 0.7, gain = 1, type = 'lowpass', rate = 1 }) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = rate;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.15), t + dur);
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.02);
}

function thump(freq, dur, gain) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(freq * 0.35, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export const sfx = {
  pistol() { burst({ dur: 0.18, freq: 3500, gain: 0.9 }); thump(150, 0.12, 0.7); },
  rifle() { burst({ dur: 0.12, freq: 4200, gain: 0.7 }); thump(130, 0.08, 0.5); },
  shotgun() { burst({ dur: 0.35, freq: 2600, gain: 1 }); thump(90, 0.25, 0.9); },
  swing() { burst({ dur: 0.18, freq: 900, type: 'bandpass', q: 2, gain: 0.35, rate: 0.6 }); },
  hitBody() { thump(110, 0.12, 0.6); burst({ dur: 0.07, freq: 700, gain: 0.4 }); },
  hitHard() { thump(70, 0.2, 0.9); burst({ dur: 0.1, freq: 500, gain: 0.6 }); },
  hitWorld() { burst({ dur: 0.06, freq: 5000, type: 'highpass', gain: 0.25 }); },
  grab() { thump(300, 0.06, 0.25); },
  // صرخة نداء: نغمتين بتعلى زي "هيه!"
  shout() {
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const [f0, f1, at] of [[260, 420, 0], [300, 520, 0.28]]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0, t + at);
      o.frequency.exponentialRampToValueAtTime(f1, t + at + 0.22);
      const flt = ctx.createBiquadFilter();
      flt.type = 'bandpass'; flt.frequency.value = 900; flt.Q.value = 3;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + at);
      g.gain.exponentialRampToValueAtTime(0.5, t + at + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, t + at + 0.26);
      o.connect(flt).connect(g).connect(master);
      o.start(t + at); o.stop(t + at + 0.3);
    }
  },
  punch() { thump(90, 0.15, 1); burst({ dur: 0.08, freq: 900, gain: 0.5 }); },
  fall() { thump(55, 0.35, 1.1); burst({ dur: 0.2, freq: 400, gain: 0.5 }); },
  boom() { burst({ dur: 1.1, freq: 1400, gain: 1.2, rate: 0.5 }); thump(60, 0.8, 1.2); },
  throw() { burst({ dur: 0.2, freq: 700, type: 'bandpass', q: 1.5, gain: 0.4, rate: 0.7 }); },
};
