/* ============================================================
   练起来 · 动作图示引擎
   用正向运动学画一个侧面小人：姿态只需要给出各关节的绝对角度，
   位置由程序算出来（默认把最低点贴到地面），所以同一套数据可以
   在两个姿态之间插值，变成会动的动作示意图。

   角度：度数，0 = 朝右，90 = 朝上，180 = 朝左，-90 = 朝下
   姿态字段：t 躯干 / a 上臂 / f 前臂 / th 大腿 / s 小腿 / ft 脚
             带 2 的是远侧肢体（a2 f2 th2 s2 ft2），不写就跟近侧一样
   ============================================================ */

const VB = { w: 260, h: 180, ground: 158 };
const SEG = { torso: 48, arm: 27, fore: 25, thigh: 34, shin: 32, foot: 13, neck: 16, head: 11 };
const NS = "http://www.w3.org/2000/svg";
const D2R = Math.PI / 180;
const mk = (n, a = {}) => {
  const e = document.createElementNS(NS, n);
  for (const k in a) e.setAttribute(k, a[k]);
  return e;
};
const step = (x, y, len, ang) => [x + len * Math.cos(ang * D2R), y - len * Math.sin(ang * D2R)];

/* 解算关节坐标（先以髋为原点，再整体平移） */
function solve(p, opt = {}) {
  const k = opt.scale || 1;
  const L = {};
  for (const key in SEG) L[key] = SEG[key] * k;
  const g = (name, fb) => (p[name] === undefined ? fb : p[name]);
  const hip = [0, 0];
  const sh = step(0, 0, L.torso, p.t);
  const hd = step(sh[0], sh[1], L.neck + L.head * 0.35, g("hd", p.t));
  const el = step(sh[0], sh[1], L.arm, p.a);
  const wr = step(el[0], el[1], L.fore, p.f);
  const kn = step(0, 0, L.thigh, p.th);
  const an = step(kn[0], kn[1], L.shin, p.s);
  const to = step(an[0], an[1], L.foot, g("ft", 0));
  const el2 = step(sh[0], sh[1], L.arm, g("a2", p.a));
  const wr2 = step(el2[0], el2[1], L.fore, g("f2", p.f));
  const kn2 = step(0, 0, L.thigh, g("th2", p.th));
  const an2 = step(kn2[0], kn2[1], L.shin, g("s2", p.s));
  const to2 = step(an2[0], an2[1], L.foot, g("ft2", g("ft", 0)));
  const J = { hip, sh, hd, el, wr, kn, an, to, el2, wr2, kn2, an2, to2 };

  // 平移：默认把最低点放到地面并水平居中；fit:"wrist" 则把手腕钉在固定点
  let dx = 0,
    dy = 0;
  const xs = Object.values(J).map((q) => q[0]);
  const ys = Object.values(J).map((q) => q[1]);
  if (opt.fit === "wrist") {
    dx = (opt.wx ?? 132) - wr[0];
    dy = (opt.wy ?? 34) - wr[1];
  } else if (opt.fit === "joint") {
    dx = 130 - (Math.min(...xs) + Math.max(...xs)) / 2;
    dy = (opt.fy ?? VB.ground) - J[opt.fj || "an"][1];
  } else {
    dx = 130 - (Math.min(...xs) + Math.max(...xs)) / 2;
    dy = VB.ground - Math.max(...ys) - 5;
  }
  dx += opt.dx || 0;
  dy += opt.dy || 0;
  const out = {};
  for (const key in J) out[key] = [J[key][0] + dx, J[key][1] + dy];
  out.r = L.head;
  return out;
}

