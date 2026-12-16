/* ============================================================
   练起来 · 界面与交互
   ============================================================ */
const APP_VERSION = "1.1.0";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const main = $("#main");
const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pad2 = (n) => String(n).padStart(2, "0");
const dkey = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const mmss = (s) => `${Math.floor(Math.max(0, s) / 60)}:${pad2(Math.floor(Math.max(0, s) % 60))}`;
const ICON = {
  back: '<svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M9 6v12M15 6v12" stroke-width="2.6"/></svg>',
  stop: '<svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none"/></svg>',
  heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 13 4 4L19 7"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
};

/* ============ 本地数据 ============ */
const KEY = "lianti.v1";
const DEFAULTS = () => ({
  settings: { theme: "system", rest: 90, sound: true, unit: "kg" },
  read: [], fav: [], logs: [], weights: [], prs: {}, work: null,
});
const store = (() => {
  const d = DEFAULTS();
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && typeof s === "object")
      Object.keys(d).forEach((k) => {
        if (s[k] !== undefined && s[k] !== null) d[k] = k === "settings" ? { ...d.settings, ...s[k] } : s[k];
      });
  } catch {}
  return d;
})();
const writeStore = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {}
};
// 多设备同步：声明每个字段怎么合并（work 是进行中的训练，只留在本机）
const SYNC = createDocAdapter({
  store,
  metaKey: "lianti.syncmeta",
  deviceKey: "lianti.device",
  fields: {
    read: "set",
    fav: "set",
    logs: { type: "list", sortBy: "d", max: 500 },
    weights: { type: "list", sortBy: "d", uniq: "d", max: 200 }, // 同一天只留最新一次称重
    prs: "map",
  },
  settings: ["rest", "unit"], // 主题、提示音跟着设备走
  write: writeStore,
});
const save = () => {
  const changed = SYNC.track();
  writeStore();
  if (changed) dispatchEvent(new Event("lianti:changed"));
};
const Sync = createSync({
  app: "lianti",
  file: "lianti.json",
  accountKey: "lianti.sync",
  changeEvent: "lianti:changed",
  ...SYNC.adapter,
});
const logOf = (k) => store.logs.filter((l) => l.d === k);
const minutesOn = (k) => logOf(k).reduce((a, b) => a + (b.min || 0), 0);
function streak() {
  let n = 0;
  const d = new Date();
  for (;;) {
    const k = dkey(d);
    if (minutesOn(k) > 0) n++;
    else if (k !== dkey()) break;
    else break;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
function weekStats() {
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    out.push({ k: dkey(d), lbl: "日一二三四五六"[d.getDay()], min: minutesOn(dkey(d)) });
  }
  return out;
}

/* ============ 提示音 ============ */
const Beep = {
  ctx: null,
  ensure() {
    if (!store.settings.sound) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    return this.ctx;
  },
  tone(freq = 880, dur = 0.12, at = 0, gain = 0.3) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = at || ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.value = freq;
    o.connect(g);
    g.connect(ctx.destination);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t);
    o.stop(t + dur + 0.02);
  },
  tick() {
    this.tone(760, 0.07, 0, 0.18);
  },
  go() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(880, 0.12, t);
    this.tone(1320, 0.18, t + 0.14);
  },
  done() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    [660, 880, 1100].forEach((f, i) => this.tone(f, 0.16, t + i * 0.13));
  },
};

/* ============ 主题 ============ */
const mq = matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  const t = store.settings.theme === "system" ? (mq.matches ? "dark" : "light") : store.settings.theme;
  document.documentElement.dataset.theme = t;
  $('meta[name="theme-color"]').content = t === "dark" ? "#0d1017" : "#f2f5fa";
}
mq.addEventListener?.("change", () => store.settings.theme === "system" && applyTheme());
$("#themeBtn").addEventListener("click", () => {
  store.settings.theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  save();
  applyTheme();
  if (route.name === "me") renderMe();
});
applyTheme();

let toastTimer;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
}

/* ============ 路由 ============ */
const route = { name: "home", arg: "", arg2: "" };
let cleanup = null;
const go = (hash) => (location.hash = hash);
function onRoute() {
  cleanup?.();
  cleanup = null;
  const [name, arg = "", arg2 = ""] = location.hash.slice(1).split("/");
  const prev = { ...route };
  route.name = name || "home";
  route.arg = decodeURIComponent(arg);
  route.arg2 = decodeURIComponent(arg2);
  const tabOf = { home: "home", timer: "home", moves: "moves", move: "moves", gear: "moves", plan: "plan", work: "plan", learn: "learn", topic: "learn", card: "learn", me: "me" };
  $$(".tab").forEach((t) => (t.dataset.view === (tabOf[route.name] || "home") ? t.setAttribute("aria-current", "page") : t.removeAttribute("aria-current")));
  const R = { home: renderHome, moves: renderMoves, move: renderMove, gear: renderGear, plan: renderPlan, work: renderWork, learn: renderLearn, topic: renderTopic, card: renderCard, timer: renderTimer, me: renderMe };
  (R[route.name] || renderHome)(prev);
  if (!(route.name === "card" && prev.name === "card")) window.scrollTo({ top: 0 });
}
$$(".tab").forEach((t) => t.addEventListener("click", () => go(t.dataset.view)));
addEventListener("hashchange", onRoute);
const backBtn = (hash, text) => `<a class="back" href="#${hash}">${ICON.back}${h(text)}</a>`;

/* ============ 首页 ============ */
function renderHome() {
  const d = new Date(),
    hr = d.getHours();
  const hi = hr < 6 ? "这个点就别练了，去睡" : hr < 11 ? "早上好，今天练哪里" : hr < 14 ? "中午好，有空就动一动" : hr < 18 ? "下午好，身体正是状态最好的时候" : hr < 22 ? "晚上好，练完记得拉伸" : "太晚了，轻一点练";
  const today = minutesOn(dkey());
  const wk = weekStats();
  const wkDays = wk.filter((x) => x.min > 0).length;
  const wkMin = wk.reduce((a, b) => a + b.min, 0);
  const last = store.logs[0];
  const card = CARDS[(d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate()) * 7919 % CARDS.length];
  const tp = TOPIC_MAP.get(card.g);
  const plan = store.work?.planId ? PLAN_MAP.get(store.work.planId) : PLANS[0];
  const dayIdx = store.work?.planId ? (store.work.day + 1) % plan.days.length : 0;
  main.innerHTML = `
  <section class="view">
    <div class="hello"><div class="date">${d.toLocaleDateString("zh-CN", { month: "long", day: "numeric", weekday: "long" })}</div><h1>${hi}</h1></div>

    <a class="hero" href="#plan/${plan.id}">
      <div class="hero-bg"></div>
      <div class="hero-tx">
        <span class="lbl">${store.work?.planId ? "继续" : "推荐"} · ${h(plan.name)}</span>
        <b>${h(plan.days[dayIdx].name)}</b>
        <span class="go">${plan.days[dayIdx].items.length} 个动作 · ${h(plan.time)} →</span>
      </div>
      <div class="hero-ring"><span>${today}</span><small>今日分钟</small></div>
    </a>

    <div class="stat3">
      <div class="st"><b>${streak()}</b><span>连续打卡</span></div>
      <div class="st"><b>${wkDays}</b><span>本周次数</span></div>
      <div class="st"><b>${wkMin}</b><span>本周分钟</span></div>
    </div>

    <h2 class="sec-title">马上开始</h2>
    <div class="quick">
      ${[
        ["moves", "🤸", "动作库", `${MOVES.length} 个动作图示`],
        ["gear", "🏟️", "器械讲解", `${GEAR.length} 类器械`],
        ["plan", "📋", "训练计划", `${PLANS.length} 套现成的`],
        ["timer", "⏱️", "计时器", "休息 / 秒表 / 间歇"],
        ["learn", "📖", "健身知识", `${CARDS.length} 张卡片`],
        ["me", "✅", "打卡记录", "日历与数据"],
      ]
        .map(([hash, e, n, s]) => `<a class="qtile" href="#${hash}"><span class="e">${e}</span><b>${n}</b><span>${s}</span></a>`)
        .join("")}
    </div>

    ${last ? `<h2 class="sec-title">上次训练 <small>${h(last.d)}</small></h2>
      <div class="panel lastlog"><b>${h(last.name)}</b><span>${last.min} 分钟${last.items?.length ? ` · ${last.items.length} 个动作` : ""}</span>${last.note ? `<em>${h(last.note)}</em>` : ""}</div>` : ""}

    <h2 class="sec-title">今日一课 <small>${h(tp.name)}</small></h2>
    <a class="panel daily" href="#card/${card.id}" style="--c:${tp.color}">
      <span class="emo">${tp.emoji}</span>
      <div class="info"><b>${h(card.t)}</b><span>${h(card.s)}</span><em>${h(card.key)}</em></div>
    </a>
    <p class="foot-note">所有记录只存在这台设备的浏览器里，不上传、不需要登录。</p>
  </section>`;
}

