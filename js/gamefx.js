// "Động cơ" cho Góc trò chơi: âm thanh, rung, hạt pháo, chữ điểm bay lên + hệ thống cấp độ, kinh nghiệm (XP),
// huy hiệu, chuỗi ngày chơi, thử thách hôm nay. Không cần thư viện hay file âm thanh.
import { MATH_TOPICS, EN_UNITS } from './gamedata.js';

// ---------------------------------------------------------------------
//  Âm thanh (WebAudio) + rung
// ---------------------------------------------------------------------
let actx;
export const isMuted = () => localStorage.getItem('game-mute') === '1';
export const setMuted = (m) => localStorage.setItem('game-mute', m ? '1' : '0');
function tone(freq, start, dur, type = 'triangle', vol = 0.12) {
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, actx.currentTime + start);
  g.gain.setValueAtTime(0.0001, actx.currentTime + start);
  g.gain.exponentialRampToValueAtTime(vol, actx.currentTime + start + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + start + dur);
  o.connect(g).connect(actx.destination); o.start(actx.currentTime + start); o.stop(actx.currentTime + start + dur + 0.02);
}
export function sfx(kind, n = 0) {
  if (isMuted()) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const up = Math.min(n, 8) * 40; // combo: nốt cao dần
    switch (kind) {
      case 'ok': tone(660 + up, 0, 0.12); tone(990 + up, 0.07, 0.16); break;
      case 'bad': tone(200, 0, 0.18, 'sawtooth', 0.07); tone(150, 0.1, 0.22, 'sawtooth', 0.06); break;
      case 'pop': tone(1200 + up, 0, 0.07, 'square', 0.05); tone(700 + up, 0.03, 0.1); break;
      case 'flip': tone(520, 0, 0.06, 'sine', 0.08); break;
      case 'tick': tone(880, 0, 0.08, 'sine', 0.09); break;
      case 'go': tone(1320, 0, 0.25, 'sine', 0.12); break;
      case 'tap': tone(440, 0, 0.05, 'sine', 0.06); break;
      case 'win': [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, i * 0.09, 0.22)); break;
      case 'lose': [392, 330, 262].forEach((f, i) => tone(f, i * 0.14, 0.25, 'sine')); break;
      case 'level': [523, 784, 1046, 784, 1046, 1568].forEach((f, i) => tone(f, i * 0.08, 0.2, 'square', 0.06)); break;
      case 'star': tone(1046 + n * 260, 0, 0.18, 'sine', 0.1); break;
      default: tone(440, 0, 0.1);
    }
  } catch { /* trình duyệt không hỗ trợ âm thanh */ }
}
export function haptic(kind) {
  if (!navigator.vibrate || isMuted() || (navigator.userActivation && !navigator.userActivation.hasBeenActive)) return;
  try { navigator.vibrate(kind === 'bad' ? [50, 40, 50] : kind === 'win' ? [30, 50, 30, 50, 80] : 18); } catch { /* bỏ qua */ }
}

