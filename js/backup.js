// SAO LƯU & DỮ LIỆU: tải toàn bộ dữ liệu về máy (JSON), dọn ảnh không còn dùng, xem dung lượng.
import { html, useState } from './lib.js';
import { sb, q, rpc, BUCKET } from './db.js';
import { useLoad, Loading, ErrorBox, Icon, toast, confirmDialog, relTime, fmtDate } from './ui.js';

const FREE_STORAGE = 1024 ** 3; // gói miễn phí: 1 GB
const LAST_KEY = 'last-backup-at';
const fmtSize = (b) => (b >= 1024 ** 3 ? (b / 1024 ** 3).toFixed(2) + ' GB' : b >= 1024 ** 2 ? (b / 1024 ** 2).toFixed(1) + ' MB' : Math.round(b / 1024) + ' KB');

// Lấy hết các dòng (PostgREST trả tối đa 1000 dòng mỗi lần)
async function all(build) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = await q(build().range(from, from + 999));
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}
const chunks = (arr, n = 200) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
async function allIn(table, col, ids, select = '*') {
  const out = [];
  for (const part of chunks(ids)) out.push(...await all(() => sb.from(table).select(select).in(col, part)));
  return out;
}

export async function collectBackup(profile) {
  const students = await rpc('my_students');
  const sids = students.map((s) => s.id);
  const assignments = await all(() => sb.from('assignments').select('*').eq('teacher_id', profile.id));
  const aids = assignments.map((a) => a.id);
  const [questions, submissions, classwork, stars, rewards, requests, tasks, games, settings] = await Promise.all([
    allIn('questions', 'assignment_id', aids, '*, question_keys(*)'),
    allIn('submissions', 'student_id', sids),
    allIn('classwork', 'student_id', sids),
    allIn('star_events', 'student_id', sids),
    all(() => sb.from('rewards').select('*').eq('teacher_id', profile.id)),
    allIn('reward_requests', 'student_id', sids),
    allIn('tasks', 'student_id', sids),
    allIn('game_sessions', 'student_id', sids),
    q(sb.from('game_settings').select('*').eq('teacher_id', profile.id)),
  ]);
  const subIds = submissions.map((s) => s.id);
  const [answers, hints] = await Promise.all([allIn('answers', 'submission_id', subIds), allIn('hint_log', 'submission_id', subIds)]);
  return {
    app: 'Góc Học Tập', format: 1, exported_at: new Date().toISOString(),
    teacher: { id: profile.id, full_name: profile.full_name },
    students, assignments, questions, submissions, answers, hint_log: hints, classwork,
    star_events: stars, rewards, reward_requests: requests, tasks, game_sessions: games, game_settings: settings,
  };
}

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Liệt kê mọi file ảnh trong thư mục của từng em (thư mục 2 tầng: <em>/<bài>/<ảnh>)
export async function listPhotos(sids) {
  const files = [];
  const listAll = async (prefix) => {
    const out = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await sb.storage.from(BUCKET).list(prefix, { limit: 1000, offset });
      if (error) throw error;
      out.push(...data);
      if (data.length < 1000) return out;
    }
  };
  for (const sid of sids) {
    for (const entry of await listAll(sid)) {
      if (entry.id) { files.push({ path: `${sid}/${entry.name}`, size: entry.metadata?.size || 0, created: entry.created_at }); continue; }
      for (const f of await listAll(`${sid}/${entry.name}`)) {
        if (f.id) files.push({ path: `${sid}/${entry.name}/${f.name}`, size: f.metadata?.size || 0, created: f.created_at });
      }
    }
  }
  return files;
}

async function usedPaths(sids) {
  const subs = await allIn('submissions', 'student_id', sids, 'id');
  const [answers, classwork] = await Promise.all([
    allIn('answers', 'submission_id', subs.map((s) => s.id), 'image_paths'),
    allIn('classwork', 'student_id', sids, 'image_paths, problem_paths'),
  ]);
  return new Set([...answers.flatMap((a) => a.image_paths || []), ...classwork.flatMap((c) => [...(c.image_paths || []), ...(c.problem_paths || [])])]);
}

// Xoá ảnh theo danh sách (dùng chung khi xoá bài)
export async function removePhotos(paths) {
  for (const part of chunks(paths.filter(Boolean), 100)) {
    const { error } = await sb.storage.from(BUCKET).remove(part);
    if (error) throw error;
  }
}