/* ============ 动作库 ============ */
let moveFilter = { part: "all", place: "all" };
function renderMoves() {
  const list = MOVES.filter((m) => (moveFilter.part === "all" || m.part === moveFilter.part) && (moveFilter.place === "all" || m.place.includes(moveFilter.place)));
  main.innerHTML = `
  <section class="view">
    <div class="subtabs"><a class="st-on" href="#moves">动作</a><a href="#gear">器械</a></div>
    <div class="page-head"><h1>动作库</h1><p>${MOVES.length} 个动作，每个都有会动的图示、步骤讲解和常见错误。点开图示可以暂停。</p></div>
    <div class="chips" id="partChips">
      <button data-k="part" data-v="all" aria-pressed="${moveFilter.part === "all"}">全部</button>
      ${PARTS.map((p) => `<button data-k="part" data-v="${p.id}" aria-pressed="${moveFilter.part === p.id}">${p.emoji} ${p.name}</button>`).join("")}
    </div>
    <div class="chips">
      <button data-k="place" data-v="all" aria-pressed="${moveFilter.place === "all"}">所有场景</button>
      ${PLACES.map((p) => `<button data-k="place" data-v="${p.id}" aria-pressed="${moveFilter.place === p.id}">${p.emoji} ${p.name}</button>`).join("")}
    </div>
    ${list.length ? `<div class="mgrid">${list.map(moveTile).join("")}</div>` : `<p class="empty-s">这个组合下没有动作，换个筛选试试。</p>`}
  </section>`;
  $$("[data-k]").forEach((b) =>
    b.addEventListener("click", () => {
      moveFilter[b.dataset.k] = b.dataset.v;
      renderMoves();
    })
  );
}
function moveTile(m) {
  const p = PART_MAP.get(m.part);
  return `<a class="mtile" href="#move/${m.id}" style="--c:${p.color}">
    <div class="figbox">${figureSVG(m, m.poses[1] ? 1 : 0)}</div>
    <div class="tx"><b>${h(m.name)}</b><span>${h(m.target.split("、").slice(0, 2).join("、"))}</span>
      <div class="tags"><i class="tg part">${p.emoji} ${p.name}</i><i class="tg lv${m.level}">${LEVELS[m.level]}</i>${m.place.map((x) => `<i class="tg">${PLACES.find((q) => q.id === x).name}</i>`).join("")}</div></div>
  </a>`;
}
function renderMove() {
  const m = MOVE_MAP.get(route.arg);
  if (!m) return go("moves");
  const p = PART_MAP.get(m.part);
  const fav = store.fav.includes(m.id);
  const pr = store.prs[m.id];
  main.innerHTML = `
  <section class="view" style="--c:${p.color}">
    ${backBtn("moves", "动作库")}
    <div class="mv-head">
      <div><h1>${h(m.name)}</h1><p>${h(m.en)} · ${h(p.name)} · ${LEVELS[m.level]}</p></div>
      <button class="fav" id="favBtn" aria-pressed="${fav}" aria-label="收藏">${ICON.heart}</button>
    </div>
    <div class="panel stage">
      <div class="figwrap" id="figWrap"></div>
      <div class="figctrl">
        ${m.poses[1] ? `<button class="btn primary sm" id="animBtn">${ICON.pause}<span>暂停</span></button>
        <button class="btn ghost sm" data-pose="0">起始</button><button class="btn ghost sm" data-pose="1">结束</button>` : `<span class="hold-tip">这是一个静态保持动作，用计时器计时</span>`}
      </div>
    </div>
    <div class="panel goal"><b>练到哪里</b><p>${h(m.target)}</p></div>

    <h2 class="sec-title">怎么做</h2>
    <div class="panel"><ol class="tips num">${m.how.map((x) => `<li>${h(x)}</li>`).join("")}</ol></div>

    <h2 class="sec-title">要点</h2>
    <div class="panel"><ul class="tips">${m.tips.map((x) => `<li>${h(x)}</li>`).join("")}</ul></div>

    <h2 class="sec-title">常见错误</h2>
    <div class="panel"><ul class="tips bad">${m.errs.map((x) => `<li>${h(x)}</li>`).join("")}</ul></div>

    <div class="kv">
      <div class="panel kvi"><small>呼吸</small><p>${h(m.breath)}</p></div>
      <div class="panel kvi"><small>组数建议</small><p>${h(m.sets)}</p></div>
      <div class="panel kvi"><small>想变难</small><p>${h(m.up)}</p></div>
      <div class="panel kvi"><small>太难了</small><p>${h(m.down)}</p></div>
    </div>

    <h2 class="sec-title">我的记录</h2>
    <div class="panel">
      ${pr ? `<p class="prline">最好成绩：<b>${pr.kg ? pr.kg + " " + store.settings.unit + " × " : ""}${pr.reps} ${m.hold ? "秒" : "次"}</b><small>${h(pr.d)}</small></p>` : `<p class="muted" style="margin:0 0 10px;font-size:14px">还没有记录。练完填一下，下次就知道该加多少。</p>`}
      <div class="prform">
        <label>重量<input class="input" id="prKg" type="number" min="0" max="500" step="0.5" placeholder="${store.settings.unit}（徒手可空）" /></label>
        <label>${m.hold ? "秒数" : "次数"}<input class="input" id="prReps" type="number" min="1" max="999" placeholder="${m.hold ? "秒" : "次"}" /></label>
        <button class="btn primary" id="prSave">保存</button>
      </div>
    </div>

    ${m.alt?.length ? `<h2 class="sec-title">替代 / 相关动作</h2><div class="mgrid small">${m.alt.map((id) => MOVE_MAP.get(id)).filter(Boolean).map(moveTile).join("")}</div>` : ""}
  </section>`;

  const fig = makeFigure(m, { autoplay: !!m.poses[1] });
  $("#figWrap").append(fig.el);
  $("#animBtn")?.addEventListener("click", (e) => {
    fig.toggle();
    e.currentTarget.innerHTML = (fig.playing ? ICON.pause : ICON.play) + `<span>${fig.playing ? "暂停" : "播放"}</span>`;
  });
  $$("[data-pose]").forEach((b) =>
    b.addEventListener("click", () => {
      fig.pause();
      fig.show(+b.dataset.pose);
      const ab = $("#animBtn");
      if (ab) ab.innerHTML = ICON.play + "<span>播放</span>";
    })
  );
  $("#figWrap").addEventListener("click", () => {
    fig.toggle();
    const ab = $("#animBtn");
    if (ab) ab.innerHTML = (fig.playing ? ICON.pause : ICON.play) + `<span>${fig.playing ? "暂停" : "播放"}</span>`;
  });
  $("#favBtn").addEventListener("click", (e) => {
    const on = !store.fav.includes(m.id);
    if (on) store.fav.unshift(m.id);
    else store.fav = store.fav.filter((x) => x !== m.id);
    save();
    e.currentTarget.setAttribute("aria-pressed", on);
    toast(on ? "已加入收藏" : "已取消收藏");
  });
  $("#prSave").addEventListener("click", () => {
    const kg = parseFloat($("#prKg").value);
    const reps = parseInt($("#prReps").value, 10);
    if (!reps) return toast(m.hold ? "填一下秒数" : "填一下次数");
    store.prs[m.id] = { kg: isNaN(kg) ? 0 : kg, reps, d: dkey() };
    save();
    toast("记下了");
    renderMove();
  });
  cleanup = () => fig.destroy();
}

