/* ============================================================
   LazyFit — 应用逻辑
   数据持久化 · 每日任务生成 · 卡路里估算 · 语音打卡 · 周报统计
   ============================================================ */

'use strict';

// ---------- 动作库（MET 用于卡路里估算：kcal = MET × 体重kg × 时长h）----------
const EXERCISES = {
  '深蹲':     { emoji: '🏋️', reps: '15次 × 3组', met: 5.5, min: 6, knee: true },
  '俯卧撑':   { emoji: '💪', reps: '12次 × 3组', met: 8.0, min: 5, wrist: true },
  '卷腹':     { emoji: '🔥', reps: '20次 × 3组', met: 4.5, min: 5, back: true },
  '平板支撑': { emoji: '🧱', reps: '45秒 × 3组', met: 4.0, min: 4 },
  '瑜伽':     { emoji: '🧘', reps: '跟练 10 分钟', met: 3.0, min: 10 },
  '高抬腿':   { emoji: '🦵', reps: '30秒 × 4组', met: 8.0, min: 4, knee: true, jump: true },
  '开合跳':   { emoji: '⚡', reps: '30次 × 3组', met: 8.5, min: 5, knee: true, jump: true },
  '臀桥':     { emoji: '🌉', reps: '15次 × 3组', met: 4.0, min: 5 },
  '踩单车':   { emoji: '🚴', reps: '骑行 20 分钟', met: 6.8, min: 20, alias: ['骑单车', '骑车', '单车'] },
  '跑步':     { emoji: '🏃', reps: '慢跑 15 分钟', met: 8.3, min: 15, knee: true, jump: true, alias: ['慢跑', '晨跑', '夜跑'] },
};
const DEFAULT_WEIGHT = 60;
const DAILY_TASK_COUNT = 3;

const INJURY_RULES = [
  { keywords: ['膝', '腿', '脚', '踝'], flag: 'knee', label: '下肢' },
  { keywords: ['腰', '背', '椎'],       flag: 'back', label: '腰背' },
  { keywords: ['手腕', '腕', '肩', '手肘', '肘'], flag: 'wrist', label: '上肢' },
];

const STORE_KEYS = { user: 'lazyfit_user', day: 'lazyfit_day', history: 'lazyfit_history' };

// ---------- 状态 ----------
let user = null;
let dayData = null;   // { date, tasks: [{name, done}] }
let history = {};     // { 'YYYY-MM-DD': { done, total, kcal } }
let draft = { gender: '男', preferences: [], lifestyle: '朝九晚五' };

// ---------- 工具 ----------
const $ = id => document.getElementById(id);
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dayOfYear = () => Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0)) / 864e5);

function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function save(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); }
  catch { /* 隐私模式下静默降级为内存态 */ }
}

let toastTimer = null;
function toast(msg, volt = false) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.toggle('volt', volt);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

// ---------- 伤病过滤 ----------
function bannedFlags() {
  if (!user || !user.injuries) return [];
  return INJURY_RULES.filter(r => r.keywords.some(k => user.injuries.includes(k))).map(r => r.flag);
}
function isSafe(name) {
  const flags = bannedFlags();
  return !flags.some(f => EXERCISES[name] && EXERCISES[name][f]);
}

// ---------- 卡路里 ----------
function taskKcal(name) {
  const ex = EXERCISES[name];
  if (!ex) return 0;
  const w = Number(user && user.weight) || DEFAULT_WEIGHT;
  return Math.round(ex.met * w * (ex.min / 60));
}

// ---------- 每日任务 ----------
function generateTasks() {
  const safe = user.preferences.filter(isSafe);
  const pool = safe.length ? safe : Object.keys(EXERCISES).filter(isSafe);
  const offset = dayOfYear() % pool.length; // 按日期轮换，每天组合不同
  const picked = [];
  for (let i = 0; i < Math.min(DAILY_TASK_COUNT, pool.length); i++) {
    picked.push(pool[(offset + i) % pool.length]);
  }
  return picked.map(name => ({ name, done: false }));
}

