// GÓC TRÒ CHƠI – chơi như một game thật: sảnh chờ, cấp độ & XP, huy hiệu, chuỗi ngày, thử thách hôm nay,
// màn chơi toàn màn hình có đếm ngược, tạm dừng, combo, hiệu ứng, âm thanh, rung; 3 mức khó.
import { html, useState, useEffect, useRef, useMemo } from './lib.js';
import { sb, q, rpc, ai } from './db.js';
import { useLoad, Loading, ErrorBox, Icon, toast, go, relTime, LessonPicker, plainMath } from './ui.js';
import { MATH_TOPICS, EN_UNITS, mathItems, englishItems, reviewItems, shuffle, statement, canScramble, rand } from './gamedata.js';
import { sfx, haptic, burstAt, confetti, floatText, shake, isMuted, setMuted, DIFFS, roundStars, sessionXp, levelOf, titleOf,
  progressOf, dailyChallenge, doneChallenge, gameIdOf, BADGES } from './gamefx.js';

export const GAMES = [
  { id: 'bong-bay', name: 'Bắn bóng bay', icon: '🎈', theme: 'sky', min: 4, desc: 'Chạm quả bóng mang đáp án đúng trước khi nó bay mất.',
    rules: ['Mỗi câu có 4 quả bóng bay lên.', 'Chạm đúng quả mang đáp án: trả lời càng nhanh càng nhiều điểm.', 'Chạm sai hoặc để bóng đúng bay mất: mất 1 tim. Hết 3 tim là thua.'] },
  { id: 'lat-the', name: 'Lật thẻ tìm cặp', icon: '🃏', theme: 'grape', min: 6, desc: 'Lật 2 thẻ, ghép câu hỏi với đáp án.',
    rules: ['Thẻ tím ❓ là câu hỏi, thẻ cam 💡 là đáp án.', 'Lật 2 thẻ: đúng cặp thì thẻ được giữ lại.', 'Càng ít lần lật sai, càng nhanh thì càng nhiều điểm.'] },
  { id: 'nhanh-tay', name: 'Nhanh tay', icon: '⚡', theme: 'sun', min: 4, desc: 'Trả lời càng nhiều càng tốt, đúng liên tiếp được nhân điểm.',
    rules: ['Trả lời liên tục cho tới khi hết giờ.', 'Đúng liên tiếp 3, 6, 9 câu: điểm nhân 2, 3, 4.', 'Có thể bấm phím 1–4 trên máy tính.'] },
  { id: 'dung-sai', name: 'Đúng hay Sai', icon: '✅', theme: 'mint', min: 4, desc: 'Quyết định thật nhanh: phép tính / câu này đúng hay sai?',
    rules: ['Mỗi màn hiện một khẳng định.', 'Bấm ✔ Đúng hoặc ✘ Sai (phím ← →).', 'Đúng liên tiếp được cộng thêm điểm thưởng.'] },
  { id: 'xep-chu', name: 'Xếp chữ', icon: '🔤', theme: 'ocean', min: 4, needWord: true, desc: 'Xếp các chữ cái thành từ tiếng Anh đúng.',
    rules: ['Xem nghĩa tiếng Việt, chạm các chữ cái theo đúng thứ tự.', 'Chạm vào ô đã xếp để xoá từ chỗ đó.', 'Dùng gợi ý thì từ đó không được tính đúng.'] },
  { id: 'dua-xe', name: 'Đua về đích', icon: '🏁', theme: 'track', min: 4, desc: 'Trả lời đúng để xe chạy, về đích trước rô-bốt!',
    rules: ['Mỗi câu đúng: xe của em tiến 1 bước.', 'Đúng 3 câu liên tiếp: TĂNG TỐC thêm 1 bước.', 'Rô-bốt tự chạy đều – mức càng khó rô-bốt càng nhanh.'] },
];
const gameById = (id) => GAMES.find((g) => g.id === id);
const SETTINGS = {
  'bong-bay': { de: { rise: 10, rounds: 10 }, vua: { rise: 8, rounds: 10 }, kho: { rise: 6, rounds: 12 } },
  'lat-the': { de: { pairs: 6 }, vua: { pairs: 8 }, kho: { pairs: 10 } },
  'nhanh-tay': { de: { secs: 75 }, vua: { secs: 60 }, kho: { secs: 45 } },
  'dung-sai': { de: { secs: 60 }, vua: { secs: 45 }, kho: { secs: 30 } },
  'xep-chu': { de: { hints: 99, words: 8 }, vua: { hints: 3, words: 8 }, kho: { hints: 0, words: 10 } },
  'dua-xe': { de: { robotMs: 7000 }, vua: { robotMs: 5000 }, kho: { robotMs: 3500 } },
};

// Đồng hồ trò chơi: chỉ chạy khi không tạm dừng
function useClock(running) {
  const [, force] = useState(0);
  const acc = useRef(0), last = useRef(null);
  useEffect(() => {
    if (!running) return;
    last.current = performance.now();
    const t = setInterval(() => force((x) => x + 1), 100);
    return () => { clearInterval(t); acc.current += performance.now() - last.current; last.current = null; };
  }, [running]);
  return acc.current + (last.current != null ? performance.now() - last.current : 0);
}
const optionsOf = (it) => shuffle([it.a, ...it.wrong.slice(0, 3)]);
const shortCls = (s) => (String(s).length > 28 ? 'g-xs' : String(s).length > 14 ? 'g-sm' : '');
const comboMult = (streak) => Math.min(4, 1 + Math.floor(streak / 3));

function Hud({ items }) {
  return html`<div class="g-hud">${items.filter(Boolean).map(([label, val, cls]) => html`<div class=${'g-hud-i ' + (cls || '')}><span>${label}</span><b>${val}</b></div>`)}</div>`;
}
function ComboTag({ streak }) {
  const m = comboMult(streak);
  if (streak < 2) return null;
  return html`<div class=${'combo ' + (m >= 3 ? 'hot' : '')} key=${streak}>🔥 ${streak} liên tiếp${m > 1 ? html` · <b>x${m}</b>` : ''}</div>`;
}

// Phản hồi chung khi trả lời: âm thanh, rung, hạt, chữ bay, rung màn hình
function feedback(ok, el, stage, text, streak = 0) {
  if (ok) { sfx('ok', streak); haptic('ok'); burstAt(el, { n: 14 + Math.min(streak, 8) * 3 }); if (text) floatText(el, text, streak >= 3 ? 'hot' : ''); }
  else { sfx('bad'); haptic('bad'); shake(stage); }
}