/* ============ 器械 ============ */
function renderGear() {
  if (route.arg) return renderGearOne();
  main.innerHTML = `
  <section class="view">
    <div class="subtabs"><a href="#moves">动作</a><a class="st-on" href="#gear">器械</a></div>
    <div class="page-head"><h1>健身房器械</h1><p>每台器械怎么调、怎么用、新手该注意什么。第一次进健身房，看完这些就够了。</p></div>
    <div class="ggrid">
      ${GEAR.map((g) => `<a class="gtile" href="#gear/${g.id}">
        <svg viewBox="0 0 120 90" class="gearsvg" role="img" aria-label="${g.name}">${g.svg}</svg>
        <div class="tx"><b>${g.emoji} ${h(g.name)}</b><span>${h(g.target.split("。")[0])}</span></div></a>`).join("")}
    </div>
  </section>`;
}
function renderGearOne() {
  const g = GEAR_MAP.get(route.arg);
  if (!g) return go("gear");
  main.innerHTML = `
  <section class="view">
    ${backBtn("gear", "器械")}
    <div class="mv-head"><div><h1>${g.emoji} ${h(g.name)}</h1><p>${h(g.en)}</p></div></div>
    <div class="panel stage"><svg viewBox="0 0 120 90" class="gearsvg big" role="img" aria-label="${g.name}">${g.svg}</svg></div>
    <div class="panel goal"><b>练什么</b><p>${h(g.target)}</p></div>
    <h2 class="sec-title">怎么调</h2>
    <div class="panel"><ul class="tips">${g.setup.map((x) => `<li>${h(x)}</li>`).join("")}</ul></div>
    <h2 class="sec-title">怎么做</h2>
    <div class="panel"><ol class="tips num">${g.how.map((x) => `<li>${h(x)}</li>`).join("")}</ol></div>
    <h2 class="sec-title">要点</h2>
    <div class="panel"><ul class="tips">${g.tips.map((x) => `<li>${h(x)}</li>`).join("")}</ul></div>
    <h2 class="sec-title">常见错误</h2>
    <div class="panel"><ul class="tips bad">${g.errs.map((x) => `<li>${h(x)}</li>`).join("")}</ul></div>
    <div class="panel try"><b>新手建议</b><p>${h(g.first)}</p></div>
    ${g.moves?.length ? `<h2 class="sec-title">相关动作</h2><div class="mgrid small">${g.moves.map((id) => MOVE_MAP.get(id)).filter(Boolean).map(moveTile).join("")}</div>` : ""}
  </section>`;
}

/* ============ 计划 ============ */
function renderPlan() {
  if (route.arg) return renderPlanOne();
  main.innerHTML = `
  <section class="view">
    <div class="page-head"><h1>训练计划</h1><p>按一周能练几次来挑一套，直接照着做。每套都能进入「开始训练」模式，自动帮你记组数和休息。</p></div>
    <div class="plist">
      ${PLANS.map((p) => `<a class="ptile" href="#plan/${p.id}">
        <span class="emo">${p.emoji}</span>
        <div class="tx"><b>${h(p.name)}</b><span>${h(p.desc)}</span>
        <div class="tags"><i class="tg">${h(p.place)}</i><i class="tg">${h(p.freq)}</i><i class="tg">${h(p.time)}</i></div></div></a>`).join("")}
    </div>
    <div class="panel tipbox"><b>怎么选</b>
      <p>一周能练 2–3 次就选全身计划（居家新手四周 / 健身房新手上手）；能练 4 次选上下肢分化（居家进阶）；能练 5–6 次再考虑推拉腿。</p>
      <p>不要照搬「一天只练一个部位」的健美课表，那需要每周练 5–6 次才有足够频率。</p>
    </div>
  </section>`;
}
function renderPlanOne() {
  const p = PLAN_MAP.get(route.arg);
  if (!p) return go("plan");
  main.innerHTML = `
  <section class="view">
    ${backBtn("plan", "训练计划")}
    <div class="mv-head"><div><h1>${p.emoji} ${h(p.name)}</h1><p>${h(p.place)} · ${h(p.freq)} · ${h(p.time)}</p></div></div>
    <div class="panel goal"><b>说明</b><p>${h(p.desc)}</p><p class="muted" style="font-size:13.5px;margin:6px 0 0">${h(p.note)}</p></div>
    ${p.days
      .map(
        (d, i) => `<h2 class="sec-title">${h(d.name)}</h2>
      <div class="panel dayblock">
        <ul class="ditems">${d.items.map((it) => {
          const m = MOVE_MAP.get(it.m);
          return `<li><a href="#move/${it.m}"><span class="mini">${m ? figureSVG(m, m.poses[1] ? 1 : 0, "fig mini") : ""}</span>
            <div class="tx"><b>${m ? h(m.name) : h(it.m)}</b><span>${it.sets} 组 × ${h(it.reps)}${it.note ? ` · ${h(it.note)}` : ""}</span></div></a></li>`;
        }).join("")}</ul>
        <a class="btn primary" href="#work/${p.id}/${i}">开始这一天的训练</a>
      </div>`
      )
      .join("")}
  </section>`;
}

/* ============ 训练中 ============ */
const Rest = {
  left: 0, timer: null, total: 0,
  start(sec, onTick, onEnd) {
    this.stop();
    this.total = sec;
    this.left = sec;
    onTick?.(this.left, this.total);
    this.timer = setInterval(() => {
      this.left--;
      if (this.left <= 3 && this.left > 0) Beep.tick();
      if (this.left <= 0) {
        this.stop();
        Beep.go();
        onEnd?.();
      }
      onTick?.(Math.max(0, this.left), this.total);
    }, 1000);
  },
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  },
  get running() {
    return this.timer !== null;
  },
};