function ensureToday() {
  const key = todayKey();
  if (!dayData || dayData.date !== key) {
    dayData = { date: key, tasks: generateTasks() };
    save(STORE_KEYS.day, dayData);
  }
}

function syncHistory() {
  const done = dayData.tasks.filter(t => t.done);
  history[dayData.date] = {
    done: done.length,
    total: dayData.tasks.length,
    kcal: done.reduce((s, t) => s + taskKcal(t.name), 0),
  };
  save(STORE_KEYS.history, history);
  save(STORE_KEYS.day, dayData);
}

// ---------- 统计 ----------
function calcStreak() {
  let streak = 0;
  const d = new Date();
  // 今天没打卡不断连，从昨天起算
  const todayDone = (history[todayKey()] || {}).done > 0;
  if (todayDone) streak++;
  d.setDate(d.getDate() - 1);
  for (;;) {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if ((history[key] || {}).done > 0) { streak++; d.setDate(d.getDate() - 1); }
    else break;
  }
  return streak;
}

function last7Days() {
  const out = [];
  const d = new Date();
  d.setDate(d.getDate() - 6);
  for (let i = 0; i < 7; i++) {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    out.push({
      key,
      label: '日一二三四五六'[d.getDay()],
      isToday: key === todayKey(),
      ...(history[key] || { done: 0, total: 0, kcal: 0 }),
    });
    d.setDate(d.getDate() + 1);
  }
  return out;
}

// ============================================================
// Onboarding
// ============================================================
function initTags() {
  const box = $('tags-container');
  box.innerHTML = '';
  Object.keys(EXERCISES).forEach(name => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'tag' + (draft.preferences.includes(name) ? ' selected' : '');
    el.innerHTML = `<span>${EXERCISES[name].emoji}</span>${name}`;
    el.onclick = () => {
      const i = draft.preferences.indexOf(name);
      if (i >= 0) draft.preferences.splice(i, 1);
      else draft.preferences.push(name);
      el.classList.toggle('selected', i < 0);
    };
    box.appendChild(el);
  });
}

function setGender(g) {
  draft.gender = g;
  $('btn-gender-m').classList.toggle('active', g === '男');
  $('btn-gender-f').classList.toggle('active', g === '女');
}

function setLife(label, num) {
  draft.lifestyle = label;
  for (let i = 1; i <= 4; i++) $(`btn-life-${i}`).classList.toggle('active', i === num);
}

function gotoStep(step) {
  if (step >= 2) {
    draft.age = $('input-age').value.trim();
    draft.weight = $('input-weight').value.trim();
    draft.injuries = $('input-injuries').value.trim();
    if (!draft.age || !draft.weight) { toast('请先填写年龄和体重'); return; }
    if (+draft.age < 10 || +draft.age > 100 || +draft.weight < 25 || +draft.weight > 250) {
      toast('年龄或体重看起来不太对哦'); return;
    }
  }
  for (let i = 1; i <= 3; i++) {
    $(`onboarding-step-${i}`).style.display = i === step ? 'block' : 'none';
    $(`step-dot-${i}`).classList.toggle('on', i <= step);
  }
}

function finishOnboarding() {
  if (draft.preferences.length === 0) { toast('至少选择一个喜欢的动作'); return; }
  const doneNames = dayData ? dayData.tasks.filter(t => t.done).map(t => t.name) : [];
  user = { ...draft, watchConnected: !!draft.watchConnected };
  save(STORE_KEYS.user, user);
  dayData = null;
  ensureToday();
  // 修改资料后重新生成计划，但保留今天已完成的打卡
  dayData.tasks.forEach(t => { if (doneNames.includes(t.name)) t.done = true; });
  syncHistory();
  enterApp();
  toast('专属懒人计划已生成 ⚡', true);
}