// ---------------------------------------------------------------------
//  1. BẮN BÓNG BAY
// ---------------------------------------------------------------------
function BalloonGame({ items, set, paused, onDone, stage }) {
  const rounds = Math.min(set.rounds, items.length);
  const [idx, setIdx] = useState(0);
  const [lives, setLives] = useState(3);
  const [state, setState] = useState({});
  const [reveal, setReveal] = useState(false);
  const st = useRef({ correct: 0, wrong: [], score: 0, streak: 0, maxCombo: 0, roundAt: 0 });
  const clock = useClock(!paused);
  const it = items[idx % items.length];
  const opts = useMemo(() => optionsOf(it), [idx]);
  const speed = Math.max(set.rise - 2.5, set.rise - idx * 0.2);
  const lock = useRef(false);
  useEffect(() => { st.current.roundAt = clock; }, [idx]);

  function next(livesLeft) {
    setTimeout(() => {
      if (idx + 1 >= rounds || livesLeft <= 0) {
        const s = st.current;
        onDone({ score: s.score, correct: s.correct, total: Math.min(idx + 1, rounds), wrong: s.wrong, seconds: clock / 1000, maxCombo: s.maxCombo,
          note: livesLeft <= 0 ? '💔 Hết tim rồi – chơi lại nhé!' : null });
        return;
      }
      setIdx(idx + 1); setState({}); setReveal(false); lock.current = false;
    }, 800);
  }
  function tap(o, e) {
    if (paused || lock.current || state[o]) return;
    const s = st.current;
    if (o === it.a) {
      lock.current = true; s.streak++; s.maxCombo = Math.max(s.maxCombo, s.streak);
      const pts = (10 + Math.max(0, Math.round(10 - (clock - s.roundAt) / 1000))) * comboMult(s.streak);
      s.score += pts; s.correct++;
      sfx('pop', s.streak); feedback(true, e.currentTarget, stage, '+' + pts, s.streak);
      setState((x) => ({ ...x, [o]: 'pop' })); next(lives);
    } else {
      s.streak = 0; feedback(false, null, stage);
      setState((x) => ({ ...x, [o]: 'bad' }));
      if (!s.wrong.includes(it)) s.wrong.push(it);
      const l = lives - 1; setLives(l);
      if (l <= 0) { lock.current = true; setReveal(true); next(0); }
    }
  }
  function escaped(o) {
    if (o !== it.a || lock.current) return;
    lock.current = true; st.current.streak = 0; feedback(false, null, stage); setReveal(true);
    if (!st.current.wrong.includes(it)) st.current.wrong.push(it);
    const l = lives - 1; setLives(l); next(l);
  }
  return html`
    <${Hud} items=${[['Câu', `${idx + 1}/${rounds}`], ['Tim', '❤️'.repeat(lives) + '🤍'.repeat(3 - lives)], ['Điểm', st.current.score, 'hl']]} />
    <${ComboTag} streak=${st.current.streak} />
    <div class="g-question" key=${'q' + idx}>${plainMath(it.q)}</div>
    <div class=${'balloon-sky ' + (paused ? 'paused' : '')} key=${idx}>
      <div class="cloud c1"></div><div class="cloud c2"></div>
      ${opts.map((o, i) => html`
        <button class=${'balloon c' + (i % 4) + ' ' + (state[o] || '') + (reveal && o === it.a ? ' reveal' : '')}
          style=${`left:${5 + i * 23.5}%;--rise:${(speed + i * 0.35).toFixed(2)}s;animation-delay:${i * 0.15}s`}
          onClick=${(e) => tap(o, e)} onAnimationEnd=${(e) => e.animationName === 'rise' && escaped(o)}>
          <span class=${shortCls(o)}>${plainMath(o)}</span>
        </button>`)}
    </div>`;
}

// ---------------------------------------------------------------------
//  2. LẬT THẺ TÌM CẶP
// ---------------------------------------------------------------------
function MemoryGame({ items, set, paused, onDone, stage }) {
  const pairs = Math.min(set.pairs, items.length);
  const cards = useMemo(() => shuffle(items.slice(0, pairs).flatMap((it, pid) => [
    { key: pid + 'q', pid, side: 'q', text: it.q }, { key: pid + 'a', pid, side: 'a', text: it.a }])), []);
  const [open, setOpen] = useState([]);
  const [done, setDone] = useState([]);
  const [misses, setMisses] = useState(0);
  const st = useRef({ streak: 0, maxCombo: 0, score: 0 });
  const clock = useClock(!paused && done.length < pairs);

  function flip(c, e) {
    if (paused || open.length === 2 || open.includes(c.key) || done.includes(c.pid)) return;
    sfx('flip');
    const o = [...open, c.key];
    setOpen(o);
    if (o.length < 2) return;
    const [a, b] = o.map((k) => cards.find((x) => x.key === k));
    const s = st.current;
    if (a.pid === b.pid) {
      s.streak++; s.maxCombo = Math.max(s.maxCombo, s.streak);
      const pts = 20 * comboMult(s.streak); s.score += pts;
      const el = e.currentTarget;
      setTimeout(() => feedback(true, el, stage, '+' + pts, s.streak), 250);
      const d = [...done, a.pid]; setDone(d); setOpen([]);
      if (d.length === pairs) {
        const secs = clock / 1000;
        const bonus = Math.max(0, Math.round(pairs * 12 - secs)) * 2;
        setTimeout(() => onDone({ score: s.score + bonus, correct: Math.max(0, pairs - Math.max(0, misses - pairs)), total: pairs,
          wrong: [], seconds: secs, maxCombo: s.maxCombo, note: bonus ? `⏱ Thưởng tốc độ: +${bonus}` : null }), 700);
      }
    } else {
      s.streak = 0;
      setTimeout(() => { sfx('bad'); haptic('bad'); setOpen([]); }, 750);
      setMisses((m) => m + 1);
    }
  }
  return html`
    <${Hud} items=${[['Đã ghép', `${done.length}/${pairs}`], ['Lật sai', misses], ['Thời gian', Math.round(clock / 1000) + 's'], ['Điểm', st.current.score, 'hl']]} />
    <${ComboTag} streak=${st.current.streak} />
    <div class=${'mem-grid p' + pairs}>
      ${cards.map((c) => { const shown = open.includes(c.key) || done.includes(c.pid); return html`
        <button class=${'mem-card ' + c.side + (shown ? ' shown' : '') + (done.includes(c.pid) ? ' done' : '')} onClick=${(e) => flip(c, e)} aria-label=${shown ? c.text : 'Thẻ úp'}>
          <span class="mem-inner">
            <span class="mem-back">${c.side === 'q' ? '❓' : '💡'}</span>
            <span class=${'mem-front ' + shortCls(c.text)}>${plainMath(c.text)}</span>
          </span>
        </button>`; })}
    </div>`;
}

