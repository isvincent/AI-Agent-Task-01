/* 音效：使用 Web Audio API 即時合成，不需任何音檔，離線也能播放 */
window.Sound = (() => {
  let ctx = null;
  let enabled = true;
  let lastAt = 0;

  function ac() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  // 單一音符：頻率、開始延遲、長度、波形、音量
  function tone(freq, delay = 0, dur = 0.12, type = "sine", vol = 0.08, slideTo = null) {
    const a = ac(); if (!a) return;
    const t = a.currentTime + delay;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function noise(delay = 0, dur = 0.25, vol = 0.05, from = 400, to = 2400) {
    const a = ac(); if (!a) return;
    const t = a.currentTime + delay;
    const len = Math.floor(a.sampleRate * dur);
    const buf = a.createBuffer(1, len, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = a.createBufferSource(); src.buffer = buf;
    const f = a.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 1.2;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(a.destination);
    src.start(t); src.stop(t + dur);
  }

  const S = {
    tap: () => tone(660, 0, 0.07, "triangle", 0.06),
    toggle: () => { tone(520, 0, 0.06, "square", 0.03); tone(780, 0.05, 0.08, "square", 0.03); },
    open: () => { tone(523, 0, 0.1, "sine", 0.07); tone(784, 0.07, 0.16, "sine", 0.07); },
    close: () => { tone(700, 0, 0.08, "sine", 0.05); tone(470, 0.06, 0.12, "sine", 0.05); },
    copy: () => { [1047, 1319, 1568].forEach((f, i) => tone(f, i * 0.06, 0.18, "triangle", 0.06)); },
    star: () => { tone(1175, 0, 0.1, "triangle", 0.06); tone(1760, 0.07, 0.2, "sine", 0.05); },
    unstar: () => tone(600, 0, 0.14, "sine", 0.05, 380),
    right: () => { tone(880, 0, 0.1, "triangle", 0.07); tone(1175, 0.09, 0.22, "triangle", 0.07); },
    wrong: () => { tone(220, 0, 0.18, "sawtooth", 0.04, 150); },
    whoosh: () => noise(0, 0.22, 0.05, 500, 3000),
    flip: () => { noise(0, 0.15, 0.04, 1500, 600); tone(900, 0.05, 0.06, "sine", 0.04); },
    dice: () => { for (let i = 0; i < 7; i++) tone(500 + Math.random() * 700, i * 0.055, 0.045, "square", 0.025); tone(1320, 0.42, 0.2, "triangle", 0.06); },
    success: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.09, 0.28, "triangle", 0.07)); },
    type: () => tone(1400 + Math.random() * 300, 0, 0.025, "square", 0.012)
  };

  return {
    play(name) {
      if (!enabled || !S[name]) return;
      lastAt = performance.now();
      try { S[name](); } catch (e) { /* 忽略音效錯誤 */ }
    },
    setEnabled(v) { enabled = !!v; },
    get enabled() { return enabled; },
    recent(ms = 80) { return performance.now() - lastAt < ms; },
    unlock() { if (enabled) ac(); }
  };
})();