function renderWork() {
  const p = PLAN_MAP.get(route.arg);
  const di = parseInt(route.arg2 || "0", 10);
  if (!p || !p.days[di]) return go("plan");
  const day = p.days[di];
  if (!store.work || store.work.planId !== p.id || store.work.day !== di || !store.work.start) {
    store.work = { planId: p.id, day: di, start: Date.now(), done: {} };
    save();
  }
  const W = store.work;
  const totalSets = day.items.reduce((a, b) => a + b.sets, 0);
  const doneSets = Object.values(W.done).reduce((a, b) => a + b.length, 0);

  main.innerHTML = `
  <section class="view">
    ${backBtn("plan/" + p.id, p.name)}
    <div class="mv-head"><div><h1>${h(day.name)}</h1><p>已完成 ${doneSets} / ${totalSets} 组 · 开始于 ${new Date(W.start).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}</p></div></div>
    <div class="progbar"><i style="width:${(doneSets / totalSets) * 100}%"></i></div>

    <div class="resthud ${Rest.running ? "on" : ""}" id="restHud">
      <div class="rtime" id="rTime">${Rest.running ? mmss(Rest.left) : mmss(store.settings.rest)}</div>
      <div class="rbtns">
        <button class="btn ghost sm" id="rStart">${Rest.running ? "停止休息" : "开始休息 " + store.settings.rest + "秒"}</button>
        <div class="stepper sm"><button id="rMinus">${ICON.minus}</button><b>${store.settings.rest}s</b><button id="rPlus">${ICON.plus}</button></div>
      </div>
    </div>

    <ul class="wlist">
      ${day.items
        .map((it, i) => {
          const m = MOVE_MAP.get(it.m);
          const done = W.done[i] || [];
          return `<li class="witem ${done.length >= it.sets ? "fin" : ""}">
          <div class="wtop"><a class="mini" href="#move/${it.m}">${m ? figureSVG(m, m.poses[1] ? 1 : 0, "fig mini") : ""}</a>
            <div class="tx"><b>${m ? h(m.name) : h(it.m)}</b><span>${it.sets} 组 × ${h(it.reps)}${it.note ? ` · ${h(it.note)}` : ""}</span>
            ${store.prs[it.m] ? `<em>上次：${store.prs[it.m].kg ? store.prs[it.m].kg + " " + store.settings.unit + " × " : ""}${store.prs[it.m].reps}</em>` : ""}</div></div>
          <div class="sets">${Array.from({ length: it.sets }, (_, s) => `<button class="setbtn ${done.includes(s) ? "on" : ""}" data-i="${i}" data-s="${s}">${done.includes(s) ? ICON.check : s + 1}</button>`).join("")}</div>
        </li>`;
        })
        .join("")}
    </ul>

    <div class="panel finish">
      <label class="field"><span>备注（可空）</span><input class="input" id="wNote" placeholder="例如：深蹲加到 40 公斤，左膝有点紧" maxlength="60" /></label>
      <div class="frow">
        <button class="btn primary big" id="finBtn">完成训练并打卡</button>
        <button class="btn ghost" id="abortBtn">放弃这次</button>
      </div>
    </div>
  </section>`;

  const rTime = $("#rTime"),
    hud = $("#restHud");
  const tick = (left) => {
    rTime.textContent = mmss(left);
    hud.classList.toggle("on", Rest.running);
  };
  if (Rest.running) Rest.start(Rest.left, tick, () => toast("休息结束，开始下一组"));
  $("#rStart").addEventListener("click", (e) => {
    if (Rest.running) {
      Rest.stop();
      e.currentTarget.textContent = "开始休息 " + store.settings.rest + "秒";
      hud.classList.remove("on");
      rTime.textContent = mmss(store.settings.rest);
    } else {
      Beep.ensure();
      Rest.start(store.settings.rest, tick, () => {
        toast("休息结束，开始下一组");
        $("#rStart").textContent = "开始休息 " + store.settings.rest + "秒";
      });
      e.currentTarget.textContent = "停止休息";
    }
  });
  const adj = (v) => {
    store.settings.rest = clamp(store.settings.rest + v, 15, 300);
    save();
    renderWork();
  };
  $("#rMinus").addEventListener("click", () => adj(-15));
  $("#rPlus").addEventListener("click", () => adj(15));

  $$(".setbtn").forEach((b) =>
    b.addEventListener("click", () => {
      const i = +b.dataset.i,
        s = +b.dataset.s;
      const arr = (W.done[i] = W.done[i] || []);
      const at = arr.indexOf(s);
      if (at >= 0) arr.splice(at, 1);
      else {
        arr.push(s);
        Beep.ensure();
        Rest.start(store.settings.rest, tick, () => toast("休息结束，开始下一组"));
      }
      W.done[i] = arr;
      save();
      const keep = window.scrollY;
      renderWork();
      window.scrollTo({ top: keep });
    })
  );
  $("#finBtn").addEventListener("click", () => {
    const min = Math.max(1, Math.round((Date.now() - W.start) / 60000));
    const items = day.items.map((it, i) => ({ m: it.m, sets: (W.done[i] || []).length, reps: it.reps })).filter((x) => x.sets > 0);
    store.logs.unshift({ d: dkey(), name: `${p.name} · ${day.name}`, min, items, note: $("#wNote").value.trim(), plan: p.id, day: di });
    store.logs = store.logs.slice(0, 500);
    store.work = { planId: p.id, day: di, start: 0, done: {} };
    save();
    Rest.stop();
    Beep.done();
    toast(`打卡成功，${min} 分钟`);
    go("me");
  });
  $("#abortBtn").addEventListener("click", () => {
    if (!confirm("放弃这次训练？已勾选的组会被清空。")) return;
    store.work = null;
    save();
    Rest.stop();
    go("plan/" + p.id);
  });
  cleanup = () => Rest.stop();
}