// ---------------------------------------------------------------------
//  3. NHANH TAY
// ---------------------------------------------------------------------
function SpeedGame({ items, set, paused, onDone, stage }) {
  const secs = set.secs;
  const [pos, setPos] = useState(0);
  const [flash, setFlash] = useState('');
  const st = useRef({ correct: 0, total: 0, wrong: [], score: 0, streak: 0, maxCombo: 0, ended: false });
  const clock = useClock(!paused);
  const left = Math.max(0, secs - clock / 1000);
  const it = items[pos % items.length];
  const opts = useMemo(() => optionsOf(it), [pos]);
  const lastTick = useRef(99);
  const s = st.current;

  useEffect(() => {
    const l = Math.ceil(left);
    if (l <= 5 && l > 0 && l !== lastTick.current) { lastTick.current = l; sfx('tick'); }
    if (left <= 0 && !s.ended) { s.ended = true; onDone({ score: s.score, correct: s.correct, total: s.total, wrong: s.wrong, seconds: secs, maxCombo: s.maxCombo }); }
  }, [Math.ceil(left)]);
  function answer(o, el) {
    if (paused || s.ended) return;
    s.total++;
    if (o === it.a) {
      s.correct++; s.streak++; s.maxCombo = Math.max(s.maxCombo, s.streak);
      const pts = 10 * comboMult(s.streak); s.score += pts;
      feedback(true, el, stage, '+' + pts, s.streak); setFlash('ok');
    } else { s.streak = 0; feedback(false, el, stage); setFlash('bad'); if (!s.wrong.includes(it)) s.wrong.push(it); }
    setTimeout(() => setFlash(''), 220);
    setPos((p) => p + 1);
  }
  const btns = useRef([]);
  useEffect(() => {
    const h = (e) => { const n = Number(e.key); if (n >= 1 && n <= opts.length) answer(opts[n - 1], btns.current[n - 1]); };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  });
  return html`
    <${Hud} items=${[['Còn lại', Math.ceil(left) + 's', left < 10 ? 'danger' : ''], ['Đúng', s.correct], ['Điểm', s.score, 'hl']]} />
    <div class="g-timebar"><i style=${`width:${(left / secs) * 100}%`}></i></div>
    <${ComboTag} streak=${s.streak} />
    <div class=${'g-question big ' + flash} key=${'q' + pos}>${plainMath(it.q)}</div>
    <div class="g-options">
      ${opts.map((o, i) => html`<button class=${'g-opt o' + i} ref=${(el) => (btns.current[i] = el)} onClick=${(e) => answer(o, e.currentTarget)}>
        <kbd>${i + 1}</kbd><span class=${shortCls(o)}>${plainMath(o)}</span></button>`)}
    </div>`;
}

// ---------------------------------------------------------------------
//  4. ĐÚNG HAY SAI
// ---------------------------------------------------------------------
function TrueFalseGame({ items, set, paused, onDone, stage }) {
  const secs = set.secs;
  const [pos, setPos] = useState(0);
  const [flash, setFlash] = useState('');
  const st = useRef({ correct: 0, total: 0, wrong: [], score: 0, streak: 0, maxCombo: 0, ended: false, busy: false });
  const clock = useClock(!paused);
  const left = Math.max(0, secs - clock / 1000);
  const it = items[pos % items.length];
  const shown = useMemo(() => (Math.random() < 0.5 ? { v: it.a, truth: true } : { v: it.wrong[rand(0, it.wrong.length - 1)], truth: false }), [pos]);
  const yes = useRef(), no = useRef();
  const s = st.current;
  const lastTick = useRef(99);

  useEffect(() => {
    const l = Math.ceil(left);
    if (l <= 5 && l > 0 && l !== lastTick.current) { lastTick.current = l; sfx('tick'); }
    if (left <= 0 && !s.ended) { s.ended = true; onDone({ score: s.score, correct: s.correct, total: s.total, wrong: s.wrong, seconds: secs, maxCombo: s.maxCombo }); }
  }, [Math.ceil(left)]);
  function answer(says) {
    if (paused || s.ended || s.busy) return;
    s.busy = true; s.total++;
    const el = says ? yes.current : no.current;
    if (says === shown.truth) {
      s.correct++; s.streak++; s.maxCombo = Math.max(s.maxCombo, s.streak);
      const pts = 10 + (s.streak >= 3 ? 5 * Math.min(s.streak - 2, 4) : 0); s.score += pts;
      feedback(true, el, stage, '+' + pts, s.streak); setFlash('ok');
    } else { s.streak = 0; feedback(false, el, stage); setFlash('bad'); if (!s.wrong.includes(it)) s.wrong.push(it); }
    setTimeout(() => { setFlash(''); setPos((p) => p + 1); s.busy = false; }, 260);
  }
  useEffect(() => {
    const h = (e) => { if (e.key === 'ArrowLeft') answer(true); if (e.key === 'ArrowRight') answer(false); };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  });
  return html`
    <${Hud} items=${[['Còn lại', Math.ceil(left) + 's', left < 10 ? 'danger' : ''], ['Đúng', s.correct], ['Điểm', s.score, 'hl']]} />
    <div class="g-timebar"><i style=${`width:${(left / secs) * 100}%`}></i></div>
    <${ComboTag} streak=${s.streak} />
    <div class=${'tf-card ' + flash} key=${'c' + pos}>${plainMath(statement(it, shown.v))}</div>
    <div class="tf-btns">
      <button class="tf-yes" ref=${yes} onClick=${() => answer(true)}>✔ Đúng <kbd>←</kbd></button>
      <button class="tf-no" ref=${no} onClick=${() => answer(false)}>✘ Sai <kbd>→</kbd></button>
    </div>`;
}

// ---------------------------------------------------------------------
//  5. XẾP CHỮ
// ---------------------------------------------------------------------
function ScrambleGame({ items, set, paused, onDone, stage }) {
  const words = useMemo(() => items.filter(canScramble).slice(0, set.words), []);
  const [pos, setPos] = useState(0);
  const [picked, setPicked] = useState([]);
  const [shakeIt, setShake] = useState(false);
  const [solved, setSolved] = useState(false);
  const [hints, setHints] = useState(set.hints);
  const st = useRef({ correct: 0, wrong: [], hinted: false, score: 0, streak: 0, maxCombo: 0 });
  const clock = useClock(!paused);
  const it = words[pos];
  const target = it.word.toUpperCase();
  const tiles = useMemo(() => { let t; do { t = shuffle(target.split('')); } while (t.join('') === target && target.length > 2); return t; }, [pos]);
  const sol = useMemo(() => { const used = new Set(); return target.split('').map((ch) => { const j = tiles.findIndex((t, k) => t === ch && !used.has(k)); used.add(j); return j; }); }, [pos]);
  const guess = picked.map((i) => tiles[i]).join('');
  const slotsRef = useRef();
  const s = st.current;

  function finishWord(ok) {
    if (ok && !s.hinted) {
      s.correct++; s.streak++; s.maxCombo = Math.max(s.maxCombo, s.streak);
      const pts = (10 + target.length * 2) * comboMult(s.streak); s.score += pts;
      feedback(true, slotsRef.current, stage, '+' + pts, s.streak);
    } else if (ok) { s.streak = 0; s.score += 5; sfx('ok'); }
    if ((!ok || s.hinted) && !s.wrong.includes(it)) s.wrong.push(it);
    setSolved(true);
    setTimeout(() => {
      if (pos + 1 >= words.length) {
        onDone({ score: s.score, correct: s.correct, total: words.length, wrong: s.wrong, seconds: clock / 1000, maxCombo: s.maxCombo });
        return;
      }
      setPos(pos + 1); setPicked([]); setSolved(false); s.hinted = false;
    }, 950);
  }
  function tap(i) {
    if (paused || solved || picked.includes(i)) return;
    sfx('tap');
    const p = [...picked, i]; setPicked(p);
    if (p.length === target.length) {
      if (p.map((k) => tiles[k]).join('') === target) finishWord(true);
      else { s.streak = 0; sfx('bad'); haptic('bad'); setShake(true); setTimeout(() => { setShake(false); setPicked([]); }, 500); }
    }
  }
  function hint() {
    if (!hints || solved) return;
    s.hinted = true; setHints(hints - 1);
    let k = 0;
    while (k < picked.length && tiles[picked[k]] === target[k]) k++;
    const p = sol.slice(0, k + 1);
    setPicked(p);
    if (p.length === target.length) finishWord(true);
  }
  return html`
    <${Hud} items=${[['Từ', `${pos + 1}/${words.length}`], ['Đúng', s.correct], ['Điểm', s.score, 'hl']]} />
    <${ComboTag} streak=${s.streak} />
    <div class="g-question" key=${'q' + pos}>Nghĩa: <b>${it.a}</b></div>
    <div ref=${slotsRef} class=${'scr-slots ' + (shakeIt ? 'shake' : '') + (solved ? ' solved' : '')}>
      ${target.split('').map((_, k) => html`<span class=${'scr-slot ' + (guess[k] ? 'filled' : '')} onClick=${() => !solved && setPicked(picked.slice(0, k))}>${solved ? target[k] : guess[k] || ''}</span>`)}
    </div>
    <div class="scr-tiles">
      ${tiles.map((ch, i) => html`<button class=${'scr-tile ' + (picked.includes(i) ? 'used' : '')} onClick=${() => tap(i)}>${ch}</button>`)}
    </div>
    <div class="row center-row">
      <button class="g-btn ghost" disabled=${solved} onClick=${() => setPicked(picked.slice(0, -1))}>⌫ Xoá</button>
      <button class="g-btn ghost" disabled=${solved || !hints} onClick=${hint}>💡 Gợi ý${hints < 99 ? ` (${hints})` : ''}</button>
      <button class="g-btn ghost" disabled=${solved} onClick=${() => { setPicked([]); s.streak = 0; finishWord(false); }}>Bỏ qua</button>
    </div>`;
}

