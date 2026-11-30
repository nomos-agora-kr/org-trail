/* 연대체 흐름 애니메이션
   - 연도가 흐르면 화면이 오른쪽으로 넘어간다(현재 연도가 오른쪽 기준선)
   - 단체는 처음 확인된 해에 아래 '단체 영역'에 나타난다(같은 최상위 조직끼리 붙어 있음)
   - 연대체가 발족한 해에 참여 단체가 연대체 원으로 모이고(여러 연대체에 동시에 있으면 복제), 연대체가 끝나면 다시 흩어진다
   - 끝난 연대체는 흐린 테두리로 남아 지나간 자리를 보여준다 */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const cv = $('cf-canvas'); if (!cv) return;
  const ctx = cv.getContext('2d');
  const REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const T0 = 2006, T1 = 2026.6;
  let D = null, W = 0, H = 0, DPR = 1, topH = 0, bandY = 0, YW = 0, NOW = 0;
  let t = T0, playing = false, speed = 1, last = 0, hover = null, sel = null, started = false;
  const col = {};
  const readColors = () => { const s = getComputedStyle(document.body); ['--accent', '--mute', '--text', '--line', '--panel', '--strong'].forEach((k) => { col[k] = s.getPropertyValue(k).trim() || '#ccc'; }); col.b = '#7fa7d9'; };
  const X = (y) => NOW + (y - t) * YW;           // 연도 → 화면 x
  let home = [], appear = [], C = [], inst = new Map(), memberOf = [], cols = [], dot = 2.2;
  const YA = 2006, YB = 2026;

  function layout() {
    const box = cv.parentElement.getBoundingClientRect();
    DPR = window.devicePixelRatio || 1; W = box.width; H = W < 640 ? 640 : 590;
    cv.width = W * DPR; cv.height = H * DPR; cv.style.height = H + 'px'; ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const mob = W < 640;
    YW = W / (mob ? 3.2 : 5.2); NOW = W * (mob ? 0.66 : 0.72);
    const bandH = mob ? 230 : 175; bandY = H - bandH - 8; topH = bandY - 14;
    // 단체 영역: 처음 기록된 해별 칸(모든 연도가 항상 보임). 칸 안에서는 같은 최상위 조직끼리 이웃
    const yc = (y) => Math.max(YA, Math.min(YB, y)), cnt = {};
    for (let y = YA; y <= YB; y++) cnt[y] = [];
    D.orgs.forEach((o, k) => cnt[yc(appear[k])].push(k));
    const MINW = mob ? 6 : 10, AW = W - 16;
    let gap = 6;
    for (; gap > 1.6; gap -= 0.05) {
      const rows = Math.max(1, Math.floor((bandH - 16) / gap));
      const need = Object.values(cnt).reduce((a, l) => a + (l.length ? Math.ceil(l.length / rows) * gap + 4 : MINW), 0);
      if (need <= AW) break;
    }
    const rows = Math.max(1, Math.floor((bandH - 16) / gap));
    const used = Object.values(cnt).reduce((a, l) => a + (l.length ? Math.ceil(l.length / rows) * gap + 4 : MINW), 0);
    const extra = (AW - used) / (YB - YA + 1);
    let x = 8; home = new Array(D.orgs.length); cols = [];
    for (let y = YA; y <= YB; y++) {
      const l = cnt[y], w = (l.length ? Math.ceil(l.length / rows) * gap + 4 : MINW) + extra;
      const x0 = x + (w - Math.ceil(l.length / rows) * gap) / 2;
      l.forEach((k, n) => { home[k] = [x0 + Math.floor(n / rows) * gap + gap / 2, bandY + 14 + (n % rows) * gap + gap / 2]; });
      cols.push([y, x, w, l.length]); x += w;
    }
    dot = Math.max(1.4, Math.min(2.4, gap * 0.62));
    const S = mob ? 2.5 : 3.0;  // 연대체 원 안 점 간격
    // 큰 연대체부터 발족 연도 자리에 놓고, 겹치면 위아래 → 오른쪽 순으로 비켜 놓는다(이름표 자리 포함)
    C.forEach((c) => { c.r = S * Math.sqrt(c.m.length) + 8; });
    C.forEach((c) => { c.wx = null; });
    const placed = [], LAB = 30;
    C.slice().sort((a, b) => a.s - b.s || b.r - a.r).forEach((c) => {
      const x0 = (c.s + 0.5) * YW, ys = [], top = c.r + LAB + 4, bot = topH - c.r - 4, mid = Math.max(top, Math.min(bot, topH / 2));
      for (let dy = 0; dy <= topH; dy += 8) { if (mid - dy >= top) ys.push(mid - dy); if (dy && mid + dy <= bot) ys.push(mid + dy); }
      if (!ys.length) ys.push(mid);
      ctx.font = '600 12px system-ui, sans-serif';
      const lw = Math.max(ctx.measureText(c.n.length > 20 ? c.n.slice(0, 19) + '…' : c.n).width, 70) / 2 + 4;
      const rects = (x, y) => [[x - c.r, y - c.r, x + c.r, y + c.r], [x - lw, y - c.r - LAB, x + lw, y - c.r]];
      const ok = (x, y) => { const R = rects(x, y); return placed.every((o) => o.rc.every((a) => R.every((b) => a[2] + 6 < b[0] || b[2] + 6 < a[0] || a[3] + 4 < b[1] || b[3] + 4 < a[1]))); };
      outer: for (let dx = 0; dx < YW * 6; dx += 6) for (const y of ys) { if (ok(x0 + dx, y)) { c.wx = x0 + dx; c.y = y; break outer; } }
      if (c.wx == null) { c.wx = x0; c.y = mid; }
      c.rc = rects(c.wx, c.y); placed.push(c);
    });
    // 원 안 단체 자리: 해바라기 배치(같은 최상위 조직끼리 이웃)
    C.forEach((c) => { c.slots = c.m.map((_, k) => { const a = k * 2.39996, rr = S * Math.sqrt(k + 0.5); return [Math.cos(a) * rr, Math.sin(a) * rr]; }); });
    inst.forEach((arr) => arr.forEach((p) => { p.settled = false; }));
  }
  const cx = (c) => NOW + c.wx - t * YW;
  const active = (c) => t >= c.s && t < c.e;
  function want(i) {  // 단체 i가 지금 있어야 할 자리들: 단체 영역의 제자리(항상) + 활동 중인 연대체(복제)
    if (t < appear[i]) return [];
    return ['h'].concat(memberOf[i].filter((k) => active(C[k[0]])).map((k) => 'c' + k[0] + ':' + k[1]));
  }
  function target(key, i) {
    if (key === 'h') return home[i];
    const [ci, si] = key.slice(1).split(':').map(Number), c = C[ci], g = Math.min(1, (t - c.s) / 0.25);
    const s = c.slots[si]; return [cx(c) + s[0] * g, c.y + s[1] * g];
  }
  const ease = (u) => (u >= 1 ? 1 : 1 - Math.pow(1 - u, 3));
  const DUR = 0.9;  // 이동 시간(초)
  function step(dt) {
    for (let i = 0; i < D.orgs.length; i++) {
      const w = want(i); let arr = inst.get(i);
      if (!w.length) { if (arr) inst.delete(i); continue; }
      if (!arr) { const h = home[i]; arr = [{ k: w[0], fx: h[0], fy: h[1], u: w[0] === 'h' ? 1 : 0, a: 0, leave: false }]; inst.set(i, arr); }
      // 새로 들어갈 자리: 지금 보이는 점 위치에서 복제되어 출발
      w.forEach((key) => { if (!arr.some((p) => p.k === key && !p.leave)) { const f = arr.find((p) => p.k === 'h' && !p.leave) || arr[0]; arr.push({ k: key, fx: f.x ?? f.fx, fy: f.y ?? f.fy, u: 0, a: f.a, leave: false }); } });
      arr.forEach((p) => { if (!p.leave && !w.includes(p.k)) { p.leave = true; p.fx = p.x ?? p.fx; p.fy = p.y ?? p.fy; p.u = 0; } });
      const keep = arr.find((p) => p.k === 'h' && !p.leave) || arr.find((p) => !p.leave);
      for (const p of arr) {
        p.u = REDUCED ? 1 : Math.min(1, p.u + dt / DUR);
        const tg = p.leave ? target(keep.k, i) : target(p.k, i), e = ease(p.u);
        p.x = p.fx + (tg[0] - p.fx) * e; p.y = p.fy + (tg[1] - p.fy) * e;   // 목표가 움직여도 도착하면 정확히 겹침
        p.a = p.leave ? (p.u >= 1 ? 0 : p.a) : Math.min(1, p.a + dt * 3);
      }
      inst.set(i, arr.filter((p) => !(p.leave && p.a <= 0)));
    }
  }
  // 누적 출현 사건 수 → 밝기(1회: 흐림, 많을수록 밝음)
  const seen = (i) => { const l = D.orgs[i][4] || []; let n = 0; for (const y of l) if (y <= t) n++; return n; };
  function draw() {
    ctx.clearRect(0, 0, W, H);
    // 연도 눈금
    ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center';
    for (let y = Math.floor(t - NOW / YW) - 1; y <= Math.ceil(t + (W - NOW) / YW) + 1; y++) {
      const x = X(y); if (x < -40 || x > W + 40) continue;
      ctx.strokeStyle = col['--line']; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.moveTo(x, 18); ctx.lineTo(x, topH); ctx.stroke();
      ctx.globalAlpha = 1; ctx.fillStyle = col['--mute']; ctx.fillText(String(y), x + YW / 2, 13);
    }
    ctx.strokeStyle = col['--accent']; ctx.globalAlpha = 0.6; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(NOW, 18); ctx.lineTo(NOW, H); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    // 계보(개명·후신) 연결선
    D.lin.forEach(([a, b]) => { const A = C.find((c) => c.n === a), B = C.find((c) => c.n === b); if (!A || !B || t < B.s) return;
      ctx.strokeStyle = col['--mute']; ctx.globalAlpha = 0.6; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(cx(A) + A.r, A.y); ctx.lineTo(cx(B) - B.r, B.y); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; });
    // 연대체 원(활동 중) / 지나간 연대체(흐린 테두리)
    C.forEach((c) => {
      if (t < c.s) return; const x = cx(c); if (x < -c.r - 200 || x > W + c.r + 200) return;
      const on = active(c), g = on ? Math.min(1, (t - c.s) / 0.25) : 1, r = c.r * g;
      ctx.beginPath(); ctx.arc(x, c.y, Math.max(1, r), 0, Math.PI * 2);
      const hue = c.sec === 'b' ? col.b : col['--accent'];
      if (on) { ctx.fillStyle = hue; ctx.globalAlpha = 0.10; ctx.fill(); ctx.globalAlpha = 1; }
      ctx.strokeStyle = hue; ctx.globalAlpha = on ? 0.9 : 0.28; ctx.lineWidth = sel === c ? 2.5 : 1.2; ctx.stroke(); ctx.lineWidth = 1; ctx.globalAlpha = 1;
      ctx.fillStyle = on ? col['--strong'] : col['--mute']; ctx.globalAlpha = on ? 1 : 0.6; ctx.font = `${on ? 600 : 400} 12px system-ui, sans-serif`;
      const nm = c.n.length > 20 ? c.n.slice(0, 19) + '…' : c.n;
      ctx.fillText(nm, x, c.y - c.r - 16); ctx.font = '11px system-ui, sans-serif'; ctx.fillText(`${c.i} · ${c.m.length.toLocaleString('ko-KR')}곳`, x, c.y - c.r - 3); ctx.globalAlpha = 1;
    });
    // 단체 점
    let nHome = 0, nIn = 0;
    const hi = hover != null ? hover : -1;
    inst.forEach((arr, i) => arr.forEach((p) => {
      if (p.k === 'h' && !p.leave) nHome++; else if (!p.leave) nIn++;
      const n = seen(i), atHome = p.k === 'h' && !p.leave;
      ctx.globalAlpha = p.a * (atHome ? [0.28, 0.28, 0.55, 0.8, 1][Math.min(4, n)] : 0.95);
      ctx.fillStyle = i === hi ? col['--strong'] : atHome ? (n >= 4 ? col['--strong'] : n >= 2 ? col['--accent'] : col['--mute']) : (D.orgs[i][3] === 'b' ? col.b : col['--accent']);
      const s = i === hi ? dot + 2 : atHome ? dot : 2.2; ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    }));
    ctx.globalAlpha = 1;
    ctx.fillStyle = col['--mute']; ctx.textAlign = 'left'; ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(W < 640 ? '단체 영역 · 처음 기록된 해별 · 자주 나올수록 밝음' : '단체 영역 · 처음 기록된 해별로 쌓임 · 여러 사건에 나타날수록 밝아짐', 8, bandY - 4);
    ctx.textAlign = 'center'; ctx.font = '10px system-ui, sans-serif';
    cols.forEach(([y, x0, w, n]) => { const cur = Math.floor(t) === y;
      if (cur) { ctx.fillStyle = col['--accent']; ctx.globalAlpha = 0.08; ctx.fillRect(x0, bandY + 2, w, H - bandY - 4); ctx.globalAlpha = 1; }
      if (w >= 22 || cur) { ctx.fillStyle = cur ? col['--accent'] : col['--mute']; ctx.fillText((y === YA ? '~' : '') + String(y).slice(2), x0 + w / 2, bandY + 11); } });
    ctx.textAlign = 'left';
    $('cf-year').textContent = Math.floor(t) + '년';
    $('cf-stat').textContent = `기록에 나타난 단체 ${inst.size.toLocaleString('ko-KR')}곳 · 지금 연대체 안 ${nIn.toLocaleString('ko-KR')}곳(여러 연대체에 있으면 각각 셈)`;
    if (hover != null) { const p = (inst.get(hover) || [])[0]; if (p) { const o = D.orgs[hover], r = D.roots[o[2]];
      const tip = o[0] + (r !== o[0] ? ` (${r})` : ''); ctx.font = '12px system-ui, sans-serif'; const w = ctx.measureText(tip).width + 12;
      const tx = Math.min(W - w - 4, Math.max(4, p.x + 8)), ty = Math.max(4, p.y - 26);
      ctx.fillStyle = col['--panel']; ctx.globalAlpha = 0.95; ctx.fillRect(tx, ty, w, 20); ctx.globalAlpha = 1; ctx.strokeStyle = col['--line']; ctx.strokeRect(tx, ty, w, 20);
      ctx.fillStyle = col['--text']; ctx.fillText(tip, tx + 6, ty + 14); } }
  }
  function loop(ts) {
    const dt = Math.min(0.05, (ts - (last || ts)) / 1000); last = ts;
    if (playing) { const quiet = !C.some((c) => (active(c) || (c.s > t && c.s - t < 0.7))); t = Math.min(T1, t + dt * 0.42 * speed * (quiet ? 3 : 1)); $('cf-range').value = t; if (t >= T1) setPlay(false); }
    step(dt || 0.016); draw();
    requestAnimationFrame(loop);
  }
  function setPlay(v) { playing = v; $('cf-play').textContent = v ? '❚❚ 멈춤' : (t >= T1 ? '↺ 처음부터' : '▶ 재생'); $('cf-play').setAttribute('aria-pressed', String(v)); }
  function info(c) {
    sel = c; const box = $('cf-info'); if (!c) { box.hidden = true; return; }
    const m = new Set(c.m), prev = C.filter((o) => o !== c && o.s < c.s).map((o) => [o, o.m.filter((k) => m.has(k)).length]).sort((a, b) => b[1] - a[1])[0];
    const roots = new Set(c.m.map((k) => D.orgs[k][2])).size;
    box.hidden = false;
    box.innerHTML = `<b>${c.n}</b> · ${c.i} · ${c.s}년 · 참여 단체 ${c.m.length.toLocaleString('ko-KR')}곳 (최상위 조직 기준 ${roots.toLocaleString('ko-KR')}곳)` +
      (prev && prev[1] ? ` · 이전 연대체 중 겹침이 가장 큰 곳: ${prev[0].n}(${prev[0].s}) ${prev[1].toLocaleString('ko-KR')}곳` : '');
  }
  function hit(e) {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bd = 49;
    inst.forEach((arr, i) => arr.forEach((p) => { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd && !p.leave) { bd = d; best = i; } }));
    const c = C.find((o) => t >= o.s && (x - cx(o)) ** 2 + (y - o.y) ** 2 <= o.r ** 2);
    return { org: best, coal: c, d: bd };
  }
  function init() {
    readColors();
    appear = D.orgs.map((o) => o[1]);
    C = D.coals.map(([n, i, sec, s, e, m]) => ({ n, i, sec, s, e, m }));
    memberOf = D.orgs.map(() => []);
    C.forEach((c, ci) => c.m.forEach((k, si) => memberOf[k].push([ci, si])));
    C.forEach((c, ci) => c.m.forEach((k) => { appear[k] = Math.min(appear[k], c.s); }));
    layout();
    $('cf-range').min = T0; $('cf-range').max = T1;
    $('cf-play').addEventListener('click', () => { if (t >= T1) { t = T0; inst.clear(); } setPlay(!playing); });
    $('cf-range').addEventListener('input', (e) => { t = +e.target.value; setPlay(false); });
    $('cf-speed').addEventListener('change', (e) => { speed = +e.target.value; });
    cv.addEventListener('mousemove', (e) => { const h = hit(e); hover = h.org; cv.style.cursor = h.org != null || h.coal ? 'pointer' : 'default'; });
    cv.addEventListener('mouseleave', () => { hover = null; });
    cv.addEventListener('click', (e) => { const h = hit(e); if (h.org != null && (!h.coal || h.d < 6) && window.OT_openOrg) window.OT_openOrg(D.orgs[h.org][0]); else info(h.coal || null); });
    let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(layout, 150); });
    new MutationObserver(readColors).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    requestAnimationFrame(loop);
    if (!REDUCED) setPlay(true); else { t = 2016.5; $('cf-range').value = t; }
  }
  // 화면에 처음 보일 때 데이터를 불러와 재생
  const io = new IntersectionObserver((es) => { if (started || !es.some((x) => x.isIntersecting)) return; started = true; io.disconnect();
    fetch('data/coalition_flow.json').then((r) => r.json()).then((d) => { D = d; init(); }); }, { threshold: 0.25 });
  io.observe(cv);
})();
