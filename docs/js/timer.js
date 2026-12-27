// セットの間の休憩タイマー。画面下の帯に残り時間を出し、終わったら音と振動で知らせる。
// 終了時刻で数えるので、途中で画面を消しても残り時間はずれない(消している間は音は鳴らない)。
const $ = (id) => document.getElementById(id);
let until = 0, tick = 0, hideLater = 0, ctx = null, lock = null, opts = null;

function sound() {
  if (!opts.sound()) return;
  try {
    // 音楽を止めずに重ねて鳴らす(対応ブラウザのみ)
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    ctx ??= new AudioContext();
    ctx.resume();
  } catch { ctx = null; }
}
function beep() {
  navigator.vibrate?.([200, 100, 200]);
  if (!ctx || !opts.sound()) return;
  for (const t of [0, 0.25, 0.5]) {
    const o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime + t;
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.3, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.18);
    o.connect(g).connect(ctx.destination);
    o.start(at);
    o.stop(at + 0.2);
  }
}
// 休憩中だけ、画面が自動で消えないようにする
async function keepAwake() {
  if (lock || !until || document.hidden) return;
  try {
    const l = await navigator.wakeLock?.request('screen');
    if (!l) return;
    if (!until) return void l.release();
    lock = l;
    l.addEventListener('release', () => { if (lock === l) lock = null; });
  } catch { /* 省電力モードなどで使えないことがある */ }
}

function show(on) {
  $('rest').hidden = !on;
  document.body.classList.toggle('resting', on);
}
function idle() {
  clearInterval(tick);
  until = 0;
  lock?.release();
  lock = null;
}
function draw() {
  const left = Math.ceil((until - Date.now()) / 1000);
  if (left > 0) {
    $('restTime').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    return;
  }
  const late = Date.now() - until;
  idle();
  opts.save(0);
  if (late > 5000) return show(false);
  beep();
  opts.ended();
  $('rest').classList.add('over');
  $('restTime').textContent = '次のセットへ';
  hideLater = setTimeout(() => show(false), 15000);
}
function run(t) {
  clearTimeout(hideLater);
  clearInterval(tick);
  until = t;
  $('rest').classList.remove('over');
  show(true);
  tick = setInterval(draw, 250);
  keepAwake();
  draw();
}

// o: { save(時刻), ended(), sound() } / t: 前回から続いている終了時刻
export function initRest(o, t) {
  opts = o;
  if (t > Date.now()) run(t);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && until) { draw(); keepAwake(); } });
}
export function startRest(seconds) {
  sound();
  const t = Date.now() + seconds * 1000;
  opts.save(t);
  run(t);
}
export function addRest(seconds) {
  if (!until) return;
  until += seconds * 1000;
  opts.save(until);
  draw();
}
export function stopRest() {
  clearTimeout(hideLater);
  idle();
  opts.save(0);
  show(false);
}