/* ============ 知识 ============ */
function renderLearn() {
  main.innerHTML = `
  <section class="view">
    <div class="page-head"><h1>健身知识</h1><p>${CARDS.length} 张卡片，${TOPICS.length} 个专题。先看「入门」和「训练原则」，能避开大部分弯路。</p></div>
    <div class="topics">
      ${TOPICS.map((t) => {
        const cs = CARDS.filter((c) => c.g === t.id);
        const done = cs.filter((c) => store.read.includes(c.id)).length;
        return `<a class="topic" href="#topic/${t.id}" style="--c:${t.color}">
          <span class="emo">${t.emoji}</span><b>${h(t.name)}</b><span>${h(t.desc)}</span>
          <div class="prog"><i style="width:${(done / cs.length) * 100}%"></i></div><small>${done}/${cs.length}</small></a>`;
      }).join("")}
    </div>
    ${store.fav.filter((id) => CARDS.some((c) => c.id === id)).length ? `<h2 class="sec-title">收藏的卡片</h2><div class="clist">${store.fav.map((id) => CARDS.find((c) => c.id === id)).filter(Boolean).map(cardItem).join("")}</div>` : ""}
  </section>`;
}
function cardItem(c) {
  const tp = TOPIC_MAP.get(c.g);
  return `<a class="citem" href="#card/${c.id}" style="--c:${tp.color}"><span class="emo">${tp.emoji}</span>
    <div class="tx"><b>${h(c.t)}</b><span>${h(c.s)}</span>${store.read.includes(c.id) ? '<i class="read">已读</i>' : ""}</div></a>`;
}
function renderTopic() {
  const tp = TOPIC_MAP.get(route.arg);
  if (!tp) return go("learn");
  const cs = CARDS.filter((c) => c.g === tp.id);
  main.innerHTML = `
  <section class="view" style="--c:${tp.color}">
    ${backBtn("learn", "健身知识")}
    <div class="topic-head"><span class="emo">${tp.emoji}</span><div><h1>${h(tp.name)}</h1><p>${h(tp.desc)} · ${cs.length} 张</p></div></div>
    <div class="clist">${cs.map(cardItem).join("")}</div>
  </section>`;
}
function bodyHtml(items) {
  return items
    .map((it) => {
      if (typeof it === "string") return `<p>${h(it)}</p>`;
      if (it.h) return `<h3>${h(it.h)}</h3>`;
      if (it.ul) return `<ul>${it.ul.map((x) => `<li>${h(x)}</li>`).join("")}</ul>`;
      if (it.ol) return `<ol>${it.ol.map((x) => `<li>${h(x)}</li>`).join("")}</ol>`;
      return "";
    })
    .join("");
}
function renderCard(prev) {
  const i = CARDS.findIndex((c) => c.id === route.arg);
  if (i < 0) return go("learn");
  const c = CARDS[i],
    tp = TOPIC_MAP.get(c.g);
  if (!store.read.includes(c.id)) {
    store.read.push(c.id);
    save();
  }
  const fav = store.fav.includes(c.id);
  const dir = prev.name === "card" ? (CARDS.findIndex((x) => x.id === prev.arg) < i ? "slide-l" : "slide-r") : "";
  main.innerHTML = `
  <section class="view card-view ${dir}" style="--c:${tp.color}">
    ${backBtn("topic/" + tp.id, tp.name)}
    <article class="panel card">
      <div class="chead"><span class="tag">${tp.emoji} ${h(tp.name)}</span>
        <button class="fav" id="favBtn" aria-pressed="${fav}" aria-label="收藏">${ICON.heart}</button></div>
      <h1>${h(c.t)}</h1><p class="sub">${h(c.s)}</p>
      <div class="body">${bodyHtml(c.body)}</div>
      ${c.try ? `<div class="try"><b>试一试</b><p>${h(c.try)}</p></div>` : ""}
      ${c.key ? `<p class="key">${h(c.key)}</p>` : ""}
    </article>
    <div class="pager">
      <a class="btn ghost sm ${i === 0 ? "off" : ""}" href="#card/${CARDS[Math.max(0, i - 1)].id}">上一张</a>
      <span class="n">${i + 1} / ${CARDS.length}</span>
      <a class="btn ghost sm ${i === CARDS.length - 1 ? "off" : ""}" href="#card/${CARDS[Math.min(CARDS.length - 1, i + 1)].id}">下一张</a>
    </div>
    <p class="swipe-hint">左右滑动可以翻页</p>
  </section>`;
  $("#favBtn").addEventListener("click", (e) => {
    const on = !store.fav.includes(c.id);
    if (on) store.fav.unshift(c.id);
    else store.fav = store.fav.filter((x) => x !== c.id);
    save();
    e.currentTarget.setAttribute("aria-pressed", on);
    toast(on ? "已收藏" : "已取消收藏");
  });
  const v = $(".card-view");
  let sx = 0,
    sy = 0;
  v.addEventListener("touchstart", (e) => ((sx = e.touches[0].clientX), (sy = e.touches[0].clientY)), { passive: true });
  v.addEventListener("touchend", (e) => {
    const dx = e.changedTouches[0].clientX - sx,
      dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      if (dx < 0 && i < CARDS.length - 1) go("card/" + CARDS[i + 1].id);
      if (dx > 0 && i > 0) go("card/" + CARDS[i - 1].id);
    }
  });
  const onKey = (e) => {
    if (e.key === "ArrowRight" && i < CARDS.length - 1) go("card/" + CARDS[i + 1].id);
    if (e.key === "ArrowLeft" && i > 0) go("card/" + CARDS[i - 1].id);
  };
  addEventListener("keydown", onKey);
  cleanup = () => removeEventListener("keydown", onKey);
}