// ---------------------------------------------------------------------
//  Hiệu ứng hạt (canvas phủ toàn màn hình, tự dọn khi xong)
// ---------------------------------------------------------------------
const COLORS = ['#f43f5e', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#06b6d4', '#facc15'];
let canvas, ctx, parts = [], raf = 0;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function ensureCanvas() {
  if (canvas && document.body.contains(canvas)) return;
  canvas = document.createElement('canvas');
  canvas.className = 'fx-canvas';
  document.body.appendChild(canvas);
  ctx = canvas.getContext('2d');
}
function loop() {
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== innerWidth * dpr) { canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter((p) => p.life > 0);
  for (const p of parts) {
    p.life -= 1; p.vy += p.g; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
    ctx.globalAlpha = Math.min(1, p.life / 25);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c;
    if (p.shape === 'rect') ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
    else { ctx.beginPath(); ctx.arc(0, 0, p.s / 2, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  raf = parts.length ? requestAnimationFrame(loop) : (ctx.clearRect(0, 0, innerWidth, innerHeight), 0);
}
function add(list) { ensureCanvas(); parts.push(...list); if (!raf) raf = requestAnimationFrame(loop); }
const R = (a, b) => a + Math.random() * (b - a);

// Nổ hạt tại một điểm (vd: chỗ quả bóng vừa bị chạm)
export function burst(x, y, { n = 18, colors = COLORS, speed = 5 } = {}) {
  if (reduced()) n = Math.min(n, 6);
  add(Array.from({ length: n }, () => {
    const a = R(0, Math.PI * 2), v = R(speed * 0.4, speed);
    return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.5, g: 0.18, s: R(4, 9), c: colors[Math.floor(R(0, colors.length))], life: R(28, 48), rot: 0, vr: R(-0.2, 0.2), shape: Math.random() < 0.5 ? 'rect' : 'dot' };
  }));
}
// Pháo giấy từ hai mép trên (khi thắng / lên cấp)
export function confetti(n = 120) {
  if (reduced()) n = 30;
  add(Array.from({ length: n }, (_, i) => {
    const left = i % 2 === 0;
    return { x: left ? R(-20, innerWidth * 0.2) : R(innerWidth * 0.8, innerWidth + 20), y: R(-40, innerHeight * 0.25), vx: left ? R(1, 6) : R(-6, -1), vy: R(-4, 2),
      g: 0.12, s: R(6, 12), c: COLORS[Math.floor(R(0, COLORS.length))], life: R(90, 160), rot: R(0, 6), vr: R(-0.25, 0.25), shape: 'rect' };
  }));
}
export function burstAt(el, opts) {
  if (!el) return;
  const r = el.getBoundingClientRect();
  burst(r.left + r.width / 2, r.top + r.height / 2, opts);
}
// Chữ bay lên (vd "+15", "Combo x3!")
export function floatText(el, text, cls = '') {
  if (!el) return;
  const r = el.getBoundingClientRect();
  const d = document.createElement('div');
  d.className = 'fx-float ' + cls; d.textContent = text;
  d.style.left = r.left + r.width / 2 + 'px'; d.style.top = r.top + 'px';
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 950);
}
export function shake(el) {
  if (!el || reduced()) return;
  el.classList.remove('fx-shake'); void el.offsetWidth; el.classList.add('fx-shake');
}

// ---------------------------------------------------------------------
//  Tiến trình: sao mỗi lượt, XP, cấp độ, chuỗi ngày, huy hiệu, thử thách hôm nay
// ---------------------------------------------------------------------
export const DIFFS = { de: { label: 'Dễ', mult: 1 }, vua: { label: 'Vừa', mult: 1.5 }, kho: { label: 'Khó', mult: 2 } };

// 0–3 sao cho một lượt chơi, theo tỉ lệ đúng
export function roundStars(correct, total) {
  if (!total) return 0;
  const r = correct / total;
  return r >= 0.9 ? 3 : r >= 0.7 ? 2 : r >= 0.5 ? 1 : 0;
}
const multOf = (pack) => (/· Khó$/.test(pack || '') ? 2 : /· Vừa$/.test(pack || '') ? 1.5 : 1);
export function sessionXp(s) {
  const st = roundStars(s.correct, s.total);
  const mult = multOf(s.pack);
  return Math.round((s.correct * 10 + st * 10 + (st === 3 && s.total >= 8 ? 20 : 0)) * mult);
}
// Cấp n cần tổng 100·n·(n−1)/2 XP: cấp 2 = 100, cấp 3 = 300, cấp 4 = 600…
export function levelOf(xp) {
  let lv = 1;
  while (xp >= (100 * (lv + 1) * lv) / 2) lv++;
  const base = (100 * lv * (lv - 1)) / 2, next = (100 * (lv + 1) * lv) / 2;
  return { lv, xp, base, next, into: xp - base, need: next - base };
}
const TITLES = ['Tập sự', 'Học trò chăm', 'Nhà thám hiểm', 'Chiến binh tri thức', 'Cao thủ', 'Bậc thầy', 'Huyền thoại'];
export const titleOf = (lv) => TITLES[Math.min(TITLES.length - 1, Math.floor((lv - 1) / 3))];

const vnDay = (t) => new Date(new Date(t).getTime() + 7 * 3600e3).toISOString().slice(0, 10); // ngày theo giờ VN
const todayKey = () => vnDay(Date.now());
function dayDiff(a, b) { return Math.round((new Date(a) - new Date(b)) / 864e5); }

// Thử thách hôm nay: cùng một ngày thì như nhau (chọn theo ngày, không cần máy chủ)
export function dailyChallenge(day = todayKey()) {
  let h = 0; for (const c of day) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const games = ['bong-bay', 'nhanh-tay', 'dung-sai', 'dua-xe', 'lat-the', 'xep-chu'];
  const game = games[h % games.length];
  if (game === 'xep-chu' || h % 3 === 0) {
    const u = EN_UNITS[(h >> 3) % EN_UNITS.length];
    return { day, game, source: 'anh', ids: [u.id], label: 'Tiếng Anh · ' + u.name.split('.')[0], bonus: 50 };
  }
  const t = MATH_TOPICS[(h >> 3) % MATH_TOPICS.length];
  return { day, game, source: 'toan', ids: [t.id], label: 'Toán · ' + t.name, bonus: 50 };
}
const NAME_OF = { 'Bắn bóng bay': 'bong-bay', 'Lật thẻ tìm cặp': 'lat-the', 'Nhanh tay 60 giây': 'nhanh-tay', 'Đúng hay Sai': 'dung-sai', 'Xếp chữ': 'xep-chu', 'Đua về đích': 'dua-xe' };
export const gameIdOf = (name) => NAME_OF[name] || name;
export function doneChallenge(s) {
  const ch = dailyChallenge(vnDay(s.created_at));
  const base = (s.pack || '').replace(/ · (Dễ|Vừa|Khó)$/, '');
  return gameIdOf(s.game) === ch.game && base === ch.label && s.total >= 4 && s.correct / s.total >= 0.8;
}

export const BADGES = [
  { id: 'first', icon: '🎮', name: 'Khởi động', desc: 'Chơi lượt đầu tiên', test: (p) => p.plays >= 1 },
  { id: 'ten', icon: '📚', name: 'Ham học', desc: 'Chơi 20 lượt', test: (p) => p.plays >= 20, prog: (p) => [p.plays, 20] },
  { id: 'perfect', icon: '💯', name: 'Hoàn hảo', desc: 'Đúng 100% một lượt (ít nhất 8 câu)', test: (p) => p.perfect >= 1 },
  { id: 'streak3', icon: '🔥', name: 'Lửa nhỏ', desc: 'Chơi 3 ngày liên tiếp', test: (p) => p.bestStreak >= 3, prog: (p) => [p.bestStreak, 3] },
  { id: 'streak7', icon: '☄️', name: 'Lửa lớn', desc: 'Chơi 7 ngày liên tiếp', test: (p) => p.bestStreak >= 7, prog: (p) => [p.bestStreak, 7] },
  { id: 'c100', icon: '🧠', name: 'Trăm câu đúng', desc: 'Tổng 100 câu đúng', test: (p) => p.correct >= 100, prog: (p) => [p.correct, 100] },
  { id: 'c500', icon: '🏅', name: 'Năm trăm câu', desc: 'Tổng 500 câu đúng', test: (p) => p.correct >= 500, prog: (p) => [p.correct, 500] },
  { id: 'all6', icon: '🗺️', name: 'Nhà thám hiểm', desc: 'Chơi đủ cả 6 trò', test: (p) => p.gamesPlayed >= 6, prog: (p) => [p.gamesPlayed, 6] },
  { id: 'speed', icon: '⚡', name: 'Tia chớp', desc: 'Nhanh tay: 25 câu đúng trong một lượt', test: (p) => p.speedBest >= 25, prog: (p) => [p.speedBest, 25] },
  { id: 'racer', icon: '🏁', name: 'Tay đua', desc: 'Thắng rô-bốt ở mức Khó', test: (p) => p.raceHardWin },
  { id: 'daily', icon: '🎯', name: 'Săn thử thách', desc: 'Hoàn thành 5 thử thách hôm nay', test: (p) => p.challenges >= 5, prog: (p) => [p.challenges, 5] },
  { id: 'hard', icon: '🦁', name: 'Dũng cảm', desc: 'Đạt 3 sao ở mức Khó', test: (p) => p.hard3 >= 1 },
];

// Tổng hợp mọi thứ từ danh sách lượt chơi
export function progressOf(sessions) {
  const p = { plays: sessions.length, correct: 0, xp: 0, perfect: 0, best: {}, bestStars: {}, gamesPlayed: 0, speedBest: 0, raceHardWin: false, challenges: 0, hard3: 0 };
  const days = new Set();
  const challengeDays = new Set();
  for (const s of sessions) {
    const g = gameIdOf(s.game), st = roundStars(s.correct, s.total), hard = /· Khó$/.test(s.pack || '');
    p.correct += s.correct; p.xp += sessionXp(s);
    if (s.total >= 8 && s.correct === s.total) p.perfect++;
    p.best[g] = Math.max(p.best[g] || 0, s.score);
    p.bestStars[g] = Math.max(p.bestStars[g] || 0, st);
    if (g === 'nhanh-tay') p.speedBest = Math.max(p.speedBest, s.correct);
    // đua thắng thì được +100 điểm (trước khi nhân độ khó) → nhận ra thắng/thua từ điểm
    if (g === 'dua-xe' && hard && s.score / multOf(s.pack) - s.correct * 10 >= 99.5) p.raceHardWin = true;
    if (hard && st === 3) p.hard3++;
    days.add(vnDay(s.created_at));
    if (doneChallenge(s) && !challengeDays.has(vnDay(s.created_at))) { challengeDays.add(vnDay(s.created_at)); p.challenges++; p.xp += 50; }
  }
  p.gamesPlayed = Object.keys(p.best).length;
  // chuỗi ngày: dài nhất từng có + hiện tại (tính đến hôm nay hoặc hôm qua)
  const sorted = [...days].sort();
  let best = 0, run = 0, prev = null;
  for (const d of sorted) { run = prev && dayDiff(d, prev) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  const today = todayKey();
  p.streak = prev && dayDiff(today, prev) <= 1 ? run : 0;
  p.bestStreak = best;
  p.playedToday = days.has(today);
  p.challengeToday = challengeDays.has(today);
  p.level = levelOf(p.xp);
  p.badges = BADGES.filter((b) => b.test(p)).map((b) => b.id);
  return p;
}