// ---------------------------------------------------------------------
//  6. ĐUA VỀ ĐÍCH
// ---------------------------------------------------------------------
function RaceGame({ items, set, paused, onDone, stage }) {
  const GOAL = 10;
  const [me, setMe] = useState(0);
  const [pos, setPos] = useState(0);
  const [flash, setFlash] = useState('');
  const [boost, setBoost] = useState(false);
  const st = useRef({ correct: 0, total: 0, wrong: [], streak: 0, maxCombo: 0, ended: false });
  const clock = useClock(!paused && !st.current.ended);
  const robot = Math.min(GOAL, Math.floor(clock / set.robotMs));
  const it = items[pos % items.length];
  const opts = useMemo(() => optionsOf(it), [pos]);
  const carRef = useRef();
  const s = st.current;

  function end(win) {
    if (s.ended) return;
    s.ended = true;
    if (!win) { sfx('lose'); }
    setTimeout(() => onDone({ score: s.correct * 10 + (win ? 100 : 0) + (win ? Math.max(0, (GOAL - robot) * 10) : 0), correct: s.correct, total: s.total,
      wrong: s.wrong, seconds: clock / 1000, maxCombo: s.maxCombo, win, note: win ? '🏆 Em về đích trước rô-bốt!' : '🤖 Rô-bốt về trước rồi – thử lại nhé!' }), 900);
  }
  useEffect(() => { if (robot >= GOAL && me < GOAL) end(false); }, [robot]);
  function answer(o, el) {
    if (paused || s.ended) return;
    s.total++;
    if (o === it.a) {
      s.correct++; s.streak++; s.maxCombo = Math.max(s.maxCombo, s.streak);
      const extra = s.streak > 0 && s.streak % 3 === 0 ? 1 : 0;
      const m = Math.min(GOAL, me + 1 + extra); setMe(m); setFlash('ok');
      feedback(true, el, stage, extra ? 'TĂNG TỐC! 🚀' : '+1 bước', s.streak);
      if (extra) { setBoost(true); setTimeout(() => setBoost(false), 900); burstAt(carRef.current, { n: 20 }); }
      if (m >= GOAL) end(true);
    } else { s.streak = 0; setFlash('bad'); feedback(false, el, stage); if (!s.wrong.includes(it)) s.wrong.push(it); }
    setTimeout(() => setFlash(''), 250);
    setPos((p) => p + 1);
  }
  const pctOf = (v) => `calc(${(v / GOAL) * 100}% - ${(v / GOAL) * 40}px)`;
  return html`
    <div class=${'race-track ' + (paused ? 'paused' : '')}>
      <div class="lane"><span class="lane-name">Em</span><div class="road"><span ref=${carRef} class=${'car me ' + (boost ? 'boost' : '')} style=${`left:${pctOf(me)}`}>🏎️</span></div><span class="flag">🏁</span></div>
      <div class="lane"><span class="lane-name">Rô-bốt</span><div class="road"><span class="car bot" style=${`left:${pctOf(robot)}`}>🤖</span></div><span class="flag">🏁</span></div>
      <div class="race-score"><b>${me}</b> / ${GOAL} bước · rô-bốt <b>${robot}</b></div>
    </div>
    <${ComboTag} streak=${s.streak} />
    <div class=${'g-question big ' + flash} key=${'q' + pos}>${plainMath(it.q)}</div>
    <div class="g-options">
      ${opts.map((o, i) => html`<button class=${'g-opt o' + i} onClick=${(e) => answer(o, e.currentTarget)}><kbd>${i + 1}</kbd><span class=${shortCls(o)}>${plainMath(o)}</span></button>`)}
    </div>`;
}

const PLAY = { 'bong-bay': BalloonGame, 'lat-the': MemoryGame, 'nhanh-tay': SpeedGame, 'dung-sai': TrueFalseGame, 'xep-chu': ScrambleGame, 'dua-xe': RaceGame };