/* ============ 计时器 ============ */
function renderTimer() {
  let mode = route.arg2 || "rest";
  let raf = 0,
    t0 = 0,
    acc = 0,
    swRun = false;
  let itv = null,
    iv = { work: 40, rest: 20, rounds: 8, i: 0, phase: "work", left: 40, run: false };
  const draw = () => {
    main.innerHTML = `
    <section class="view">
      ${backBtn("home", "首页")}
      <div class="page-head"><h1>计时器</h1><p>组间休息、静态动作计时、间歇训练都在这里。最后 3 秒会有提示音。</p></div>
      <div class="seg" id="modeSeg">
        <button data-m="rest" aria-pressed="${mode === "rest"}">组间休息</button>
        <button data-m="sw" aria-pressed="${mode === "sw"}">秒表</button>
        <button data-m="iv" aria-pressed="${mode === "iv"}">间歇</button>
      </div>
      <div class="panel timerbox" id="box"></div>
      <div class="panel tipbox"><b>参考</b>
        ${mode === "rest" ? "<p>大重量复合动作 2–3 分钟；一般增肌 90 秒–2 分钟；孤立动作 60–90 秒；核心循环 30–60 秒。</p><p>判断标准：呼吸基本平稳、目标肌肉不再发抖，就可以开始下一组。</p>"
          : mode === "sw" ? "<p>用来给平板支撑、侧平板、靠墙静蹲这类静态动作计时。</p><p>撑到动作开始变形就停，记下时间，下次比这次多 5 秒。</p>"
          : "<p>常用配置：40 秒练 / 20 秒休 × 8 轮（约 8 分钟），或者 20 秒 / 40 秒 × 8 轮（高强度）。</p><p>间歇训练放在力量训练之后，或者单独一天做。</p>"}
      </div>
    </section>`;
    $$("#modeSeg button").forEach((b) =>
      b.addEventListener("click", () => {
        stopAll();
        mode = b.dataset.m;
        draw();
      })
    );
    if (mode === "rest") drawRest();
    else if (mode === "sw") drawSw();
    else drawIv();
  };
  const stopAll = () => {
    Rest.stop();
    cancelAnimationFrame(raf);
    swRun = false;
    acc = 0;
    if (itv) clearInterval(itv);
    itv = null;
    iv.run = false;
  };

  function drawRest() {
    const presets = [45, 60, 90, 120, 180];
    $("#box").innerHTML = `<div class="bigtime" id="t">${mmss(store.settings.rest)}</div>
      <div class="chips center">${presets.map((s) => `<button data-s="${s}" aria-pressed="${store.settings.rest === s}">${s}s</button>`).join("")}</div>
      <div class="ctrl"><button class="btn primary big" id="go">${ICON.play}<span>开始</span></button>
        <div class="stepper"><button id="mi">${ICON.minus}</button><b>${store.settings.rest}s</b><button id="pl">${ICON.plus}</button></div></div>`;
    const t = $("#t");
    $$("#box [data-s]").forEach((b) =>
      b.addEventListener("click", () => {
        store.settings.rest = +b.dataset.s;
        save();
        drawRest();
      })
    );
    $("#mi").addEventListener("click", () => {
      store.settings.rest = clamp(store.settings.rest - 15, 15, 600);
      save();
      drawRest();
    });
    $("#pl").addEventListener("click", () => {
      store.settings.rest = clamp(store.settings.rest + 15, 15, 600);
      save();
      drawRest();
    });
    $("#go").addEventListener("click", (e) => {
      if (Rest.running) {
        Rest.stop();
        t.textContent = mmss(store.settings.rest);
        e.currentTarget.innerHTML = ICON.play + "<span>开始</span>";
      } else {
        Beep.ensure();
        Rest.start(store.settings.rest, (l) => (t.textContent = mmss(l)), () => {
          toast("休息结束");
          $("#go").innerHTML = ICON.play + "<span>开始</span>";
          t.textContent = mmss(store.settings.rest);
        });
        e.currentTarget.innerHTML = ICON.stop + "<span>停止</span>";
      }
    });
  }
  function drawSw() {
    $("#box").innerHTML = `<div class="bigtime" id="t">0.0<small>秒</small></div>
      <div class="ctrl"><button class="btn primary big" id="go">${ICON.play}<span>开始</span></button>
      <button class="btn ghost big" id="rs">归零</button></div>
      <p class="rinfo" id="best"></p>`;
    const t = $("#t");
    const loop = () => {
      if (!swRun) return;
      t.innerHTML = ((performance.now() - t0 + acc) / 1000).toFixed(1) + "<small>秒</small>";
      raf = requestAnimationFrame(loop);
    };
    $("#go").addEventListener("click", (e) => {
      if (swRun) {
        swRun = false;
        cancelAnimationFrame(raf);
        acc += performance.now() - t0;
        e.currentTarget.innerHTML = ICON.play + "<span>继续</span>";
      } else {
        Beep.ensure();
        swRun = true;
        t0 = performance.now();
        loop();
        e.currentTarget.innerHTML = ICON.pause + "<span>暂停</span>";
      }
    });
    $("#rs").addEventListener("click", () => {
      swRun = false;
      cancelAnimationFrame(raf);
      acc = 0;
      t.innerHTML = "0.0<small>秒</small>";
      $("#go").innerHTML = ICON.play + "<span>开始</span>";
    });
  }
  function drawIv() {
    $("#box").innerHTML = `<div class="ivphase ${iv.phase}" id="ph">${iv.run ? (iv.phase === "work" ? "练" : "休") : "准备"}</div>
      <div class="bigtime" id="t">${mmss(iv.left)}</div>
      <div class="rinfo" id="rd">第 ${Math.min(iv.i + 1, iv.rounds)} / ${iv.rounds} 轮</div>
      <div class="ivset">
        <label>练<input class="input" id="iw" type="number" min="5" max="300" value="${iv.work}" /></label>
        <label>休<input class="input" id="ir" type="number" min="5" max="300" value="${iv.rest}" /></label>
        <label>轮<input class="input" id="in" type="number" min="1" max="30" value="${iv.rounds}" /></label>
      </div>
      <div class="ctrl"><button class="btn primary big" id="go">${iv.run ? ICON.stop + "<span>停止</span>" : ICON.play + "<span>开始</span>"}</button></div>`;
    const t = $("#t"),
      ph = $("#ph"),
      rd = $("#rd");
    ["iw", "ir", "in"].forEach((id) =>
      $("#" + id).addEventListener("change", (e) => {
        const v = clamp(parseInt(e.target.value, 10) || 10, 1, 300);
        if (id === "iw") iv.work = v;
        if (id === "ir") iv.rest = v;
        if (id === "in") iv.rounds = v;
        iv.left = iv.work;
        iv.i = 0;
        iv.phase = "work";
        drawIv();
      })
    );
    $("#go").addEventListener("click", () => {
      if (iv.run) {
        clearInterval(itv);
        itv = null;
        iv.run = false;
        iv.i = 0;
        iv.phase = "work";
        iv.left = iv.work;
        drawIv();
        return;
      }
      Beep.ensure();
      Beep.go();
      iv.run = true;
      iv.i = 0;
      iv.phase = "work";
      iv.left = iv.work;
      drawIv();
      itv = setInterval(() => {
        iv.left--;
        if (iv.left <= 3 && iv.left > 0) Beep.tick();
        if (iv.left <= 0) {
          if (iv.phase === "work") {
            iv.phase = "rest";
            iv.left = iv.rest;
            Beep.tone(520, 0.2);
          } else {
            iv.i++;
            if (iv.i >= iv.rounds) {
              clearInterval(itv);
              itv = null;
              iv.run = false;
              Beep.done();
              toast("间歇训练完成");
              iv.i = 0;
              iv.phase = "work";
              iv.left = iv.work;
              drawIv();
              return;
            }
            iv.phase = "work";
            iv.left = iv.work;
            Beep.go();
          }
        }
        t.textContent = mmss(iv.left);
        ph.textContent = iv.phase === "work" ? "练" : "休";
        ph.className = "ivphase " + iv.phase;
        rd.textContent = `第 ${Math.min(iv.i + 1, iv.rounds)} / ${iv.rounds} 轮`;
      }, 1000);
    });
  }
  draw();
  cleanup = stopAll;
}