/* 道具：返回 [{tag, attrs}]，每帧按关节位置重算 */
function propShapes(props, J, theme) {
  const out = [];
  const G = VB.ground;
  const at = (n) => J[n] || J.wr;
  (props || []).forEach((p) => {
    if (p.k === "mat") out.push({ tag: "rect", a: { x: 24, y: G - 5, width: 212, height: 9, rx: 4, class: "pp-soft" } });
    else if (p.k === "bench") {
      const a = at(p.at?.[0] || "sh"),
        b = at(p.at?.[1] || "hip");
      const y = Math.max(a[1], b[1]) + 11;
      const x0 = Math.min(a[0], b[0]) - 26,
        x1 = Math.max(a[0], b[0]) + 26;
      out.push({ tag: "rect", a: { x: x0, y, width: x1 - x0, height: 9, rx: 4, class: "pp" } });
      out.push({ tag: "line", a: { x1: x0 + 10, y1: y + 9, x2: x0 + 10, y2: G, class: "pp-l" } });
      out.push({ tag: "line", a: { x1: x1 - 10, y1: y + 9, x2: x1 - 10, y2: G, class: "pp-l" } });
    } else if (p.k === "seat") {
      const a = at(p.at || "hip");
      out.push({ tag: "rect", a: { x: a[0] - 30, y: a[1] + 10, width: 58, height: 9, rx: 4, class: "pp" } });
      out.push({ tag: "line", a: { x1: a[0] - 2, y1: a[1] + 19, x2: a[0] - 2, y2: G, class: "pp-l" } });
    } else if (p.k === "box") {
      const a = at(p.at || "an");
      const y = p.y ?? a[1] + 7;
      out.push({ tag: "rect", a: { x: (p.x ?? a[0]) - 30, y, width: 62, height: Math.max(8, G - y), rx: 5, class: "pp" } });
    } else if (p.k === "wall") {
      const a = at(p.at || "sh");
      out.push({ tag: "line", a: { x1: a[0] - 15, y1: 16, x2: a[0] - 15, y2: G, class: "pp-w" } });
    } else if (p.k === "bar") {
      const a = at(p.at || "wr");
      out.push({ tag: "line", a: { x1: a[0], y1: a[1] - 23, x2: a[0], y2: a[1] + 23, class: "pp-bar" } });
      out.push({ tag: "ellipse", a: { cx: a[0], cy: a[1] - 20, rx: 5, ry: 10, class: "pp-pl" } });
      out.push({ tag: "ellipse", a: { cx: a[0], cy: a[1] + 20, rx: 5, ry: 10, class: "pp-pl" } });
    } else if (p.k === "db") {
      const a = at(p.at || "wr");
      out.push({ tag: "line", a: { x1: a[0], y1: a[1] - 11, x2: a[0], y2: a[1] + 11, class: "pp-bar" } });
      out.push({ tag: "rect", a: { x: a[0] - 5.5, y: a[1] - 17, width: 11, height: 8, rx: 3, class: "pp-pl" } });
      out.push({ tag: "rect", a: { x: a[0] - 5.5, y: a[1] + 9, width: 11, height: 8, rx: 3, class: "pp-pl" } });
    } else if (p.k === "kb") {
      const a = at(p.at || "wr");
      out.push({ tag: "circle", a: { cx: a[0], cy: a[1] + 11, r: 10, class: "pp-pl" } });
      out.push({ tag: "path", a: { d: `M${a[0] - 7} ${a[1] + 4}q0-12 7-12t7 12`, class: "pp-bar" } });
    } else if (p.k === "pullbar") {
      const a = at(p.at || "wr");
      out.push({ tag: "line", a: { x1: 26, y1: a[1], x2: 234, y2: a[1], class: "pp-bar" } });
      out.push({ tag: "line", a: { x1: 34, y1: a[1], x2: 34, y2: 14, class: "pp-l" } });
      out.push({ tag: "line", a: { x1: 226, y1: a[1], x2: 226, y2: 14, class: "pp-l" } });
    } else if (p.k === "cable") {
      const a = at(p.at || "wr");
      const tx = p.x ?? 240,
        ty = p.y ?? a[1];
      out.push({ tag: "line", a: { x1: a[0], y1: a[1], x2: tx, y2: ty, class: "pp-cable" } });
      out.push({ tag: "line", a: { x1: tx, y1: 16, x2: tx, y2: G, class: "pp-l" } });
    }
  });
  void theme;
  return out;
}