// ---------------------------------------------------------------------
//  Màn chơi toàn màn hình: đếm ngược → chơi (tạm dừng được) → kết quả
// ---------------------------------------------------------------------
function GameScreen({ game, pack, diff, profile, sessions, onExit, onSaved, onChangeDiff }) {
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState('count'); // count | play | result
  const [count, setCount] = useState(3);
  const [paused, setPaused] = useState(false);
  const [res, setRes] = useState(null);
  const [mute, setMuteS] = useState(isMuted());
  const stage = useRef();
  const items = useMemo(() => (pack.regen ? pack.regen() : shuffle(pack.items)), [round]);
  const G = PLAY[game.id];
  const set = SETTINGS[game.id][diff];

  // khoá cuộn trang phía sau, phím Esc = tạm dừng
  useEffect(() => {
    document.body.classList.add('game-open');
    return () => document.body.classList.remove('game-open');
  }, []);
  useEffect(() => {
    const h = (e) => { if (e.key === 'Escape' && phase === 'play') setPaused((p) => !p); };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, [phase]);
  // tự tạm dừng khi chuyển sang ứng dụng/tab khác
  useEffect(() => {
    const h = () => { if (document.hidden && phase === 'play') setPaused(true); };
    document.addEventListener('visibilitychange', h); return () => document.removeEventListener('visibilitychange', h);
  }, [phase]);
  // đếm ngược 3-2-1
  useEffect(() => {
    if (phase !== 'count') return;
    if (count === 0) { sfx('go'); const t = setTimeout(() => setPhase('play'), 600); return () => clearTimeout(t); }
    sfx('tick');
    const t = setTimeout(() => setCount(count - 1), 700);
    return () => clearTimeout(t);
  }, [phase, count]);

  async function done(r) {
    const mult = DIFFS[diff].mult;
    const score = Math.round(r.score * mult);
    const label = `${pack.label} · ${DIFFS[diff].label}`.slice(0, 120);
    const session = { game: game.name, pack: label, score, correct: r.correct, total: r.total, seconds: Math.round(r.seconds), created_at: new Date().toISOString(), stars: 0 };
    const before = progressOf(sessions);
    const after = progressOf([...sessions, session]);
    const stars = roundStars(r.correct, r.total);
    const out = { ...r, score, stars, session, before, after,
      xp: after.xp - before.xp, record: score > (before.best[game.id] || 0) && before.best[game.id] > 0,
      newBadges: BADGES.filter((b) => after.badges.includes(b.id) && !before.badges.includes(b.id)),
      challenge: doneChallenge(session) && !before.challengeToday, reward: null };
    setRes(out); setPhase('result');
    if (stars >= 2 || r.win) { sfx('win'); haptic('win'); confetti(stars === 3 ? 160 : 90); } else if (stars === 0) sfx('lose');
    if (profile.role === 'student') {
      try {
        const got = await rpc('finish_game', { p_game: game.name, p_pack: label, p_score: score, p_correct: r.correct, p_total: r.total, p_seconds: Math.round(r.seconds) });
        session.stars = got || 0;
        setRes((x) => ({ ...x, reward: got || 0 }));
      } catch (e) { setRes((x) => ({ ...x, reward: 0 })); toast(e.message, 'error'); }
    }
    onSaved(session);
  }
  const again = () => { setRes(null); setPaused(false); setCount(3); setPhase('count'); setRound((x) => x + 1); };

  return html`
    <div class=${'game-screen theme-' + game.theme} role="dialog" aria-label=${game.name}>
      <div class="gs-top">
        ${phase === 'play' ? html`<button class="gs-btn" aria-label="Tạm dừng" onClick=${() => setPaused(true)}>⏸</button>`
          : html`<button class="gs-btn" aria-label="Thoát" onClick=${onExit}>✕</button>`}
        <div class="gs-title"><span>${game.icon} ${game.name}</span><small>${pack.label} · ${DIFFS[diff].label}</small></div>
        <button class="gs-btn" aria-label=${mute ? 'Bật âm thanh' : 'Tắt âm thanh'} onClick=${() => { setMuted(!mute); setMuteS(!mute); }}>${mute ? '🔇' : '🔊'}</button>
      </div>
      <div class="gs-body" ref=${stage}>
        ${phase === 'count' && html`<div class="countdown" key=${count}>${count || 'Bắt đầu!'}</div>`}
        ${phase === 'play' && html`<div class="g-stage" key=${round}><${G} items=${items} set=${set} paused=${paused} onDone=${done} stage=${stage.current} /></div>`}
        ${phase === 'result' && res && html`<${ResultScreen} res=${res} game=${game} profile=${profile} onAgain=${again} onExit=${onExit} onChangeDiff=${onChangeDiff} />`}
      </div>
      ${paused && phase === 'play' && html`
        <div class="pause-layer">
          <div class="pause-card">
            <div class="pause-ico">⏸</div>
            <h2>Tạm dừng</h2>
            <button class="g-btn primary big" onClick=${() => setPaused(false)}>▶ Chơi tiếp</button>
            <button class="g-btn" onClick=${again}>🔁 Chơi lại từ đầu</button>
            <button class="g-btn ghost" onClick=${onExit}>Về sảnh</button>
          </div>
        </div>`}
    </div>`;
}

function XpBar({ from, to }) {
  // chạy thanh XP từ giá trị cũ tới mới; nếu lên cấp thì chạy hết thanh rồi sang cấp mới
  const [lv, setLv] = useState(from.level);
  const [w, setW] = useState(from.level.into / from.level.need);
  useEffect(() => {
    const t1 = setTimeout(() => {
      if (to.level.lv > from.level.lv) {
        setW(1);
        setTimeout(() => { setLv(to.level); setW(0); setTimeout(() => setW(to.level.into / to.level.need), 60); sfx('level'); confetti(140); }, 900);
      } else setW(to.level.into / to.level.need);
    }, 700);
    return () => clearTimeout(t1);
  }, []);
  return html`
    <div class="xp">
      <div class="xp-lv">Cấp <b>${lv.lv}</b></div>
      <div class="xp-bar"><i style=${`width:${Math.round(w * 100)}%`}></i></div>
      <div class="xp-num">${lv.lv === to.level.lv ? `${to.level.into}/${to.level.need}` : ''} XP</div>
    </div>
    ${to.level.lv > from.level.lv && html`<div class="levelup">⬆ LÊN CẤP ${to.level.lv}! <span>${titleOf(to.level.lv)}</span></div>`}`;
}

function ResultScreen({ res, game, profile, onAgain, onExit, onChangeDiff }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const ts = [1, 2, 3].map((i) => setTimeout(() => { if (i <= res.stars) { setShown(i); sfx('star', i - 1); } }, 350 + i * 380));
    return () => ts.forEach(clearTimeout);
  }, []);
  const msg = res.stars === 3 ? 'Xuất sắc!' : res.stars === 2 ? 'Giỏi lắm!' : res.stars === 1 ? 'Khá tốt!' : 'Cố lên nào!';
  return html`
    <div class="result">
      <div class="r-stars">${[1, 2, 3].map((i) => html`<span class=${'r-star s' + i + (i <= shown ? ' on' : '')}>★</span>`)}</div>
      <h2 class="r-title">${msg}</h2>
      ${res.note && html`<p class="r-note">${res.note}</p>`}
      <div class="r-score"><b>${res.score.toLocaleString('vi-VN')}</b> điểm ${res.record && html`<span class="r-record">🏆 Kỷ lục mới!</span>`}</div>
      <div class="r-stats">
        <div><b>${res.correct}/${res.total}</b><span>câu đúng</span></div>
        <div><b>${res.maxCombo || 0}</b><span>chuỗi dài nhất</span></div>
        <div><b>${Math.round(res.seconds)}s</b><span>thời gian</span></div>
      </div>
      <div class="r-xp">
        <div class="r-xp-gain">+${res.xp} XP${res.challenge ? html` <span class="r-ch">🎯 Thử thách hôm nay +50</span>` : ''}</div>
        <${XpBar} from=${res.before} to=${res.after} />
      </div>
      ${res.newBadges.length > 0 && html`
        <div class="r-badges">${res.newBadges.map((b) => html`<div class="r-badge"><span>${b.icon}</span><div><b>Huy hiệu mới: ${b.name}</b><small>${b.desc}</small></div></div>`)}</div>`}
      ${profile.role === 'student' && (res.reward == null ? html`<p class="small muted">Đang lưu…</p>`
        : res.reward > 0 ? html`<div class="g-star">+${res.reward} ⭐ sao thưởng!</div>`
        : html`<p class="r-hint">Đúng từ 80% (ít nhất 8 câu) để nhận ⭐ – mỗi ngày có giới hạn.</p>`)}
      ${res.wrong.length > 0 && html`
        <details class="r-review">
          <summary>📘 Ôn lại ${res.wrong.length} câu chưa đúng</summary>
          ${res.wrong.slice(0, 12).map((w) => html`<div class="g-review-row"><span>${plainMath(w.q)}</span><b>${plainMath(w.a)}</b></div>`)}
        </details>`}
      <div class="r-actions">
        <button class="g-btn primary big" onClick=${onAgain}>🔁 Chơi lại</button>
        <button class="g-btn" onClick=${onChangeDiff}>Đổi độ khó</button>
        <button class="g-btn ghost" onClick=${onExit}>Về sảnh</button>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------
//  Bảng chuẩn bị: luật chơi + chọn độ khó
// ---------------------------------------------------------------------
function PreGame({ game, pack, best, bestStars, onStart, onClose }) {
  const [diff, setDiff] = useState(localStorage.getItem('game-diff-' + game.id) || 'vua');
  const start = () => { localStorage.setItem('game-diff-' + game.id, diff); onStart(diff); };
  return html`
    <div class="sheet-layer" onClick=${(e) => e.target === e.currentTarget && onClose()}>
      <div class=${'sheet theme-' + game.theme}>
        <div class="sheet-art"><span>${game.icon}</span></div>
        <h2>${game.name}</h2>
        <p class="sheet-pack">${pack.label}</p>
        <ul class="sheet-rules">${game.rules.map((r) => html`<li>${r}</li>`)}</ul>
        <div class="diff-pick" role="radiogroup" aria-label="Độ khó">
          ${Object.entries(DIFFS).map(([k, d]) => html`<button role="radio" aria-checked=${diff === k} class=${'diff ' + k + (diff === k ? ' on' : '')} onClick=${() => { sfx('tap'); setDiff(k); }}>
            <b>${d.label}</b><small>điểm x${d.mult}</small></button>`)}
        </div>
        ${best > 0 && html`<p class="sheet-best">Kỷ lục của em: <b>${best.toLocaleString('vi-VN')}</b> · ${'★'.repeat(bestStars)}${'☆'.repeat(3 - bestStars)}</p>`}
        <button class="g-btn primary big full" onClick=${start}>▶ Bắt đầu</button>
        <button class="g-btn ghost full" onClick=${onClose}>Để sau</button>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------