// ============================================================
// Dashboard
// ============================================================
function renderDashboard() {
  const h = new Date().getHours();
  const greet = h < 5 ? '夜猫子好' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好';
  $('dash-greet').textContent = `${greet}，开练`;
  const d = new Date();
  $('dash-date').textContent = `${d.getMonth() + 1}月${d.getDate()}日 · 周${'日一二三四五六'[d.getDay()]}${user.watchConnected ? ' · ⌚ 腕表已同步' : ''}`;

  const streak = calcStreak();
  $('streak-chip').innerHTML = `🔥 连续 ${streak} 天`;
  $('streak-chip').style.display = streak > 0 ? 'inline-flex' : 'none';

  renderTasks();
}

function renderTasks() {
  const box = $('tasks-container');
  box.innerHTML = '';

  const flags = bannedFlags();
  $('protect-note').style.display = flags.length ? 'flex' : 'none';
  if (flags.length) {
    const labels = INJURY_RULES.filter(r => flags.includes(r.flag)).map(r => r.label).join('、');
    $('protect-text').textContent = `保护模式：已根据「${user.injuries}」自动避开${labels}高压动作`;
  }

  dayData.tasks.forEach((task, idx) => {
    const ex = EXERCISES[task.name] || { emoji: '🏃', reps: '', min: 5 };
    const el = document.createElement('div');
    el.className = `card task ${task.done ? 'done' : ''}`;
    el.innerHTML = `
      <div class="check">
        <svg class="icon" style="width:16px;height:16px;stroke-width:3;" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"></polyline></svg>
      </div>
      <div class="t-emoji">${ex.emoji}</div>
      <div class="t-body">
        <div class="t-name">${task.name}</div>
        <div class="t-meta"><span>⏱ ${ex.reps}</span><span>约 ${ex.min} 分钟</span></div>
      </div>
      <div class="t-kcal">${taskKcal(task.name)} kcal</div>`;
    el.onclick = () => toggleTask(idx);
    box.appendChild(el);
  });

  const done = dayData.tasks.filter(t => t.done).length;
  const total = dayData.tasks.length;
  const pct = total ? Math.round(done / total * 100) : 0;

  $('ring-pct').textContent = pct;
  const C = 2 * Math.PI * 52; // r=52
  $('ring-fg').style.strokeDasharray = C;
  $('ring-fg').style.strokeDashoffset = C * (1 - pct / 100);

  $('hero-kcal').innerHTML = `${(history[todayKey()] || {}).kcal || 0}<em>kcal</em>`;
  $('hero-done').innerHTML = `${done}<em>/ ${total} 项</em>`;
}

function toggleTask(idx) {
  const t = dayData.tasks[idx];
  t.done = !t.done;
  syncHistory();
  renderDashboard();
  if (t.done && dayData.tasks.every(x => x.done)) celebrate();
  else if (t.done) toast(`${t.name} 完成 +${taskKcal(t.name)} kcal`, true);
}

function celebrate() {
  toast('今日全部完成，懒人之光 🏆', true);
  const layer = $('confetti-layer');
  const colors = ['#d4f542', '#a78bfa', '#4ade80', '#f2f4ef', '#ffd166'];
  for (let i = 0; i < 46; i++) {
    const c = document.createElement('div');
    c.className = 'confetti';
    c.style.left = Math.random() * 100 + 'vw';
    c.style.background = colors[i % colors.length];
    c.style.animationDelay = Math.random() * 0.5 + 's';
    c.style.animationDuration = 2 + Math.random() * 1.4 + 's';
    layer.appendChild(c);
    setTimeout(() => c.remove(), 4000);
  }
}

// ============================================================
// 语音打卡（Web Speech API，不支持时降级为演示模式）
// ============================================================
let recognizing = false;

