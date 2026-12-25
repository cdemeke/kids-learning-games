// Small, soft sounds made on the spot. No files to download.
import { store } from './net.js';
let ac, out, muted = store.get('usc-mute') === '1';
export const isMuted = () => muted;
export function setMuted(m) { muted = m; store.set('usc-mute', m ? '1' : '0'); }

function audio() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ac = new AC(); out = ac.createGain(); out.gain.value = 0.35;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
    out.connect(lp).connect(ac.destination);
  }
  if (ac.state !== 'running') ac.resume().catch(() => {}); // iPhones say 'interrupted' after a lock or a call
  return ac;
}
addEventListener('pointerdown', () => { if (!muted) audio(); }, { passive: true });

// A sleigh-bell-ish note: a few detuned sine partials with a quick fade.
function note(f, at = 0, len = 0.25, vol = 0.5, partials = [1, 2.76, 5.4]) {
  const t = ac.currentTime + at;
  partials.forEach((m, i) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.value = f * m;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol / (1 + i * 2.4), t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0008, t + len / (1 + i * 0.6));
    o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.05);
  });
}
function puff(at = 0, len = 0.12, freq = 900, vol = 0.5) {
  const t = ac.currentTime + at, n = Math.floor(ac.sampleRate * len);
  const b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = vol;
  s.connect(f).connect(g).connect(out); s.start(t);
}
const soft = [1, 2];
const SOUNDS = {
  tap: () => note(520, 0, 0.09, 0.3, soft),
  hoof: () => puff(0, 0.06, 420, 1.1),
  pop: () => { note(660, 0, 0.12, 0.4, soft); note(990, 0.05, 0.14, 0.3, soft); },
  good: () => { note(784, 0, 0.3); note(1047, 0.09, 0.4); },
  bad: () => { note(233, 0, 0.22, 0.5, soft); note(185, 0.12, 0.3, 0.5, soft); },
  tick: () => note(1200, 0, 0.05, 0.22, soft),
  go: () => { note(1047, 0, 0.5); note(1568, 0, 0.5, 0.3); },
  whoosh: () => puff(0, 0.28, 700, 0.9),
  splash: () => { puff(0, 0.4, 500, 1.3); note(196, 0.02, 0.3, 0.4, soft); },
  snore: () => puff(0, 0.7, 160, 0.9),
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => note(f, i * 0.12, 0.5)),
};
export const sfx = (name) => { if (muted) return; try { if (audio()) SOUNDS[name]?.(); } catch { /* no sound, no problem */ } };
export const buzz = (p = 12) => { try { navigator.vibrate?.(p); } catch { /* unsupported */ } };