//  SẢNH GÓC TRÒ CHƠI
// ---------------------------------------------------------------------
const SOURCES = [
  { id: 'toan', label: '🧮 Toán 6' },
  { id: 'anh', label: '🌍 Tiếng Anh' },
  { id: 'on', label: '📚 Ôn bài đã làm' },
  { id: 'ai', label: '✨ AI theo bài học' },
];

async function allRows(build) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = await q(build().range(from, from + 999));
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

export function GameHub({ profile }) {
  const isStudent = profile.role === 'student';
  const preset = useMemo(() => { const p = sessionStorage.getItem('game-pack'); sessionStorage.removeItem('game-pack'); return p; }, []);
  const [source, setSource] = useState(preset ? 'on' : 'toan');
  const [topics, setTopics] = useState(['tinh']);
  const [units, setUnits] = useState(['u1']);
  const [reviewId, setReviewId] = useState(preset ? preset.replace('bai:', '') : '');
  const [aiPick, setAiPick] = useState({ subject: 'Khoa học tự nhiên', lesson: '' });
  const [aiPack, setAiPack] = useState(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [pre, setPre] = useState(null); // game đang xem luật
  const [playing, setPlaying] = useState(null); // { game, pack, diff }
  const [local, setLocal] = useState([]); // lượt chơi thử của người giao bài (không lưu)

  const [data, err, reload] = useLoad(async () => {
    const sid = isStudent ? profile.id : null;
    const [status, sessions, done] = await Promise.all([
      isStudent ? rpc('game_status') : Promise.resolve(null),
      isStudent ? allRows(() => sb.from('game_sessions').select('game, pack, score, correct, total, seconds, stars, created_at').eq('student_id', sid).order('created_at')) : Promise.resolve([]),
      isStudent ? q(sb.from('submissions').select('assignment_id, assignments(id, title, subject)').eq('student_id', sid).eq('status', 'returned').order('returned_at', { ascending: false }).limit(30))
        : q(sb.from('assignments').select('id, title, subject').eq('teacher_id', profile.id).order('created_at', { ascending: false }).limit(30)),
    ]);
    const assignments = isStudent ? done.map((d) => d.assignments).filter(Boolean) : done;
    return { status, sessions, assignments };
  });
  const [review] = useLoad(async () => {
    if (source !== 'on') return null;
    const ids = reviewId ? [reviewId] : (data ? data.assignments.map((a) => a.id) : []);
    if (!ids.length) return [];
    const qs = await q(sb.from('questions').select('id, type, prompt, options, question_keys(accepted)').in('assignment_id', ids).in('type', ['mcq', 'short']));
    return reviewItems(qs);
  }, [source, reviewId, !!data]);

  // học sinh: lượt vừa chơi giữ tạm ở 'local' cho tới khi tải lại từ máy chủ; người giao bài: chỉ giữ tạm
  useEffect(() => { if (isStudent) setLocal([]); }, [data]);
  const sessions = useMemo(() => (data ? [...data.sessions, ...local] : []), [data, local]);
  const prog = useMemo(() => progressOf(sessions), [sessions]);
  const challenge = useMemo(() => dailyChallenge(), []);

  if (err) return html`<${ErrorBox} msg=${err} />`;
  if (!data) return html`<${Loading} />`;

  // Bộ câu hỏi đang chọn
  const mathPack = (ids) => {
    const names = MATH_TOPICS.filter((t) => ids.includes(t.id)).map((t) => t.name);
    return { label: 'Toán · ' + (names.length > 2 ? names.length + ' chủ đề' : names.join(', ')), regen: () => mathItems(ids, 40) };
  };
  const enPack = (ids) => {
    const names = EN_UNITS.filter((u) => ids.includes(u.id)).map((u) => u.name.split('.')[0]);
    return { label: 'Tiếng Anh · ' + names.join(', '), items: englishItems(ids) };
  };
  let pack = null;
  if (source === 'toan' && topics.length) pack = mathPack(topics);
  else if (source === 'anh' && units.length) pack = enPack(units);
  else if (source === 'on' && review && review.length) {
    const a = data.assignments.find((x) => x.id === reviewId);
    pack = { label: 'Ôn bài · ' + (a ? a.title : 'tất cả bài đã làm'), items: review };
  } else if (source === 'ai' && aiPack) pack = aiPack;
  const sample = pack ? (pack.regen ? pack.regen() : pack.items) : [];
  const okFor = (g) => sample.length >= g.min && (!g.needWord || sample.filter(canScramble).length >= 4);

  async function makeAi() {
    if (!aiPick.subject || !(aiPick.lesson || aiPick.chapter)) { toast('Hãy chọn môn và bài học.', 'error'); return; }
    setAiBusy(true);
    try {
      const lesson = aiPick.lesson || aiPick.chapter;
      const r = await ai({ action: 'game_quiz', subject: aiPick.subject, lesson });
      setAiPack({ label: `AI · ${aiPick.subject} · ${lesson}`.slice(0, 100), items: r.items });
      toast(`AI đã soạn ${r.items.length} câu hỏi. Chọn trò chơi bên dưới nhé!`);
    } catch (e) { toast(e.message, 'error'); }
    setAiBusy(false);
  }
  function playChallenge() {
    const g = gameById(challenge.game);
    const p = challenge.source === 'toan' ? mathPack(challenge.ids) : enPack(challenge.ids);
    if (challenge.source === 'toan') { setSource('toan'); setTopics(challenge.ids); } else { setSource('anh'); setUnits(challenge.ids); }
    setPre({ game: g, pack: p });
  }
  const onSaved = (s) => setLocal((l) => [...l, s]);

  if (playing) return html`<${GameScreen} key=${playing.key} game=${playing.game} pack=${playing.pack} diff=${playing.diff} profile=${profile} sessions=${sessions}
    onSaved=${onSaved} onExit=${() => { setPlaying(null); reload(); }}
    onChangeDiff=${() => { setPre({ game: playing.game, pack: playing.pack }); setPlaying(null); }} />`;

  const st = data.status;
  if (st && st.locked) return html`
    <div class="card center g-lock">
      <div class="g-face">🔒</div>
      <h2>Làm xong bài rồi chơi nhé!</h2>
      <p>Em còn <b>${st.pending}</b> bài anh giao chưa nộp. Nộp xong là Góc trò chơi tự mở.</p>
      <a class="btn primary" href="#/">Đi làm bài</a>
    </div>`;

  const toggle = (arr, set, id) => set(arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
  const lv = prog.level;
  const chGame = gameById(challenge.game);
  const recent = sessions.slice(-6).reverse();

  return html`
    <div class="lobby">
      <div class="player-card">
        <div class="pc-avatar"><span>${(profile.full_name || '?').trim().split(/\s+/).pop()[0]}</span><b class="pc-lv">${lv.lv}</b></div>
        <div class="pc-main">
          <div class="pc-name">${profile.full_name}<span class="pc-title">${titleOf(lv.lv)}</span></div>
          <div class="pc-xp"><div class="xp-bar"><i style=${`width:${Math.round((lv.into / lv.need) * 100)}%`}></i></div><span>${lv.into}/${lv.need} XP tới cấp ${lv.lv + 1}</span></div>
        </div>
        <div class="pc-stats">
          <div title="Chuỗi ngày chơi liên tiếp"><b>🔥 ${prog.streak}</b><span>ngày liên tiếp</span></div>
          <div><b>🏅 ${prog.badges.length}/${BADGES.length}</b><span>huy hiệu</span></div>
          ${st ? html`<div><b>⭐ ${st.stars_today}/${st.cap}</b><span>sao hôm nay</span></div>` : html`<div><b>🧪</b><span>chơi thử</span></div>`}
        </div>
      </div>

      <div class=${'challenge-card ' + (prog.challengeToday ? 'done' : '')}>
        <div class="ch-ico">🎯</div>
        <div class="ch-main">
          <small>THỬ THÁCH HÔM NAY · +50 XP</small>
          <b>${chGame.icon} ${chGame.name} – ${challenge.label}</b>
          <span>Đúng từ 80% trở lên ở mức bất kỳ.</span>
        </div>
        ${prog.challengeToday ? html`<span class="ch-done">✔ Đã xong</span>` : html`<button class="g-btn primary" onClick=${playChallenge}>Chơi ngay</button>`}
      </div>

      <div class="card">
        <div class="card-title">① Chọn nội dung ôn</div>
        <div class="seg src-seg">${SOURCES.map((s) => html`<button class=${source === s.id ? 'on' : ''} onClick=${() => setSource(s.id)}>${s.label}</button>`)}</div>
        ${source === 'toan' && html`
          <div class="chips sub">${MATH_TOPICS.map((t) => html`<button class=${'chip ' + (topics.includes(t.id) ? 'on' : '')} onClick=${() => toggle(topics, setTopics, t.id)}>${t.icon} ${t.name}</button>`)}</div>
          <p class="small muted">Câu hỏi tự sinh mới mỗi lượt. Chọn được nhiều chủ đề.</p>`}
        ${source === 'anh' && html`
          <div class="chips sub">${EN_UNITS.map((u) => html`<button class=${'chip ' + (units.includes(u.id) ? 'on' : '')} onClick=${() => toggle(units, setUnits, u.id)}>${u.name}</button>`)}</div>
          <p class="small muted">Từ vựng Tiếng Anh 6 (Global Success). Chọn nhiều Unit để ôn tổng hợp.</p>`}
        ${source === 'on' && html`
          ${data.assignments.length === 0 ? html`<p class="muted">Chưa có bài nào được trả. Làm bài anh giao xong là có câu hỏi để ôn ở đây.</p>` : html`
            <label>Bài muốn ôn
              <select value=${reviewId} onChange=${(e) => setReviewId(e.target.value)}>
                <option value="">Tất cả bài đã làm</option>
                ${data.assignments.map((a) => html`<option value=${a.id}>${a.subject} · ${a.title}</option>`)}
              </select>
            </label>
            ${review && review.length === 0 && html`<p class="small muted">Bài này không có câu trắc nghiệm / điền đáp án để chơi.</p>`}
            ${review && review.length > 0 && html`<p class="small muted">${review.length} câu hỏi từ bài đã làm.</p>`}`}`}
        ${source === 'ai' && html`
          <div class="ai-game">
            <${LessonPicker} subject=${aiPick.subject} onPick=${(p) => { setAiPick(p); setAiPack(null); }} />
            <button class="btn primary" disabled=${aiBusy} onClick=${makeAi}><${Icon} name="sparkles" /> ${aiBusy ? 'AI đang soạn câu hỏi…' : 'AI tạo câu hỏi'}</button>
            ${aiPack && html`<p class="small ok-text">✔ ${aiPack.items.length} câu hỏi: ${aiPack.label}</p>`}
            <p class="small muted">AI soạn câu hỏi theo đúng bài trong SGK lớp 6 (tối đa 15 lần mỗi ngày).</p>
          </div>`}
      </div>

      <div class="section-title">② Chọn trò chơi</div>
      ${!pack && html`<p class="muted small">Chọn nội dung ở trên trước nhé.</p>`}
      <div class="game-grid2">
        ${GAMES.map((g) => { const can = pack && okFor(g), best = prog.best[g.id] || 0, stars = prog.bestStars[g.id] || 0; return html`
          <button class=${'game-tile theme-' + g.theme + (can ? '' : ' off')} disabled=${!can} onClick=${() => { sfx('tap'); setPre({ game: g, pack }); }}>
            ${!best && html`<span class="gt-new">MỚI</span>`}
            <span class="gt-art">${g.icon}</span>
            <b class="gt-name">${g.name}</b>
            <span class="gt-desc">${g.needWord && pack && !can ? 'Chỉ chơi với từ vựng Tiếng Anh' : g.desc}</span>
            <span class="gt-best">${best ? html`<span class="gt-stars">${'★'.repeat(stars)}<i>${'★'.repeat(3 - stars)}</i></span> Kỷ lục ${best.toLocaleString('vi-VN')}` : 'Chưa chơi'}</span>
          </button>`; })}
      </div>

      <div class="section-title">🏅 Huy hiệu</div>
      <div class="badge-grid">
        ${BADGES.map((b) => { const on = prog.badges.includes(b.id), pr = b.prog && b.prog(prog); return html`
          <div class=${'badge ' + (on ? 'on' : '')} title=${b.desc}>
            <span class="bd-ico">${b.icon}</span>
            <b>${b.name}</b>
            <small>${on ? b.desc : pr ? `${Math.min(pr[0], pr[1])}/${pr[1]}` : b.desc}</small>
            ${!on && pr && html`<div class="bd-bar"><i style=${`width:${Math.min(100, (pr[0] / pr[1]) * 100)}%`}></i></div>`}
          </div>`; })}
      </div>

      ${recent.length > 0 && html`
        <div class="card">
          <div class="card-title">🕹️ Lượt chơi gần đây</div>
          <ul class="star-log">
            ${recent.map((s) => html`<li><span class="grow"><b>${s.game}</b> · ${s.pack}<br /><span class="small muted">${relTime(s.created_at)} · ${s.correct}/${s.total} câu đúng · ${s.score.toLocaleString('vi-VN')} điểm</span></span>
              <span class="gt-stars">${'★'.repeat(roundStars(s.correct, s.total))}<i>${'★'.repeat(3 - roundStars(s.correct, s.total))}</i></span></li>`)}
          </ul>
        </div>`}

      ${pre && html`<${PreGame} game=${pre.game} pack=${pre.pack} best=${prog.best[pre.game.id] || 0} bestStars=${prog.bestStars[pre.game.id] || 0}
        onClose=${() => setPre(null)} onStart=${(diff) => { setPlaying({ game: pre.game, pack: pre.pack, diff, key: Date.now() }); setPre(null); }} />`}
    </div>`;
}

// ---------------------------------------------------------------------
//  Trang của người giao bài: cài đặt + em đã chơi gì
// ---------------------------------------------------------------------
export function TeacherGames({ profile }) {
  const [form, setForm] = useState(null);
  const [data, err, reload] = useLoad(async () => {
    const students = await q(sb.from('profiles').select('id, full_name').eq('teacher_id', profile.id).order('created_at'));
    const ids = students.map((s) => s.id);
    const [settings, sessions] = await Promise.all([
      q(sb.from('game_settings').select('*').eq('teacher_id', profile.id).maybeSingle()),
      ids.length ? q(sb.from('game_sessions').select('*').in('student_id', ids).order('created_at', { ascending: false }).limit(60)) : [],
    ]);
    setForm({ lock: settings ? settings.lock_until_done : false, cap: settings ? settings.daily_star_cap : 2 });
    return { students, sessions };
  });
  if (err) return html`<${ErrorBox} msg=${err} />`;
  if (!data || !form) return html`<${Loading} />`;
  const names = Object.fromEntries(data.students.map((s) => [s.id, s.full_name]));
  const today = data.sessions.filter((s) => new Date(s.created_at).toDateString() === new Date().toDateString());

  async function save() {
    try { await rpc('save_game_settings', { p_lock: form.lock, p_cap: Number(form.cap) }); toast('Đã lưu cài đặt trò chơi.'); reload(); }
    catch (e) { toast(e.message, 'error'); }
  }
  return html`
    <div class="page-head">
      <div>
        <h1>Góc trò chơi</h1>
        <p class="page-sub">Em vừa chơi vừa ôn: Toán 6, từ vựng Tiếng Anh, bài đã làm, hoặc câu hỏi AI soạn theo bài học.</p>
      </div>
      <button class="btn primary" onClick=${() => go('/tro-choi/choi-thu')}>🎮 Chơi thử</button>
    </div>
    <div class="two-col">
      <div class="card stack">
        <div class="card-title"><${Icon} name="shield" /> Cài đặt</div>
        <label class="check-row">
          <input type="checkbox" checked=${form.lock} onChange=${(e) => setForm({ ...form, lock: e.target.checked })} />
          <span><b>Làm xong bài mới được chơi</b><br /><span class="small muted">Khi em còn bài anh giao chưa nộp, Góc trò chơi bị khoá.</span></span>
        </label>
        <label>Số ⭐ tối đa mỗi ngày từ trò chơi
          <select value=${String(form.cap)} onChange=${(e) => setForm({ ...form, cap: e.target.value })}>
            ${[0, 1, 2, 3, 4, 5].map((n) => html`<option value=${String(n)}>${n === 0 ? 'Không thưởng sao' : n + ' ⭐'}</option>`)}
          </select>
          <span class="hint">Mỗi lượt chơi đúng từ 80% (ít nhất 8 câu) được +1 ⭐.</span>
        </label>
        <div class="row end"><button class="btn primary" onClick=${save}>Lưu cài đặt</button></div>
      </div>
      <div class="card">
        <div class="card-title">📊 Hôm nay</div>
        <div class="g-stats">
          <div><b>${today.length}</b><span>lượt chơi</span></div>
          <div><b>${today.reduce((t, s) => t + s.total, 0)}</b><span>câu đã trả lời</span></div>
          <div><b>${today.reduce((t, s) => t + s.total, 0) ? Math.round((today.reduce((t, s) => t + s.correct, 0) / today.reduce((t, s) => t + s.total, 0)) * 100) + '%' : '–'}</b><span>trả lời đúng</span></div>
        </div>
      </div>
    </div>
    <div class="card">
      <div class="card-title">🕹️ Các lượt chơi gần đây</div>
      ${data.sessions.length === 0 ? html`<p class="muted">Em chưa chơi trò nào.</p>` : html`
        <ul class="star-log">
          ${data.sessions.map((s) => html`<li>
            <span class="grow"><b>${s.game}</b> · ${s.pack}<br />
              <span class="small muted">${data.students.length > 1 ? names[s.student_id] + ' · ' : ''}${relTime(s.created_at)} · ${s.correct}/${s.total} câu đúng · ${s.score} điểm · ${Math.round(s.seconds / 60) || '<1'} phút</span></span>
            ${s.stars > 0 && html`<span class="star-amt plus">+${s.stars}</span>`}</li>`)}
        </ul>`}
    </div>`;
}