/* 一个会动的小人 */
function makeFigure(move, opt = {}) {
  const svg = mk("svg", { viewBox: `0 0 ${VB.w} ${VB.h}`, class: "fig", role: "img", "aria-label": (move.name || "") + " 动作示意" });
  const gProps = mk("g", { class: "fg-props" });
  const gFar = mk("g", { class: "fg-far" });
  const gBody = mk("g", { class: "fg-body" });
  const ground = mk("line", { x1: 14, y1: VB.ground + 4, x2: 246, y2: VB.ground + 4, class: "fg-ground" });
  svg.append(ground, gProps, gFar, gBody);

  const limb = (cls) => mk("line", { class: cls });
  const far = [limb("fg-limb far"), limb("fg-limb far"), limb("fg-limb far"), limb("fg-limb far"), limb("fg-limb far")];
  const torso = mk("line", { class: "fg-torso" });
  const head = mk("circle", { class: "fg-head" });
  const near = [limb("fg-limb"), limb("fg-limb"), limb("fg-limb"), limb("fg-limb"), limb("fg-foot")];
  gFar.append(...far);
  gBody.append(torso, ...near, head);

  const setLine = (el, a, b) => {
    el.setAttribute("x1", a[0].toFixed(1));
    el.setAttribute("y1", a[1].toFixed(1));
    el.setAttribute("x2", b[0].toFixed(1));
    el.setAttribute("y2", b[1].toFixed(1));
  };
  const fitOpt = { fit: move.fit, scale: move.scale, dx: move.dx, dy: move.dy, wx: move.wx, wy: move.wy };

  function draw(pose) {
    const J = solve(pose, fitOpt);
    setLine(far[0], J.sh, J.el2);
    setLine(far[1], J.el2, J.wr2);
    setLine(far[2], J.hip, J.kn2);
    setLine(far[3], J.kn2, J.an2);
    setLine(far[4], J.an2, J.to2);
    setLine(torso, J.hip, J.sh);
    setLine(near[0], J.sh, J.el);
    setLine(near[1], J.el, J.wr);
    setLine(near[2], J.hip, J.kn);
    setLine(near[3], J.kn, J.an);
    setLine(near[4], J.an, J.to);
    head.setAttribute("cx", J.hd[0].toFixed(1));
    head.setAttribute("cy", J.hd[1].toFixed(1));
    head.setAttribute("r", J.r.toFixed(1));
    gProps.textContent = "";
    propShapes(move.props, J, 0).forEach((s) => gProps.append(mk(s.tag, s.a)));
  }

  const A = move.poses[0],
    B = move.poses[1] || move.poses[0];
  const keys = [...new Set([...Object.keys(A), ...Object.keys(B)])];
  const lerp = (k) => {
    const o = {};
    keys.forEach((n) => {
      const a = A[n] ?? B[n],
        b = B[n] ?? A[n];
      o[n] = a + (b - a) * k;
    });
    return o;
  };
  draw(A);

  let raf = 0,
    t0 = 0,
    playing = false;
  const dur = (move.tempo || 2.6) * 1000;
  function loop(now) {
    if (!playing) return;
    if (!t0) t0 = now;
    const ph = ((now - t0) % (dur * 2)) / dur; // 0..2
    const k = ph <= 1 ? ph : 2 - ph;
    draw(lerp(0.5 - Math.cos(k * Math.PI) / 2));
    raf = requestAnimationFrame(loop);
  }
  const api = {
    el: svg,
    get playing() {
      return playing;
    },
    play() {
      if (playing || !move.poses[1]) return;
      playing = true;
      t0 = 0;
      raf = requestAnimationFrame(loop);
    },
    pause() {
      playing = false;
      cancelAnimationFrame(raf);
      draw(A);
    },
    toggle() {
      playing ? api.pause() : api.play();
    },
    show(i) {
      draw(i ? B : A);
    },
    destroy() {
      playing = false;
      cancelAnimationFrame(raf);
    },
  };
  if (opt.autoplay) api.play();
  return api;
}

/* 静态缩略图（返回 SVG 字符串，用于列表） */
function figureSVG(move, poseIndex = 1, cls = "fig") {
  const pose = move.poses[poseIndex] || move.poses[0];
  const J = solve(pose, { fit: move.fit, scale: move.scale, dx: move.dx, dy: move.dy, wx: move.wx, wy: move.wy });
  const ln = (a, b, c) => `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" class="${c}"/>`;
  const props = propShapes(move.props, J, 0)
    .map((s) => `<${s.tag} ${Object.entries(s.a).map(([k, v]) => `${k}="${v}"`).join(" ")}/>`)
    .join("");
  return `<svg viewBox="0 0 ${VB.w} ${VB.h}" class="${cls}" role="img" aria-label="${move.name} 动作示意">
    <line x1="14" y1="${VB.ground + 4}" x2="246" y2="${VB.ground + 4}" class="fg-ground"/>
    <g class="fg-props">${props}</g>
    <g class="fg-far">${ln(J.sh, J.el2, "fg-limb far")}${ln(J.el2, J.wr2, "fg-limb far")}${ln(J.hip, J.kn2, "fg-limb far")}${ln(J.kn2, J.an2, "fg-limb far")}${ln(J.an2, J.to2, "fg-limb far")}</g>
    <g class="fg-body">${ln(J.hip, J.sh, "fg-torso")}${ln(J.sh, J.el, "fg-limb")}${ln(J.el, J.wr, "fg-limb")}${ln(J.hip, J.kn, "fg-limb")}${ln(J.kn, J.an, "fg-limb")}${ln(J.an, J.to, "fg-foot")}
      <circle cx="${J.hd[0].toFixed(1)}" cy="${J.hd[1].toFixed(1)}" r="${J.r.toFixed(1)}" class="fg-head"/></g>
  </svg>`;
}