function startVoice() {
  if (recognizing) return;
  const btn = $('voice-btn');
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  if (SR && location.protocol !== 'file:') {
    const rec = new SR();
    rec.lang = 'zh-CN';
    rec.interimResults = false;
    recognizing = true;
    btn.classList.add('recording');
    toast('正在听，说说你练了什么…');

    rec.onresult = e => {
      const text = e.results[0][0].transcript;
      handleVoiceText(text, false);
    };
    rec.onerror = () => handleVoiceText(null, true);
    rec.onend = () => { recognizing = false; btn.classList.remove('recording'); };
    rec.start();
  } else {
    // 降级：演示模式
    recognizing = true;
    btn.classList.add('recording');
    setTimeout(() => {
      recognizing = false;
      btn.classList.remove('recording');
      const next = dayData.tasks.find(t => !t.done);
      handleVoiceText(next ? `我刚做完${next.name}，感觉还行！` : '今天已经全部练完啦！', false, true);
    }, 1600);
  }
}

function handleVoiceText(text, isError, isDemo = false) {
  if (isError || !text) { toast('没听清，再试一次？'); return; }

  const hits = [];
  dayData.tasks.forEach(t => {
    if (t.done) return;
    const names = [t.name, ...((EXERCISES[t.name] || {}).alias || [])];
    if (names.some(n => text.includes(n))) { t.done = true; hits.push(t.name); }
  });
  if (/全部|都做完|都完成/.test(text)) {
    dayData.tasks.forEach(t => { if (!t.done) { t.done = true; hits.push(t.name); } });
  }

  $('voice-text').textContent = `“${text}”`;
  $('voice-action').textContent = hits.length
    ? `✅ 已自动打卡：${hits.join('、')}${isDemo ? '（演示模式）' : ''}`
    : '未匹配到今日动作，可点击列表手动打卡';
  $('voice-card').classList.add('show');

  if (hits.length) {
    syncHistory();
    renderDashboard();
    if (dayData.tasks.every(t => t.done)) celebrate();
  }
}

// ============================================================
// Report
// ============================================================
function renderReport() {
  const days = last7Days();
  const weekDone = days.filter(d => d.done > 0).length;
  const weekKcal = days.reduce((s, d) => s + (d.kcal || 0), 0);
  const streak = calcStreak();

  $('rep-days').innerHTML = `${weekDone}<em>天</em>`;
  $('rep-streak').innerHTML = `${streak}<em>天</em>`;
  $('rep-kcal').innerHTML = `${user.watchConnected ? Math.round(weekKcal * 1.18) : weekKcal}<em>kcal</em>`;
  $('rep-kcal-note').textContent = user.watchConnected ? '近7天消耗 · 腕表校准' : '近7天消耗 · 估算值';

  // 柱状图
  const box = $('chart-bars');
  box.innerHTML = '';
  const maxKcal = Math.max(...days.map(d => d.kcal || 0), 1);
  days.forEach(d => {
    const col = document.createElement('div');
    col.className = 'chart-col' + (d.isToday ? ' today' : '');
    const hPct = d.kcal ? Math.max(12, Math.round(d.kcal / maxKcal * 100)) : 4;
    col.innerHTML = `<div class="chart-bar ${d.done > 0 ? 'hot' : ''}" style="height:${hPct}%"></div><small>${d.isToday ? '今天' : d.label}</small>`;
    box.appendChild(col);
  });

  // 评语
  const pctRank = Math.min(59 + weekDone * 5 + streak * 2, 99);
  $('rep-summary').innerHTML = weekDone > 0
    ? `本周你动起来了 <b class="c-volt">${weekDone}</b> 天，坚持度超越了 <b class="c-volt">${pctRank}%</b> 的懒人。你的主力动作是${user.preferences.slice(0, 2).join('和') || '自由组合'}，作息是「${user.lifestyle}」，节奏掌握得不错。`
    : `本周还没有打卡记录。没关系，懒人健身的秘诀就是——从今天最简单的一个动作开始。`;

  // AI 建议
  const adviceMap = {
    '朝九晚五': '建议把训练固定在下班到家后 10 分钟内启动，趁疲劳感还没上来先完成，成功率最高。',
    '经常加班': '你的时间碎片化严重，建议改为「早起 5 分钟微训练」，哪怕只做一组，保住连续记录最重要。',
    '自由职业': '时间自由反而容易拖延，建议给训练设一个固定锚点，比如午饭前必须完成。',
    '倒班': '作息不规律时不追求固定时间，改为「醒后 1 小时内完成」的相对锚点更容易坚持。',
  };
  $('advice-1').textContent = (user.watchConnected ? '⌚ 腕表数据显示你的恢复状态良好。' : '') + (adviceMap[user.lifestyle] || adviceMap['朝九晚五']);

  const flags = bannedFlags();
  const a2 = $('advice-2-card');
  if (flags.length) {
    a2.style.display = 'block';
    $('advice-2').textContent = `⚠️ 因为「${user.injuries}」，计划已自动避开相关高压动作。若近期不适缓解，可到「我的」页更新资料解锁更多动作。`;
  } else {
    a2.style.display = 'none';
  }
}