/* ============ 我的 ============ */
function renderMe() {
  const wk = weekStats();
  const maxMin = Math.max(30, ...wk.map((x) => x.min));
  const totalMin = store.logs.reduce((a, b) => a + (b.min || 0), 0);
  const now = new Date();
  const y = now.getFullYear(),
    mo = now.getMonth();
  const first = new Date(y, mo, 1).getDay();
  const days = new Date(y, mo + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < first; i++) cells.push(null);
  for (let dd = 1; dd <= days; dd++) cells.push(dd);
  const lastW = store.weights[0];

  main.innerHTML = `
  <section class="view">
    <div class="page-head"><h1>我的</h1><p>打卡记录、身体数据和设置，全部存在本机。</p></div>
    <div class="stat3">
      <div class="st"><b>${streak()}</b><span>连续打卡</span></div>
      <div class="st"><b>${store.logs.length}</b><span>累计次数</span></div>
      <div class="st"><b>${totalMin}</b><span>累计分钟</span></div>
    </div>

    <h2 class="sec-title">最近七天</h2>
    <div class="panel week">
      ${wk.map((d) => `<div class="wd"><i style="height:${Math.max(3, (d.min / maxMin) * 100)}%" class="${d.min ? "on" : ""}"></i><small>${d.lbl}</small><em>${d.min || ""}</em></div>`).join("")}
    </div>

    <h2 class="sec-title">${y} 年 ${mo + 1} 月</h2>
    <div class="panel cal">
      <div class="calhead">${["日", "一", "二", "三", "四", "五", "六"].map((x) => `<span>${x}</span>`).join("")}</div>
      <div class="calgrid">${cells
        .map((dd) => {
          if (!dd) return `<i class="blank"></i>`;
          const k = `${y}-${pad2(mo + 1)}-${pad2(dd)}`;
          const m = minutesOn(k);
          const lv = m === 0 ? 0 : m < 20 ? 1 : m < 40 ? 2 : m < 60 ? 3 : 4;
          return `<i class="d l${lv} ${k === dkey() ? "today" : ""}" title="${k}：${m} 分钟">${dd}</i>`;
        })
        .join("")}</div>
      <div class="callegend"><span>少</span><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i><span>多</span></div>
    </div>

    <h2 class="sec-title">手动打卡 <small>没按计划练也能记一笔</small></h2>
    <div class="panel">
      <form class="logform" id="logForm">
        <input class="input" id="lName" placeholder="内容，例如：跑步 5 公里 / 自己练的腿" required maxlength="40" />
        <input class="input" id="lMin" type="number" min="1" max="600" placeholder="分钟" required />
        <input class="input" id="lDate" type="date" value="${dkey()}" />
        <button class="btn primary" type="submit">打卡</button>
      </form>
    </div>

    <h2 class="sec-title">体重记录</h2>
    <div class="panel">
      ${store.weights.length > 1 ? `<div class="spark">${sparkline(store.weights.slice(0, 20).reverse())}</div>` : ""}
      <p class="prline">${lastW ? `最近：<b>${lastW.kg} ${store.settings.unit}</b><small>${h(lastW.d)}</small>` : '<span class="muted" style="font-size:14px">记下来才能看到趋势。体重一天内能波动 2 公斤，看一周平均更准。</span>'}</p>
      <form class="logform w2" id="wForm">
        <input class="input" id="wKg" type="number" min="20" max="400" step="0.1" placeholder="体重（${store.settings.unit}）" required />
        <button class="btn primary" type="submit">记一下</button>
      </form>
    </div>

    <h2 class="sec-title">训练记录 <small>${store.logs.length} 条</small></h2>
    <div class="panel">
      ${store.logs.length
        ? `<ul class="loglist">${store.logs.slice(0, 20).map((l, i) => `<li><div class="tx"><b>${h(l.name)}</b><span>${h(l.d)} · ${l.min} 分钟${l.items?.length ? ` · ${l.items.length} 个动作` : ""}</span>${l.note ? `<em>${h(l.note)}</em>` : ""}</div><button class="icon-btn del" data-i="${i}" aria-label="删除">${ICON.trash}</button></li>`).join("")}</ul>`
        : `<p class="muted" style="font-size:14px;margin:0">还没有记录。去「计划」挑一天开始，或者上面手动打一笔。</p>`}
    </div>

    ${Object.keys(store.prs).length ? `<h2 class="sec-title">动作最好成绩</h2><div class="panel"><ul class="prlist">${Object.entries(store.prs).map(([id, v]) => {
      const m = MOVE_MAP.get(id);
      return m ? `<li><a href="#move/${id}">${h(m.name)}</a><b>${v.kg ? v.kg + " " + store.settings.unit + " × " : ""}${v.reps}${m.hold ? "秒" : "次"}</b><small>${h(v.d)}</small></li>` : "";
    }).join("")}</ul></div>` : ""}
    ${syncPanelHTML()}

    <h2 class="sec-title">设置</h2>
    <div class="panel stack">
      <div class="set-row"><div class="lbl"><b>外观</b><span>跟随系统，或者固定</span></div>
        <div class="seg" id="themeSeg">${[["system", "跟随系统"], ["light", "浅色"], ["dark", "深色"]].map(([v, n]) => `<button data-t="${v}" aria-pressed="${store.settings.theme === v}">${n}</button>`).join("")}</div></div>
      <div class="set-row"><div class="lbl"><b>重量单位</b><span>只影响显示</span></div>
        <div class="seg" id="unitSeg">${[["kg", "公斤"], ["lb", "磅"]].map(([v, n]) => `<button data-u="${v}" aria-pressed="${store.settings.unit === v}">${n}</button>`).join("")}</div></div>
      <div class="set-row"><div class="lbl"><b>提示音</b><span>计时结束时响一下</span></div>
        <button class="switch" id="soundBtn" role="switch" aria-checked="${store.settings.sound}"><i></i></button></div>
      <div class="set-row"><div class="lbl"><b>默认组间休息</b><span>勾选一组后自动开始</span></div>
        <div class="stepper"><button id="rm">${ICON.minus}</button><b>${store.settings.rest}s</b><button id="rp">${ICON.plus}</button></div></div>
      <div class="set-row"><div class="lbl"><b>备份</b><span>${Sync.account() ? "已开启同步，WebDAV 上也有一份；导入会替换所有设备上的数据" : "导出成 JSON，换设备时导入"}</span></div>
        <div style="display:flex;gap:8px"><button class="btn ghost sm" id="expBtn">导出</button><button class="btn ghost sm" id="impBtn">导入</button><input type="file" id="impFile" accept="application/json" hidden /></div></div>
      <div class="set-row"><div class="lbl"><b>持久化存储</b><span id="persistState">检查中…</span></div>
        <button class="btn ghost sm" id="persistBtn" hidden>申请</button></div>
      <div class="set-row"><div class="lbl"><b>清空数据</b><span>打卡、体重、成绩、收藏都会删除${Sync.account() ? "；已开启同步，其他设备也会清空" : ""}</span></div>
        <button class="btn danger sm" id="clrBtn">清空</button></div>
    </div>

    <h2 class="sec-title">关于</h2>
    <div class="panel about">
      <p>练起来是一个纯前端的健身手册：${MOVES.length} 个动作（带会动的图示）、${GEAR.length} 类健身房器械讲解、${CARDS.length} 张知识卡片、${PLANS.length} 套训练计划，加上打卡、计时器和体重记录。</p>
      <p>动作图示是用正向运动学实时算出来的矢量小人，不是图片，所以整个项目只有几百 KB，装到手机上能离线用。</p>
      <p class="warn-note">内容用于自学参考，不能代替医生、物理治疗师或教练的专业判断。有心脏、血压、关节问题或处于孕期、术后恢复期，请先咨询医生再开始训练。训练中出现关节尖锐疼痛、头晕或胸闷，立刻停止。</p>
      <p class="muted">版本 ${APP_VERSION} · 数据保存在本机浏览器${Sync.account() ? "，并同步到你自己的 WebDAV" : "，可在上方开启 WebDAV 多设备同步"}</p>
    </div>
  </section>`;

  $("#logForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("#lName").value.trim(),
      min = parseInt($("#lMin").value, 10);
    if (!name || !min) return;
    store.logs.unshift({ d: $("#lDate").value || dkey(), name, min, items: [], note: "" });
    store.logs.sort((a, b) => (a.d < b.d ? 1 : -1));
    save();
    renderMe();
    toast("打卡成功");
  });
  $("#wForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const kg = parseFloat($("#wKg").value);
    if (!kg) return;
    store.weights = store.weights.filter((w) => w.d !== dkey());
    store.weights.unshift({ d: dkey(), kg });
    store.weights = store.weights.slice(0, 200);
    save();
    renderMe();
    toast("记下了");
  });
  $$(".loglist .del").forEach((b) =>
    b.addEventListener("click", () => {
      store.logs.splice(+b.dataset.i, 1);
      save();
      renderMe();
    })
  );
  $$("#themeSeg button").forEach((b) =>
    b.addEventListener("click", () => {
      store.settings.theme = b.dataset.t;
      save();
      applyTheme();
      renderMe();
    })
  );
  $$("#unitSeg button").forEach((b) =>
    b.addEventListener("click", () => {
      store.settings.unit = b.dataset.u;
      save();
      renderMe();
    })
  );
  $("#soundBtn").addEventListener("click", (e) => {
    const on = e.currentTarget.getAttribute("aria-checked") !== "true";
    e.currentTarget.setAttribute("aria-checked", on);
    store.settings.sound = on;
    save();
    if (on) Beep.go();
  });
  $("#rm").addEventListener("click", () => {
    store.settings.rest = clamp(store.settings.rest - 15, 15, 600);
    save();
    renderMe();
  });
  $("#rp").addEventListener("click", () => {
    store.settings.rest = clamp(store.settings.rest + 15, 15, 600);
    save();
    renderMe();
  });
  $("#expBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(store, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `lianti-${dkey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $("#impBtn").addEventListener("click", () => $("#impFile").click());
  $("#impFile").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      SYNC.reset(); // 导入 = 用备份替换；开启同步时其他设备也会被替换
      Object.keys(DEFAULTS()).forEach((k) => {
        if (d[k] !== undefined) store[k] = k === "settings" ? { ...store.settings, ...d[k] } : d[k];
      });
      save();
      applyTheme();
      renderMe();
      toast("导入完成");
    } catch {
      toast("文件读不出来，可能不是导出的 JSON");
    }
  });
  $("#clrBtn").addEventListener("click", () => {
    const syncWarn = Sync.account() ? "\n已开启同步，其他设备上的记录也会被清空。" : "";
    if (!confirm(`确定清空所有记录吗？这个操作不能撤销。${syncWarn}`)) return;
    SYNC.reset();
    const d = DEFAULTS();
    Object.keys(d).forEach((k) => (store[k] = d[k]));
    save();
    applyTheme();
    renderMe();
    toast("已清空");
  });
  bindSyncUI(renderMe);
}

