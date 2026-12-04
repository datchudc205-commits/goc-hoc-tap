// BÁO CÁO HỌC TẬP – trình bày theo kỳ, có so sánh với kỳ trước, đánh giá theo thang Thông tư 22.
// Thứ tự đọc: 1 Tóm tắt → 2 Diễn biến điểm → 3 Theo môn → 4 Theo dạng câu hỏi → 5 Thói quen → 6 Cần ôn → Phụ lục.
import { html, useState, useMemo } from './lib.js';
import { sb, q } from './db.js';
import { useLoad, Loading, ErrorBox, Icon, go } from './ui.js';

// ---------------------------------------------------------------------
//  Quy ước & tiện ích
// ---------------------------------------------------------------------
const DAY = 24 * 3600 * 1000;
const f1 = (n) => (n == null || Number.isNaN(n) ? '–' : n.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const pct = (n) => (n == null ? '–' : Math.round(n * 100) + '%');
const dmy = (d) => new Date(d).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
const dm = (d) => new Date(d).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
const mean = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
const median = (arr) => { if (!arr.length) return null; const a = [...arr].sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const s10 = (s) => (s && s.score != null && Number(s.max_score) > 0 ? (Number(s.score) / Number(s.max_score)) * 10 : null);
const inRange = (t, r) => t && new Date(t) >= r.from && new Date(t) < r.to;

// Mức đánh giá theo Thông tư 22/2021/TT-BGDĐT (THCS)
export function band(v) {
  if (v == null) return { key: 'none', label: 'Chưa có', cls: 'b-none' };
  if (v >= 8) return { key: 'tot', label: 'Tốt', cls: 'b-tot' };
  if (v >= 6.5) return { key: 'kha', label: 'Khá', cls: 'b-kha' };
  if (v >= 5) return { key: 'dat', label: 'Đạt', cls: 'b-dat' };
  return { key: 'chua', label: 'Chưa đạt', cls: 'b-chua' };
}
const TYPE_NAME = { mcq: 'Trắc nghiệm', short: 'Điền đáp án', essay: 'Tự luận', photo: 'Nộp ảnh bài làm' };

// Kỳ báo cáo: 7 ngày, 30 ngày, học kỳ hiện tại, tất cả. Kỳ so sánh = khoảng liền trước, cùng độ dài.
function periodOf(key, now = new Date()) {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  let from;
  if (key === '7') from = new Date(end - 7 * DAY);
  else if (key === '30') from = new Date(end - 30 * DAY);
  else if (key === 'hk') {
    // Học kỳ I: 1/9 → 15/1; học kỳ II: 16/1 → 31/5 (hè tính vào học kỳ II). So sánh với học kỳ liền trước.
    const y = now.getFullYear(), m = now.getMonth() + 1, d = now.getDate();
    const hk1 = m >= 9 || (m === 1 && d <= 15);
    const sy = m >= 9 ? y : y - 1; // năm bắt đầu năm học
    if (hk1) {
      from = new Date(sy, 8, 1);
      return { key, from, to: end, prev: { from: new Date(sy, 0, 16), to: new Date(sy, 5, 1) },
        label: `Học kỳ I (${dmy(from)} – ${dmy(end - DAY)})`, prevLabel: 'học kỳ II năm học trước' };
    }
    from = new Date(sy + 1, 0, 16);
    return { key, from, to: end, prev: { from: new Date(sy, 8, 1), to: from },
      label: `Học kỳ II (${dmy(from)} – ${dmy(end - DAY)})`, prevLabel: 'học kỳ I' };
  } else return { key, from: new Date(2000, 0, 1), to: end, prev: null, label: 'Toàn bộ thời gian' };
  const len = end - from;
  return { key, from, to: end, prev: { from: new Date(from - len), to: from }, label: `${dmy(from)} – ${dmy(end - DAY)}` };
}
const PERIODS = [['7', '7 ngày'], ['30', '30 ngày'], ['hk', 'Học kỳ này'], ['all', 'Tất cả']];

async function all(build) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = await q(build().range(from, from + 999));
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

// ---------------------------------------------------------------------
//  Tính số liệu cho một kỳ
// ---------------------------------------------------------------------
function compute(d, r) {
  const subs = [];
  for (const a of d.assignments) for (const s of a.submissions || []) subs.push({ ...s, a });
  const graded = subs.filter((s) => s.status === 'returned' && inRange(s.returned_at, r) && s10(s) != null)
    .map((s) => ({ ...s, v: s10(s) })).sort((x, y) => new Date(x.returned_at) - new Date(y.returned_at));
  const submitted = subs.filter((s) => s.submitted_at && inRange(s.submitted_at, r));
  const withDue = submitted.filter((s) => s.a.due_at);
  const onTime = withDue.filter((s) => new Date(s.submitted_at) <= new Date(s.a.due_at));
  const now = new Date();
  const overdue = d.assignments.filter((a) => a.due_at && new Date(a.due_at) < now && inRange(a.due_at, r)
    && !(a.submissions || []).some((s) => s.submitted_at));
  const minutes = submitted.map((s) => (s.started_at ? Math.min(180, Math.max(1, (new Date(s.submitted_at) - new Date(s.started_at)) / 60000)) : null)).filter((x) => x != null);

  const answers = d.answers.filter((x) => x.submissions && inRange(x.submissions.returned_at, r) && x.questions);
  const auto = answers.filter((x) => (x.questions.type === 'mcq' || x.questions.type === 'short') && x.is_correct != null);
  const byType = {};
  for (const x of answers) {
    const t = x.questions.type, p = Number(x.questions.points) || 0;
    if (!p || x.points_awarded == null) continue;
    const o = (byType[t] = byType[t] || { n: 0, got: 0, max: 0 });
    o.n++; o.got += Number(x.points_awarded); o.max += p;
  }

  const cw = d.classwork.filter((c) => c.status === 'checked' && inRange(c.checked_at || c.created_at, r));
  const games = d.games.filter((g) => inRange(g.created_at, r));
  const stars = d.stars.filter((e) => inRange(e.created_at, r));
  const hints = d.hints.filter((h) => inRange(h.created_at, r));

  // theo môn
  const subj = {};
  const S = (name) => (subj[name] = subj[name] || { name, scores: [], auto: [0, 0], cw: [], wrongN: 0 });
  for (const g of graded) S(g.a.subject).scores.push(g.v);
  for (const x of auto) { const o = S(x.submissions.assignments.subject); o.auto[1]++; if (x.is_correct) o.auto[0]++; }
  for (const c of cw) if (c.score != null) S(c.subject).cw.push(Number(c.score));

  const gameQ = games.reduce((t, g) => t + g.total, 0);
  return {
    graded, submitted, onTime, withDue, overdue, minutes, auto, byType, cw, games, stars, hints, subj,
    avg: mean(graded.map((g) => g.v)),
    acc: auto.length ? auto.filter((x) => x.is_correct).length / auto.length : null,
    onTimeRate: withDue.length ? onTime.length / withDue.length : null,
    studyMin: minutes.reduce((a, b) => a + b, 0) + games.reduce((t, g) => t + g.seconds, 0) / 60,
    gameAcc: gameQ ? games.reduce((t, g) => t + g.correct, 0) / gameQ : null,
    wrong: answers.filter((x) => x.is_correct === false || (x.points_awarded != null && Number(x.points_awarded) < Number(x.questions.points) / 2)),
  };
}

// Nhận xét tự động – câu ngắn, dựa trên số liệu, không phỏng đoán
function findings(cur, prev, name) {
  const out = [];
  const b = band(cur.avg);
  if (cur.avg != null) out.push({ tone: b.key === 'tot' || b.key === 'kha' ? 'good' : b.key === 'dat' ? 'warn' : 'bad',
    text: html`Mức đánh giá chung: <b>${b.label}</b> (điểm trung bình ${f1(cur.avg)}/10 trên ${cur.graded.length} bài).` });
  else out.push({ tone: 'info', text: html`Trong kỳ này chưa có bài nào được chấm.` });
  if (prev && cur.avg != null && prev.avg != null) {
    const dlt = cur.avg - prev.avg;
    if (Math.abs(dlt) >= 0.3) out.push({ tone: dlt > 0 ? 'good' : 'bad', text: html`Điểm trung bình <b>${dlt > 0 ? 'tăng' : 'giảm'} ${f1(Math.abs(dlt))}</b> so với kỳ trước (${f1(prev.avg)}).` });
    else out.push({ tone: 'info', text: html`Điểm trung bình <b>ổn định</b> so với kỳ trước (${f1(prev.avg)}).` });
  }
  // chỉ so sánh môn có ít nhất 2 bài để kết luận không dựa trên một bài lẻ
  const subs = Object.values(cur.subj).filter((s) => s.scores.length >= 2).map((s) => ({ ...s, avg: mean(s.scores) }));
  if (subs.length >= 2) {
    subs.sort((x, y) => y.avg - x.avg);
    const best = subs[0], worst = subs[subs.length - 1];
    out.push({ tone: 'good', text: html`Môn mạnh nhất: <b>${best.name}</b> (${f1(best.avg)}).` });
    if (worst.avg < 6.5) out.push({ tone: 'bad', text: html`Môn cần ưu tiên ôn: <b>${worst.name}</b> (${f1(worst.avg)} – ${band(worst.avg).label}).` });
  }
  const types = Object.entries(cur.byType).filter(([, o]) => o.n >= 3).map(([t, o]) => ({ t, r: o.got / o.max }));
  if (types.length >= 2) {
    types.sort((x, y) => x.r - y.r);
    if (types[0].r < 0.7) out.push({ tone: 'warn', text: html`Dạng câu yếu nhất: <b>${TYPE_NAME[types[0].t]}</b> (đạt ${pct(types[0].r)} số điểm).` });
  }
  if (cur.overdue.length) out.push({ tone: 'bad', text: html`Còn <b>${cur.overdue.length} bài quá hạn</b> chưa nộp.` });
  else if (cur.withDue.length && cur.onTimeRate < 0.8) out.push({ tone: 'warn', text: html`Chỉ <b>${pct(cur.onTimeRate)}</b> bài nộp đúng hạn.` });
  if (cur.graded.length > 0 && cur.graded.length < 5) out.push({ tone: 'info', text: html`Kỳ này mới có <b>${cur.graded.length} bài</b> đã chấm – số liệu còn ít, nên xem thêm kỳ dài hơn trước khi kết luận.` });
  if (cur.hints.length && cur.graded.length) out.push({ tone: 'info', text: html`${name} đã xin <b>${cur.hints.length} gợi ý</b> AI (trung bình ${f1(cur.hints.length / Math.max(1, cur.submitted.length))} gợi ý/bài).` });
  return out;
}

// ---------------------------------------------------------------------
//  Thành phần hiển thị
// ---------------------------------------------------------------------
function Delta({ cur, prev, unit = '', digits = 1, invert = false, fmt }) {
  if (cur == null || prev == null) return html`<span class="kpi-delta none">không có kỳ trước để so</span>`;
  const d = cur - prev;
  if (Math.abs(d) < (digits ? 0.05 : 0.5)) return html`<span class="kpi-delta flat">= như kỳ trước</span>`;
  const up = d > 0, good = invert ? !up : up;
  const v = fmt ? fmt(Math.abs(d)) : (digits ? f1(Math.abs(d)) : Math.round(Math.abs(d)));
  return html`<span class=${'kpi-delta ' + (good ? 'up' : 'down')}>${up ? '▲' : '▼'} ${v}${unit} so với kỳ trước</span>`;
}

function Kpi({ label, value, sub, children }) {
  return html`<div class="kpi"><span class="kpi-label">${label}</span><b class="kpi-val">${value}</b>${sub && html`<span class="kpi-sub">${sub}</span>`}${children}</div>`;
}

// Biểu đồ đường: điểm từng bài theo thời gian, trục 0–10, vạch tham chiếu ở các ngưỡng đánh giá
function TrendChart({ points, avg }) {
  const [tip, setTip] = useState(null);
  if (points.length < 2) return html`<p class="muted small">Cần ít nhất 2 bài đã chấm để vẽ diễn biến.</p>`;
  const narrow = typeof innerWidth === 'number' && innerWidth < 600; // điện thoại: khung hẹp hơn để chữ trên trục không bị quá nhỏ
  const W = narrow ? 340 : 640, H = narrow ? 210 : 230, L = 30, R = 10, T = 12, B = 26;
  const t0 = new Date(points[0].returned_at).getTime(), t1 = new Date(points[points.length - 1].returned_at).getTime();
  const span = Math.max(t1 - t0, DAY);
  const x = (p, i) => (t1 === t0 ? L + (i / (points.length - 1)) * (W - L - R) : L + ((new Date(p.returned_at).getTime() - t0) / span) * (W - L - R));
  const y = (v) => T + (1 - v / 10) * (H - T - B);
  const pts = points.map((p, i) => [x(p, i), y(p.v), p]);
  const ticks = [0, 5, 6.5, 8, 10];
  const xt = [points[0], points[Math.floor(points.length / 2)], points[points.length - 1]];
  return html`
    <div class="chart-wrap" onMouseLeave=${() => setTip(null)}>
      <svg viewBox=${`0 0 ${W} ${H}`} class="trend" role="img" aria-label=${`Diễn biến điểm ${points.length} bài, trung bình ${f1(avg)}`}>
        ${ticks.map((v) => html`<g>
          <line x1=${L} x2=${W - R} y1=${y(v)} y2=${y(v)} class=${'grid' + (v === 5 || v === 6.5 || v === 8 ? ' ref' : '')} />
          <text x=${L - 6} y=${y(v) + 4} class="axis" text-anchor="end">${String(v).replace('.', ',')}</text></g>`)}
        ${avg != null && html`<line x1=${L} x2=${W - R} y1=${y(avg)} y2=${y(avg)} class="avg-line" />
          <text x=${L + 6} y=${y(avg) - 5} class="axis avg-label" text-anchor="start">TB ${f1(avg)}</text>`}
        <polyline points=${pts.map(([a, b]) => `${a},${b}`).join(' ')} class="trend-line" />
        ${pts.map(([a, b, p]) => html`<g>
          <circle cx=${a} cy=${b} r="4.5" class=${'dot ' + band(p.v).cls} />
          <circle cx=${a} cy=${b} r="14" class="hit" onMouseEnter=${() => setTip({ a, b, p })} onClick=${() => setTip({ a, b, p })} /></g>`)}
        ${xt.map((p, i) => html`<text x=${x(p, points.indexOf(p))} y=${H - 8} class="axis" text-anchor=${i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}>${dm(p.returned_at)}</text>`)}
      </svg>
      ${tip && html`<div class="chart-tip" style=${`left:${(tip.a / W) * 100}%;top:${(tip.b / H) * 100}%`}>
        <b>${f1(tip.p.v)}/10</b> · ${band(tip.p.v).label}<br />${tip.p.a.subject} · ${tip.p.a.title}<br /><span class="muted">${dmy(tip.p.returned_at)}</span></div>`}
    </div>`;
}

function Bar({ v, max = 1, cls = '' }) {
  return html`<div class="hbar"><i class=${cls} style=${`width:${v == null ? 0 : Math.max(2, (v / max) * 100)}%`}></i></div>`;
}

// ---------------------------------------------------------------------
//  Trang báo cáo
// ---------------------------------------------------------------------
export function ReportPage({ profile, practiceFromWrong }) {
  const [studentId, setStudentId] = useState('');
  const [periodKey, setPeriodKey] = useState('30');
  const [students, sErr] = useLoad(() => q(sb.from('profiles').select('id, full_name, grade').eq('teacher_id', profile.id).order('created_at')));
  const sid = studentId || (students && students[0] && students[0].id) || '';

  const [data, err] = useLoad(async () => {
    if (!sid) return null;
    const [assignments, answers, classwork, games, stars, hints] = await Promise.all([
      all(() => sb.from('assignments').select('id, title, subject, due_at, created_at, submissions(id, status, score, max_score, started_at, submitted_at, returned_at)')
        .eq('student_id', sid).eq('published', true)),
      all(() => sb.from('answers').select('is_correct, points_awarded, answer_text, submission_id, questions(prompt, type, options, points), submissions!inner(student_id, status, returned_at, assignments(title, subject))')
        .eq('submissions.student_id', sid).eq('submissions.status', 'returned')),
      all(() => sb.from('classwork').select('id, subject, lesson, score, status, created_at, checked_at').eq('student_id', sid)),
      all(() => sb.from('game_sessions').select('game, correct, total, seconds, stars, created_at').eq('student_id', sid)),
      all(() => sb.from('star_events').select('amount, kind, code, created_at').eq('student_id', sid)),
      all(() => sb.from('hint_log').select('level, created_at, submissions!inner(student_id)').eq('submissions.student_id', sid)),
    ]);
    return { assignments, answers, classwork, games, stars, hints };
  }, [sid]);

  const period = useMemo(() => periodOf(periodKey), [periodKey]);
  const rep = useMemo(() => {
    if (!data) return null;
    const cur = compute(data, period);
    const prev = period.prev ? compute(data, period.prev) : null;
    return { cur, prev };
  }, [data, period]);

  if (sErr) return html`<${ErrorBox} msg=${sErr} />`;
  if (!students) return html`<${Loading} />`;
  if (!students.length) return html`<div class="card center muted">Chưa có học sinh. Hãy gửi mã mời ở trang Học sinh.</div>`;
  const st = students.find((s) => s.id === sid) || students[0];

  return html`
    <div class="report">
      <div class="page-head report-head">
        <div>
          <h1>Báo cáo học tập</h1>
          <p class="page-sub">${st.full_name}${st.grade ? ` · Lớp ${st.grade}` : ''} · Kỳ báo cáo: <b>${period.label}</b>${period.prev ? html` · so sánh với ${period.prevLabel || `${dmy(period.prev.from)} – ${dmy(period.prev.to - DAY)}`}` : ''}</p>
        </div>
        <div class="row no-print">
          ${students.length > 1 && html`<select value=${sid} onChange=${(e) => setStudentId(e.target.value)}>
            ${students.map((s) => html`<option value=${s.id}>${s.full_name}</option>`)}</select>`}
          <button class="btn" onClick=${() => window.print()}><${Icon} name="file" /> In / Lưu PDF</button>
        </div>
      </div>
      <div class="seg no-print" role="tablist" aria-label="Kỳ báo cáo">
        ${PERIODS.map(([k, l]) => html`<button role="tab" aria-selected=${periodKey === k} class=${periodKey === k ? 'on' : ''} onClick=${() => setPeriodKey(k)}>${l}</button>`)}
      </div>
      ${err && html`<${ErrorBox} msg=${err} />`}
      ${!rep ? html`<${Loading} />` : html`<${ReportBody} rep=${rep} name=${st.full_name} practiceFromWrong=${practiceFromWrong} />`}
    </div>`;
}

function Section({ n, title, desc, children }) {
  return html`<section class="card rsec">
    <div class="rsec-head"><span class="rsec-n">${n}</span><div><h2>${title}</h2>${desc && html`<p class="small muted">${desc}</p>`}</div></div>
    ${children}
  </section>`;
}

function ReportBody({ rep, name, practiceFromWrong }) {
  const { cur, prev } = rep;
  const subjects = Object.values(cur.subj).map((s) => {
    const p = prev && prev.subj[s.name];
    return { ...s, avg: mean(s.scores), prevAvg: p ? mean(p.scores) : null, acc: s.auto[1] ? s.auto[0] / s.auto[1] : null, cwAvg: mean(s.cw) };
  }).sort((a, b) => (a.avg ?? 99) - (b.avg ?? 99));
  const late = cur.withDue.length - cur.onTime.length, noDue = cur.submitted.length - cur.withDue.length;
  const subTotal = cur.onTime.length + late + cur.overdue.length + noDue;
  const starsUp = cur.stars.filter((e) => e.amount > 0).reduce((t, e) => t + e.amount, 0);
  const starsDown = -cur.stars.filter((e) => e.amount < 0 && e.kind !== 'redeem').reduce((t, e) => t + e.amount, 0);
  const wrongBySubj = {};
  for (const w of cur.wrong) (wrongBySubj[w.submissions.assignments.subject] = wrongBySubj[w.submissions.assignments.subject] || []).push(w);
  const levels = { tot: 0, kha: 0, dat: 0, chua: 0 };
  for (const g of cur.graded) levels[band(g.v).key]++;

  return html`
    <${Section} n="1" title="Tóm tắt" desc="Các chỉ số chính của kỳ báo cáo.">
      <div class="kpis">
        <${Kpi} label="Điểm trung bình" value=${html`${f1(cur.avg)}<small>/10</small>`} sub=${html`<span class=${'band ' + band(cur.avg).cls}>${band(cur.avg).label}</span> · ${cur.graded.length} bài đã chấm`}>
          <${Delta} cur=${cur.avg} prev=${prev && prev.avg} /></${Kpi}>
        <${Kpi} label="Tỉ lệ câu đúng" value=${pct(cur.acc)} sub=${`${cur.auto.length} câu trắc nghiệm / điền đáp án`}>
          <${Delta} cur=${cur.acc == null ? null : cur.acc * 100} prev=${prev && prev.acc != null ? prev.acc * 100 : null} unit=" điểm %" digits=${0} /></${Kpi}>
        <${Kpi} label="Nộp đúng hạn" value=${pct(cur.onTimeRate)} sub=${`${cur.onTime.length}/${cur.withDue.length} bài có hạn nộp`}>
          <${Delta} cur=${cur.onTimeRate == null ? null : cur.onTimeRate * 100} prev=${prev && prev.onTimeRate != null ? prev.onTimeRate * 100 : null} unit=" điểm %" digits=${0} /></${Kpi}>
        <${Kpi} label="Thời gian học" value=${html`${Math.round(cur.studyMin)}<small> phút</small>`} sub=${`${cur.submitted.length} bài + ${cur.games.length} lượt trò chơi`}>
          <${Delta} cur=${cur.studyMin} prev=${prev && prev.studyMin} unit=" phút" digits=${0} /></${Kpi}>
      </div>
      <ul class="findings">
        ${findings(cur, prev, name).map((f) => html`<li class=${f.tone}><span class="f-ico" aria-hidden="true">${f.tone === 'good' ? '✔' : f.tone === 'bad' ? '!' : f.tone === 'warn' ? '△' : 'i'}</span><span>${f.text}</span></li>`)}
      </ul>
    <//>

    <${Section} n="2" title="Diễn biến điểm" desc="Mỗi chấm là một bài đã chấm (thang 10), theo ngày trả bài. Vạch mờ ở 5 – 6,5 – 8 là ngưỡng Đạt – Khá – Tốt.">
      <${TrendChart} points=${cur.graded} avg=${cur.avg} />
      ${cur.graded.length > 0 && html`
        <div class="dist">
          <span class="small muted">Phân bố mức điểm:</span>
          ${[['tot', 'Tốt (≥ 8)'], ['kha', 'Khá (6,5–8)'], ['dat', 'Đạt (5–6,5)'], ['chua', 'Chưa đạt (dưới 5)']].map(([k, l]) => html`
            <span class=${'band b-' + k}>${l}: <b>${levels[k]}</b></span>`)}
        </div>`}
    <//>

    <${Section} n="3" title="Kết quả theo môn" desc="Xếp từ môn cần chú ý nhất. “Thay đổi” so với kỳ trước; “Câu đúng” tính trên trắc nghiệm và điền đáp án; “Trên lớp” là điểm AI ước lượng từ ảnh vở.">
      ${subjects.length === 0 ? html`<p class="muted">Chưa có dữ liệu trong kỳ này.</p>` : html`
        <div class="table-wrap"><table class="rtable">
          <thead><tr><th>Môn</th><th class="num">Bài</th><th>Điểm TB</th><th class="num">Thay đổi</th><th class="num">Câu đúng</th><th class="num">Trên lớp</th><th>Đánh giá</th></tr></thead>
          <tbody>${subjects.map((s) => html`<tr>
            <td><b>${s.name}</b></td>
            <td class="num">${s.scores.length}</td>
            <td><div class="cell-bar"><${Bar} v=${s.avg} max=${10} /><span class="num">${f1(s.avg)}</span></div></td>
            <td class="num">${s.avg != null && s.prevAvg != null ? html`<span class=${s.avg - s.prevAvg >= 0.05 ? 'up' : s.avg - s.prevAvg <= -0.05 ? 'down' : ''}>${s.avg - s.prevAvg > 0 ? '+' : ''}${f1(s.avg - s.prevAvg)}</span>` : '–'}</td>
            <td class="num">${s.acc == null ? '–' : pct(s.acc)} <span class="muted small">${s.auto[1] ? `(${s.auto[1]})` : ''}</span></td>
            <td class="num">${s.cwAvg == null ? '–' : f1(s.cwAvg)}</td>
            <td><span class=${'band ' + band(s.avg ?? s.cwAvg).cls}>${band(s.avg ?? s.cwAvg).label}</span></td>
          </tr>`)}</tbody>
        </table></div>`}
    <//>

    <${Section} n="4" title="Theo dạng câu hỏi" desc="Tỉ lệ điểm đạt được trên tổng điểm tối đa của từng dạng câu – cho biết em yếu ở kiểu bài nào.">
      ${Object.keys(cur.byType).length === 0 ? html`<p class="muted">Chưa có dữ liệu.</p>` : html`
        <div class="table-wrap"><table class="rtable narrow">
          <thead><tr><th>Dạng câu</th><th class="num">Số câu</th><th>Tỉ lệ điểm đạt</th></tr></thead>
          <tbody>${Object.entries(cur.byType).sort((a, b) => a[1].got / a[1].max - b[1].got / b[1].max).map(([t, o]) => html`<tr>
            <td>${TYPE_NAME[t] || t}</td><td class="num">${o.n}</td>
            <td><div class="cell-bar"><${Bar} v=${o.got / o.max} /><span class="num">${pct(o.got / o.max)}</span></div></td></tr>`)}</tbody>
        </table></div>`}
    <//>

    <${Section} n="5" title="Thói quen học tập" desc="Tính tự giác: nộp bài, thời gian làm, mức dùng gợi ý, luyện tập thêm.">
      ${subTotal > 0 && html`
        <div class="stack-bar" role="img" aria-label="Tình trạng nộp bài">
          ${[['ontime', cur.onTime.length], ['late', late], ['over', cur.overdue.length], ['nodue', noDue]].filter(([, v]) => v > 0)
            .map(([k, v]) => html`<i class=${'sb-' + k} style=${`flex:${v}`} title=${v}></i>`)}
        </div>
        <div class="legend">
          <span><i class="sb-ontime"></i>Đúng hạn: <b>${cur.onTime.length}</b></span>
          <span><i class="sb-late"></i>Nộp muộn: <b>${late}</b></span>
          <span><i class="sb-over"></i>Quá hạn chưa nộp: <b>${cur.overdue.length}</b></span>
          <span><i class="sb-nodue"></i>Không đặt hạn: <b>${noDue}</b></span>
        </div>`}
      <dl class="facts">
        <div><dt>Thời gian làm mỗi bài (trung vị)</dt><dd>${cur.minutes.length ? Math.round(median(cur.minutes)) + ' phút' : '–'}</dd></div>
        <div><dt>Gợi ý AI đã dùng</dt><dd>${cur.hints.length} <span class="muted small">(mức 3: ${cur.hints.filter((h) => h.level === 3).length})</span></dd></div>
        <div><dt>Bài trên lớp được kiểm tra</dt><dd>${cur.cw.length}${cur.cw.length ? html` <span class="muted small">· TB ${f1(mean(cur.cw.filter((c) => c.score != null).map((c) => Number(c.score))))}</span>` : ''}</dd></div>
        <div><dt>Luyện tập bằng trò chơi</dt><dd>${cur.games.length} lượt${cur.gameAcc != null ? html` <span class="muted small">· đúng ${pct(cur.gameAcc)}</span>` : ''}</dd></div>
        <div><dt>Sao</dt><dd>+${starsUp}${starsDown ? html` <span class="muted small">/ −${starsDown}</span>` : ''}</dd></div>
      </dl>
    <//>

    <${Section} n="6" title="Cần ôn tập" desc="Các câu em làm sai (hoặc đạt dưới một nửa số điểm) trong kỳ, nhóm theo môn.">
      ${cur.wrong.length === 0 ? html`<p class="muted">Không có câu sai trong kỳ này. 🎉</p>` : html`
        <div class="no-print"><button class="btn primary" onClick=${() => practiceFromWrong(cur.wrong.slice().reverse())}>
          <${Icon} name="sparkles" /> AI soạn bài luyện từ ${Math.min(12, cur.wrong.length)} câu sai</button></div>
        ${Object.entries(wrongBySubj).sort((a, b) => b[1].length - a[1].length).map(([s, list]) => html`
          <div class="wrong-group">
            <h3>${s} <span class="muted small">· ${list.length} câu</span></h3>
            <ol class="wrong-list">${list.slice(0, 6).map((w) => html`<li>
              <a href=${'#/cham/' + w.submission_id}>${w.questions.prompt}</a>
              <div class="small muted">${w.submissions.assignments.title}${w.questions.type !== 'photo' && w.answer_text ? html` · em trả lời: <b>${w.questions.type === 'mcq' ? (w.questions.options[Number(w.answer_text)] ?? w.answer_text) : w.answer_text}</b>` : ''}</div>
            </li>`)}</ol>
            ${list.length > 6 && html`<p class="small muted">… và ${list.length - 6} câu khác.</p>`}
          </div>`)}`}
    <//>

    <${Section} n="PL" title="Phụ lục: danh sách bài đã chấm" desc="Bấm vào một bài để xem chi tiết.">
      ${cur.graded.length === 0 ? html`<p class="muted">Không có.</p>` : html`
        <div class="table-wrap"><table class="rtable">
          <thead><tr><th>Ngày trả</th><th>Môn</th><th>Bài</th><th class="num">Điểm</th><th>Nộp</th><th class="num">Thời gian</th></tr></thead>
          <tbody>${cur.graded.slice().reverse().map((g) => html`<tr class="link-row" onClick=${() => go('/cham/' + g.id)}>
            <td>${dmy(g.returned_at)}</td><td>${g.a.subject}</td><td>${g.a.title}</td>
            <td class="num"><b>${f1(g.v)}</b></td>
            <td>${!g.a.due_at ? html`<span class="muted">–</span>` : new Date(g.submitted_at) <= new Date(g.a.due_at) ? 'Đúng hạn' : html`<span class="down">Muộn</span>`}</td>
            <td class="num">${g.started_at && g.submitted_at ? Math.round(Math.min(180, (new Date(g.submitted_at) - new Date(g.started_at)) / 60000)) + ' ph' : '–'}</td>
          </tr>`)}</tbody>
        </table></div>`}
    <//>

    <details class="card method">
      <summary>Cách tính các chỉ số</summary>
      <ul class="small">
        <li><b>Điểm</b> quy về thang 10 (điểm đạt / điểm tối đa × 10), tính theo ngày trả bài.</li>
        <li><b>Mức đánh giá</b> theo Thông tư 22/2021/TT-BGDĐT: Tốt từ 8 trở lên; Khá từ 6,5 đến dưới 8; Đạt từ 5 đến dưới 6,5; Chưa đạt dưới 5.</li>
        <li><b>Tỉ lệ câu đúng</b> chỉ tính câu trắc nghiệm và điền đáp án (máy chấm chính xác). Câu tự luận/ảnh tính ở mục 4 theo điểm.</li>
        <li><b>Thời gian học</b> = thời gian từ lúc mở bài đến lúc nộp (tối đa 3 giờ mỗi bài) + thời gian chơi trò chơi ôn tập.</li>
        <li><b>Thời gian làm mỗi bài</b> dùng trung vị (giá trị giữa) để không bị lệch khi em mở bài rồi để đó lâu mới nộp.</li>
        <li><b>So sánh</b>: “7 ngày”, “30 ngày” so với khoảng liền trước cùng độ dài; “Học kỳ này” so với học kỳ liền trước (học kỳ I: 1/9 – 15/1; học kỳ II: 16/1 – 31/5).</li>
        <li><b>Điểm “Trên lớp”</b> do AI ước lượng từ ảnh vở – chỉ để tham khảo.</li>
      </ul>
    </details>`;
}