// ============================================================
// Profile
// ============================================================
function renderProfile() {
  $('p-gender').textContent = user.gender;
  $('p-age').textContent = user.age + ' 岁';
  $('p-weight').textContent = user.weight + ' kg';
  $('p-life').textContent = user.lifestyle;
  $('p-injuries').textContent = user.injuries || '无';
  $('p-prefs').textContent = user.preferences.join(' · ');
  $('watch-row').classList.toggle('on', user.watchConnected);
  $('watch-state').textContent = user.watchConnected ? '已连接 · 心率与消耗数据同步中' : '未连接 · 点击模拟配对';
}

function toggleWatch() {
  user.watchConnected = !user.watchConnected;
  save(STORE_KEYS.user, user);
  renderProfile();
  toast(user.watchConnected ? '腕表已连接 ⌚' : '腕表已断开', user.watchConnected);
}

function editProfile() {
  draft = { ...user, preferences: [...user.preferences] };
  $('input-age').value = user.age;
  $('input-weight').value = user.weight;
  $('input-injuries').value = user.injuries || '';
  setGender(user.gender);
  const lifeNum = ['朝九晚五', '经常加班', '自由职业', '倒班'].indexOf(user.lifestyle) + 1;
  setLife(user.lifestyle, lifeNum || 1);
  initTags();
  $('bottom-nav').classList.remove('show');
  showView('onboarding');
  gotoStep(1);
}

function clearAll() {
  if (!confirm('确定清除所有数据？打卡历史将无法恢复。')) return;
  Object.values(STORE_KEYS).forEach(k => localStorage.removeItem(k));
  location.reload();
}

// ============================================================
// 视图与启动
// ============================================================
function showView(name) {
  ['onboarding', 'dashboard', 'report', 'profile'].forEach(v => {
    $(`view-${v}`).classList.toggle('active', v === name);
    const nav = $(`nav-${v}`);
    if (nav) nav.classList.toggle('active', v === name);
  });
}

function switchTab(tab) {
  showView(tab);
  if (tab === 'dashboard') renderDashboard();
  if (tab === 'report') renderReport();
  if (tab === 'profile') renderProfile();
}

function enterApp() {
  ensureToday();
  $('bottom-nav').classList.add('show');
  switchTab('dashboard');
}

function boot() {
  user = load(STORE_KEYS.user, null);
  dayData = load(STORE_KEYS.day, null);
  history = load(STORE_KEYS.history, {});

  initTags();
  if (user && user.age) {
    enterApp();
  } else {
    showView('onboarding');
    gotoStep(1);
  }
}

document.addEventListener('DOMContentLoaded', boot);