function sparkline(pts) {
  if (pts.length < 2) return "";
  const W = 300,
    H = 70,
    P = 6;
  const ks = pts.map((p) => p.kg);
  const lo = Math.min(...ks) - 0.4,
    hi = Math.max(...ks) + 0.4;
  const x = (i) => P + (i / (pts.length - 1)) * (W - P * 2);
  const y = (v) => H - P - ((v - lo) / (hi - lo || 1)) * (H - P * 2);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.kg).toFixed(1)}`).join(" ");
  return `<svg viewBox="0 0 ${W} ${H}" class="spk" role="img" aria-label="体重趋势">
    <path d="${d}" class="spk-l"/>${pts.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.kg).toFixed(1)}" r="2.6" class="spk-d"/>`).join("")}
    <text x="${W - 4}" y="12" class="spk-t" text-anchor="end">${hi.toFixed(1)}</text>
    <text x="${W - 4}" y="${H - 2}" class="spk-t" text-anchor="end">${lo.toFixed(1)}</text></svg>`;
}

/* ============ 多设备同步（WebDAV）+ 持久化存储 ============ */
const SYNC_DIR_HINT = "https://dav.example.com/lianti/";
const SYNC_REFRESH = new Set(["home", "me", "learn", "topic", "moves"]); // 这些页面收到其他设备的数据后自动刷新

function syncPanelHTML() {
  const a = Sync.account();
  if (!a) {
    return `<h2 class="sec-title">多设备同步 <small>WebDAV</small></h2>
    <div class="panel">
      <p class="muted sync-tip">填上你自己的 WebDAV，手机和电脑之间自动同步数据。每台设备填一次，账号只保存在这台设备上。</p>
      <form id="syncForm" class="sync-form">
        <label class="field wide"><span>WebDAV 文件夹地址</span><input class="input" id="dUrl" type="url" inputmode="url" autocomplete="url" autocapitalize="off" spellcheck="false" placeholder="${SYNC_DIR_HINT}" required /></label>
        <label class="field"><span>用户名</span><input class="input" id="dUser" autocomplete="username" autocapitalize="off" spellcheck="false" required /></label>
        <label class="field"><span>密码</span><input class="input" id="dPass" type="password" autocomplete="current-password" required /></label>
        <div class="wide"><button class="btn primary sm" id="dLogin">连接并同步</button></div>
      </form>
      <p class="muted sync-tip" style="margin:12px 0 0">需要 HTTPS，并且服务器允许本网站跨域访问（CORS），配置方法见 README。建议用专门的同步账号。</p>
    </div>`;
  }
  return `<h2 class="sec-title">多设备同步 <small>WebDAV</small></h2>
  <div class="panel stack">
    <div class="set-row"><div class="lbl"><b>${h(a.user)}</b><span class="sync-info">${h(a.url)}</span></div></div>
    <div class="set-row"><div class="lbl"><b>状态</b><span class="sync-state" id="syncState"></span></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary sm" id="dNow">立即同步</button><button class="btn ghost sm" id="dOut">退出登录</button></div></div>
  </div>`;
}

let syncLoggingIn = false;
function bindSyncUI(rerender) {
  const drawPersist = (on) => {
    const el = $("#persistState"), btn = $("#persistBtn");
    if (!el) return;
    if (on === null) { el.textContent = "这个浏览器不支持"; btn.hidden = true; return; }
    el.textContent = on ? "✓ 已开启，浏览器空间不足时也不会自动清除本应用数据" : "未开启，浏览器空间紧张时可能清掉数据";
    btn.hidden = !!on;
  };
  Sync.persisted().then(drawPersist);
  $("#persistBtn")?.addEventListener("click", async () => {
    const ok = await Sync.requestPersist();
    drawPersist(ok);
    if (!ok) toast("浏览器暂未批准，常用一段时间或装到桌面后更容易获批");
  });
  $("#syncForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#dLogin");
    btn.disabled = true;
    btn.textContent = "连接中…";
    syncLoggingIn = true;
    try {
      await Sync.login($("#dUrl").value, $("#dUser").value.trim(), $("#dPass").value);
      toast("已连接，同步完成");
      rerender();
    } catch (err) {
      toast(err.message || "连接失败");
      btn.disabled = false;
      btn.textContent = "连接并同步";
    } finally {
      syncLoggingIn = false;
    }
  });
  $("#dNow")?.addEventListener("click", () => Sync.syncNow().then(() => toast("同步完成")).catch((err) => toast(err.message)));
  $("#dOut")?.addEventListener("click", () => {
    if (!confirm("退出后这台设备不再同步，本机已有的数据会保留。确定退出？")) return;
    Sync.logout();
    toast("已退出同步");
    rerender();
  });
  drawSyncState();
}

function syncTime(t) {
  const d = new Date(t);
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return d.toDateString() === new Date().toDateString() ? hm : `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
}
function syncStateText() {
  const st = Sync.status(), a = Sync.account();
  if (st.state === "syncing") return ["", "同步中…"];
  if (st.state === "error") return ["error", st.msg || "同步失败"];
  if (st.state === "offline") return ["offline", st.msg || "离线"];
  if (!a || !a.lastSync) return ["", "还没有同步过"];
  return ["ok", `上次同步 ${syncTime(a.lastSync)}${a.dirty ? "，有修改等待上传" : ""}`];
}
const syncBtn = $("#syncBtn");
function drawSyncState() {
  const st = Sync.status();
  const [cls, txt] = syncStateText();
  syncBtn.hidden = st.state === "off";
  syncBtn.dataset.state = st.state;
  syncBtn.title = txt;
  syncBtn.setAttribute("aria-label", `立即同步（${txt}）`);
  const el = $("#syncState");
  if (el) { el.className = `sync-state ${cls}`; el.textContent = txt; }
}
syncBtn.addEventListener("click", () => {
  if (Sync.status().state === "error" && SYNC_REFRESH.has(route.name)) go("me");
  Sync.syncNow().then(() => toast("同步完成")).catch((err) => toast(err.message));
});
Sync.on("status", drawSyncState);
// 其他设备的数据合并进来后刷新当前页面；计时、训练、播放中的页面不刷新（下次进入自然是新数据）
Sync.on("applied", () => {
  if (syncLoggingIn || !SYNC_REFRESH.has(route.name)) return;
  const a = document.activeElement;
  const redraw = () => SYNC_REFRESH.has(route.name) && onRoute();
  if (a && main.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) {
    a.addEventListener("blur", redraw, { once: true });
    return;
  }
  const y = scrollY;
  redraw();
  scrollTo({ top: y });
});

/* ============ 启动 ============ */
onRoute();
drawSyncState();
Sync.init();             // 已登录时在后台同步，不阻塞首屏
Sync.requestPersist();   // 申请持久化存储，减少数据被浏览器自动清理的可能
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
