/**
 * 마이크 소리에서 "입김"만 골라낸다.
 * 목소리와 악기 소리는 같은 파형이 되풀이되고, 입김은 난류 잡음이라 되풀이가 없다.
 * 소리는 이 함수 안에서 숫자 하나로 바뀔 뿐 저장하거나 보내지 않는다.
 */
export type BreathMeter = { read: (now: number) => number; stop: () => void };

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** 80~400Hz 주기로 파형이 되풀이되는 정도. 입김은 0.1대, 목소리는 0.6 이상 */
function periodicity(wave: Float32Array, sampleRate: number) {
  const step = Math.max(1, Math.round(sampleRate / 12000));
  const rate = sampleRate / step;
  const d: number[] = [];
  let prev = 0;
  for (let i = 0; i + step <= wave.length; i += step) {
    let v = 0;
    for (let k = 0; k < step; k++) v += wave[i + k];
    if (i) d.push(v - prev); // 차분으로 저음 웅웅거림을 걷어낸다
    prev = v;
  }
  let best = 0;
  for (let lag = Math.round(rate / 400); lag <= rate / 80; lag++) {
    let xy = 0;
    let xx = 0;
    let yy = 0;
    for (let i = 0; i + lag < d.length; i++) {
      xy += d[i] * d[i + lag];
      xx += d[i] * d[i];
      yy += d[i + lag] * d[i + lag];
    }
    best = Math.max(best, xy / Math.sqrt(xx * yy + 1e-12));
  }
  return best;
}

export async function openBreathMeter(): Promise<BreathMeter> {
  // iOS는 사용자의 탭 안에서 만들어진 컨텍스트만 켜준다
  const ctx = new AudioContext();
  void ctx.resume();

  let stream: MediaStream;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("no microphone api");
    stream = await navigator.mediaDevices.getUserMedia({
      // 잡음 제거가 켜져 있으면 입김이 통째로 지워진다
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch (e) {
    void ctx.close();
    throw e;
  }
  await ctx.resume();

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  const source = ctx.createMediaStreamSource(stream);
  source.connect(analyser);

  const wave = new Float32Array(analyser.fftSize);

  let floor = 0.004;
  let voiced = 0.5;
  let level = 0;
  let last = 0;

  return {
    read(now) {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
      last = now;
      analyser.getFloatTimeDomainData(wave);

      let sum = 0;
      for (const v of wave) sum += v * v;
      const rms = Math.sqrt(sum / wave.length);

      const gate = Math.max(0.012, floor * 3);
      // 음절 사이의 짧은 틈을 입김으로 착각하지 않게, 목소리 판정은 바로 걸고 천천히 푼다
      const p = rms > gate ? periodicity(wave, ctx.sampleRate) : 0.3;
      voiced += (p - voiced) * Math.min(1, dt * (p > voiced ? 30 : 7));
      const loud = clamp01(Math.log(Math.max(rms, 1e-6) / gate) / Math.log(5));
      const breathy = clamp01((0.42 - voiced) / 0.14);
      const target = rms > gate ? (0.4 + 0.6 * loud) * breathy : 0;

      // 방 안의 소음 바닥: 빨리 내려가고 천천히 올라간다
      if (rms < floor) floor += (rms - floor) * Math.min(1, dt * 8);
      else if (!target) floor += (rms - floor) * Math.min(1, dt * 0.4);

      level += (target - level) * Math.min(1, dt * (target > level ? 14 : 6));
      return level < 0.06 ? 0 : level;
    },
    stop() {
      stream.getTracks().forEach((t) => t.stop());
      source.disconnect();
      void ctx.close();
    },
  };
}