export function BackupPage({ profile }) {
  const [busy, setBusy] = useState('');
  const [scan, setScan] = useState(null); // { files, orphans }
  const [last, setLast] = useState(localStorage.getItem(LAST_KEY));
  const [students, err] = useLoad(() => rpc('my_students'));

  async function doBackup() {
    setBusy('backup');
    try {
      const data = await collectBackup(profile);
      const d = new Date();
      const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      download(`goc-hoc-tap-sao-luu-${stamp}.json`, JSON.stringify(data, null, 1));
      const now = d.toISOString(); localStorage.setItem(LAST_KEY, now); setLast(now);
      toast(`Đã tải bản sao lưu: ${data.assignments.length} bài giao, ${data.submissions.length} bài làm, ${data.classwork.length} bài trên lớp.`);
    } catch (e) { toast(e.message, 'error'); }
    setBusy('');
  }
  async function doScan() {
    setBusy('scan');
    try {
      const sids = students.map((s) => s.id);
      const [files, used] = await Promise.all([listPhotos(sids), usedPaths(sids)]);
      const dayAgo = Date.now() - 24 * 3600 * 1000; // ảnh mới tải trong 24 giờ có thể đang dùng dở → không xoá
      const orphans = files.filter((f) => !used.has(f.path) && new Date(f.created).getTime() < dayAgo);
      setScan({ files, orphans });
    } catch (e) { toast(e.message, 'error'); }
    setBusy('');
  }
  async function doClean() {
    const size = scan.orphans.reduce((t, f) => t + f.size, 0);
    if (!(await confirmDialog({ title: 'Xoá ảnh thừa?', danger: true, confirmText: `Xoá ${scan.orphans.length} ảnh`,
      message: `${scan.orphans.length} ảnh (${fmtSize(size)}) không còn thuộc bài nào – thường là ảnh của bài đã xoá. Xoá rồi không khôi phục được.` }))) return;
    setBusy('clean');
    try { await removePhotos(scan.orphans.map((f) => f.path)); toast(`Đã xoá ${scan.orphans.length} ảnh thừa.`); setScan(null); }
    catch (e) { toast('Chưa xoá được: ' + e.message, 'error'); }
    setBusy('');
  }

  if (err) return html`<${ErrorBox} msg=${err} />`;
  if (!students) return html`<${Loading} />`;
  const old = !last || Date.now() - new Date(last).getTime() > 30 * 24 * 3600 * 1000;
  const used = scan ? scan.files.reduce((t, f) => t + f.size, 0) : null;

  return html`
    <div class="page-head">
      <div>
        <h1>Sao lưu & dữ liệu</h1>
        <p class="page-sub">Giữ an toàn bài làm, điểm và ảnh của các em.</p>
      </div>
    </div>
    <div class="two-col">
      <div class="card stack">
        <div class="card-title"><${Icon} name="file" /> Tải bản sao lưu</div>
        <p class="small muted" style="margin:0">Gói Supabase miễn phí không tự lưu bản sao để tải về. Nên tải bản sao lưu <b>mỗi tháng</b> và cất vào Google Drive hoặc máy tính.</p>
        <p class="small" style="margin:0">Gồm: ${students.length} học sinh, tất cả bài giao và đáp án, bài làm, điểm, nhận xét, bài trên lớp (kết quả AI), sao, phần thưởng, thử thách, lượt chơi. <span class="muted">Ảnh không nằm trong file – ảnh vẫn ở Supabase.</span></p>
        <div class=${'alert ' + (old ? 'warn' : 'ok')}>${last ? `Lần tải gần nhất trên máy này: ${fmtDate(last)} (${relTime(last)}).` : 'Chưa tải bản sao lưu nào trên máy này.'}</div>
        <button class="btn primary" disabled=${!!busy} onClick=${doBackup}><${Icon} name="file" /> ${busy === 'backup' ? 'Đang gom dữ liệu…' : 'Tải bản sao lưu (.json)'}</button>
      </div>
      <div class="card stack">
        <div class="card-title"><${Icon} name="camera" /> Ảnh trong kho</div>
        <p class="small muted" style="margin:0">Kho ảnh miễn phí có <b>1 GB</b>. Ảnh của bài đã xoá có thể còn sót lại – kiểm tra để dọn.</p>
        ${scan && html`
          <div class="usage"><div class="usage-bar"><i style=${`width:${Math.min(100, (used / FREE_STORAGE) * 100).toFixed(1)}%`}></i></div>
            <span class="small">${scan.files.length} ảnh · ${fmtSize(used)} / 1 GB</span></div>
          ${scan.orphans.length ? html`
            <div class="alert warn">${scan.orphans.length} ảnh thừa (${fmtSize(scan.orphans.reduce((t, f) => t + f.size, 0))}) không còn thuộc bài nào.</div>
            <button class="btn danger-outline" disabled=${!!busy} onClick=${doClean}><${Icon} name="trash" /> ${busy === 'clean' ? 'Đang xoá…' : 'Xoá ảnh thừa'}</button>`
          : html`<div class="alert ok">Không có ảnh thừa. 👍</div>`}`}
        <button class="btn" disabled=${!!busy || !students.length} onClick=${doScan}><${Icon} name="search" /> ${busy === 'scan' ? 'Đang kiểm tra…' : 'Kiểm tra kho ảnh'}</button>
      </div>
    </div>
    <div class="card">
      <div class="card-title"><${Icon} name="shield" /> Máy chủ miễn phí – điều cần biết</div>
      <ul class="tips">
        <li><b>Tự tạm dừng:</b> Supabase miễn phí tạm dừng project nếu khoảng 1 tuần không ai dùng. App đã có lịch tự "gõ cửa" máy chủ 2 ngày một lần (GitHub Actions) để tránh việc này.</li>
        <li>Nếu mở app thấy báo lỗi kết nối: vào <a href="https://supabase.com/dashboard" target="_blank" rel="noopener">supabase.com/dashboard</a> → chọn project <b>goc-hoc-tap</b> → bấm <b>Restore project</b>, đợi vài phút. Dữ liệu vẫn còn nguyên.</li>
        <li><b>Ảnh và bài của em</b> gửi tới AI Gemini để chấm. Xem mục "Quyền riêng tư khi dùng AI" trong HUONG-DAN.md.</li>
      </ul>
    </div>`;
}

export function backupIsOld() {
  const last = localStorage.getItem(LAST_KEY);
  return !last || Date.now() - new Date(last).getTime() > 30 * 24 * 3600 * 1000;
}
