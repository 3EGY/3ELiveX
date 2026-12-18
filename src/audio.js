// أصوات متولدة بالكود (من غير ملفات صوت)
let ctx = null;
let noise = null;
let master = null;

let volume = 0.5;
export function setVolume(v) {
  volume = v;
  if (master) master.gain.value = v;
}

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = volume;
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
  freeze() { thump(900, 0.12, 0.25); burst({ dur: 0.25, freq: 5000, type: 'highpass', gain: 0.2, rate: 1.5 }); },
  shield() { thump(600, 0.15, 0.3); burst({ dur: 0.15, freq: 3000, type: 'bandpass', q: 6, gain: 0.25 }); },
  punch() { thump(90, 0.15, 1); burst({ dur: 0.08, freq: 900, gain: 0.5 }); },
  fall() { thump(55, 0.35, 1.1); burst({ dur: 0.2, freq: 400, gain: 0.5 }); },
  reload() { burst({ dur: 0.07, freq: 3000, type: 'highpass', gain: 0.35 }); setTimeout(() => burst({ dur: 0.06, freq: 2200, type: 'bandpass', q: 4, gain: 0.35 }), 160); },
  reloadDone() { burst({ dur: 0.06, freq: 2600, type: 'bandpass', q: 5, gain: 0.45 }); thump(400, 0.04, 0.2); },
  empty() { burst({ dur: 0.03, freq: 4000, type: 'highpass', gain: 0.3 }); },
  slash() { burst({ dur: 0.12, freq: 2400, type: 'bandpass', q: 1.2, gain: 0.5, rate: 1.4 }); thump(140, 0.08, 0.4); },
  bandage() { burst({ dur: 0.35, freq: 1800, type: 'bandpass', q: 0.8, gain: 0.25, rate: 0.8 }); },
  // صوت إنساني متولد: نغمة بتهتز وبتعدي على فلاتر شبه الحنجرة
  voice(kind, pitch = 1) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const shapes = {
      scream: { f: [520, 760, 480], dur: 0.7, gain: 0.32, vib: 9 },
      hurt: { f: [300, 420, 260], dur: 0.32, gain: 0.35, vib: 5 },
      gasp: { f: [380, 460, 400], dur: 0.22, gain: 0.25, vib: 0 },
      groan: { f: [180, 150, 110], dur: 0.9, gain: 0.32, vib: 3 },
    };
    const s = shapes[kind] || shapes.hurt;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(s.f[0] * pitch, t);
    o.frequency.linearRampToValueAtTime(s.f[1] * pitch, t + s.dur * 0.3);
    o.frequency.linearRampToValueAtTime(s.f[2] * pitch, t + s.dur);
    if (s.vib) {
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = s.vib;
      lg.gain.value = 14 * pitch;
      lfo.connect(lg).connect(o.frequency);
      lfo.start(t); lfo.stop(t + s.dur);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(s.gain, t + 0.04);
    g.gain.setValueAtTime(s.gain, t + s.dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.001, t + s.dur);
    // فورمانتات (زي حرف "آ")
    for (const [fq, q, amp] of [[800 * pitch, 6, 1], [1250 * pitch, 8, 0.6], [2600, 10, 0.25]]) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = fq; bp.Q.value = q;
      const ag = ctx.createGain();
      ag.gain.value = amp;
      o.connect(bp).connect(ag).connect(g);
    }
    g.connect(master);
    o.start(t); o.stop(t + s.dur + 0.05);
  },
  boom() { burst({ dur: 1.1, freq: 1400, gain: 1.2, rate: 0.5 }); thump(60, 0.8, 1.2); },
  throw() { burst({ dur: 0.2, freq: 700, type: 'bandpass', q: 1.5, gain: 0.4, rate: 0.7 }); },
};
