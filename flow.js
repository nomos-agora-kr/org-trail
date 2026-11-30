/* 연대체 흐름 애니메이션
   - 연도가 흐르면 화면이 오른쪽으로 넘어간다(점선 = 현재 연도)
   - 아래 '단체 영역'은 전체 기간 누적 참여 사건 수로 3개 층(5개 이상 / 2~4개 / 1개), 층 안에서는 처음 기록된 해 순
   - 연대체 명단이 확인된 해에 참여 단체 점이 복제되어 원으로 모이고, 끝나면 제자리로 돌아온다
   - 원 안의 점: 이전 사건 이력이 있는 단체(강조색) / 이 사건에서 처음 기록된 단체(회색)
   - 명단이 큰 해는 천천히, 기록이 없는 해는 빠르게 지나간다 */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const cv = $('cf-canvas'); if (!cv) return;
  const ctx = cv.getContext('2d');
  const REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const T0 = 2006, T1 = 2026.6, NEWC = '#8d96a3';
  let D = null, W = 0, H = 0, DPR = 1, topH = 0, bandY = 0, YW = 0, NOW = 0, mob = false;
  let t = T0, playing = false, speed = 1, rate = 1, last = 0, hover = null, sel = null, started = false, focus = null, visible = true;
  const col = {};
  const readColors = () => { const s = getComputedStyle(document.body); ['--accent', '--mute', '--text', '--line', '--panel', '--strong'].forEach((k) => { col[k] = s.getPropertyValue(k).trim() || '#ccc'; }); };
  const X = (y) => NOW + (y - t) * YW;
  let home = [], appear = [], C = [], inst = new Map(), memberOf = [], tiers = [], dot = 2.2, S = 3;
  const total = (i) => (D.orgs[i][4] || []).length;

  function layout() {
    const box = cv.parentElement.getBoundingClientRect();
    DPR = window.devicePixelRatio || 1; W = box.width; mob = W < 640; H = mob ? 640 : 600;
    cv.width = W * DPR; cv.height = H * DPR; cv.style.height = H + 'px'; ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    YW = W / (mob ? 3.2 : 5.2); NOW = W * (mob ? 0.66 : 0.72);
    const bandH = mob ? 230 : 185; bandY = H - bandH - 8; topH = bandY - 14;
    // 단체 영역 3개 층: 같은 점 간격으로, 층 안은 처음 기록된 해 → 최상위 조직 순
    const LW = mob ? 44 : 64, AW = W - LW - 10, TG = 10;
    const groups = [[5, 99, '5개 이상'], [2, 4, '2~4개'], [1, 1, '1개']].map(([a, b, lab]) => ({ lab, l: D.orgs.map((_, k) => k).filter((k) => total(k) >= a && total(k) <= b).sort((p, q) => appear[p] - appear[q] || p - q) }));
    const MINT = mob ? 22 : 30;  // 층 최소 높이(라벨 2줄)
    const tierH = (n, g, per) => Math.max(MINT, Math.ceil(n / per) * g);
    let gap = 9;
    for (; gap > 1.5; gap -= 0.05) { const per = Math.floor(AW / gap); if (groups.reduce((s2, g) => s2 + tierH(g.l.length, gap, per) + TG, 0) <= bandH - 8) break; }
    const per = Math.floor(AW / gap); let y = bandY + 6; home = new Array(D.orgs.length); tiers = [];
    groups.forEach((g) => { const th = tierH(g.l.length, gap, per), rows = Math.ceil(g.l.length / per), oy = (th - rows * gap) / 2;
      g.l.forEach((k, n) => { home[k] = [LW + (n % per) * gap + gap / 2, y + oy + Math.floor(n / per) * gap + gap / 2]; });
      tiers.push([g.lab, y, th, g.l.length]); y += th + TG; });
    dot = Math.max(1.4, Math.min(2.6, gap * 0.62)); S = mob ? 1.9 : 3.0;
    // 연대체 원 배치: 큰 연대체부터 명단 연도 자리에, 겹치면 위아래 → 오른쪽으로(이름표 포함)
    C.forEach((c) => { c.r = S * Math.sqrt(c.m.length) + 8; c.wx = null; });
    const placed = [], LAB = 30;
    C.slice().sort((a, b) => a.s - b.s || b.r - a.r).forEach((c) => {
      const x0 = (c.s + 0.5) * YW, ys = [], top = c.r + LAB + 30, bot = topH - c.r - 4, mid = Math.max(top, Math.min(bot, (topH + 20) / 2));
      for (let dy = 0; dy <= topH; dy += 8) { if (mid - dy >= top) ys.push(mid - dy); if (dy && mid + dy <= bot) ys.push(mid + dy); }
      if (!ys.length) ys.push(mid);
      ctx.font = '600 12px system-ui, sans-serif';
      const lw = Math.max(ctx.measureText(nm(c)).width, ctx.measureText(sub(c)).width * 0.95, 70) / 2 + 4;
      const rects = (x, yy) => [[x - c.r, yy - c.r, x + c.r, yy + c.r], [x - lw, yy - c.r - LAB, x + lw, yy - c.r]];
      const ok = (x, yy) => { const R = rects(x, yy); return placed.every((o) => o.rc.every((a) => R.every((b) => a[2] + 6 < b[0] || b[2] + 6 < a[0] || a[3] + 4 < b[1] || b[3] + 4 < a[1]))); };
      outer: for (let dx = 0; dx < YW * 6; dx += 6) for (const yy of ys) { if (ok(x0 + dx, yy)) { c.wx = x0 + dx; c.y = yy; break outer; } }
      if (c.wx == null) { c.wx = x0; c.y = mid; }
      c.rc = rects(c.wx, c.y); placed.push(c);
    });
    // 원 안 자리: 이전 이력 있는 단체를 안쪽에, 첫 기록 단체를 바깥쪽에(해바라기 배치)
    C.forEach((c) => { const order = c.m.map((k, si) => si).sort((a, b) => (c.prev.has(c.m[b]) - c.prev.has(c.m[a])) || a - b);
      c.slots = new Array(c.m.length); order.forEach((si, n) => { const a = n * 2.39996, rr = S * Math.sqrt(n + 0.5); c.slots[si] = [Math.cos(a) * rr, Math.sin(a) * rr]; }); });
  }
  const nm = (c) => (c.n.length > 20 ? c.n.slice(0, 19) + '…' : c.n);
  const sub = (c) => `${c.i} · ${c.m.length.toLocaleString('ko-KR')}곳 (이전 이력 ${c.pct}%)`;
  const cx = (c) => NOW + c.wx - t * YW;
  const active = (c) => t >= c.s && t < c.e;
  const want = (i) => (t < appear[i] ? [] : ['h'].concat(memberOf[i].filter((k) => active(C[k[0]])).map((k) => 'c' + k[0] + ':' + k[1])));
  function target(key, i) {
    if (key === 'h') return home[i];
    const [ci, si] = key.slice(1).split(':').map(Number), c = C[ci], g = Math.min(1, (t - c.s) / 0.25), s = c.slots[si];
    return [cx(c) + s[0] * g, c.y + s[1] * g];
  }
  const ease = (u) => (u >= 1 ? 1 : 1 - Math.pow(1 - u, 3));
  const DUR = 0.9;
  function step(dt) {
    for (let i = 0; i < D.orgs.length; i++) {
      const w = want(i); let arr = inst.get(i);
      if (!w.length) { if (arr) inst.delete(i); continue; }
      if (!arr) { const h = home[i]; arr = [{ k: 'h', fx: h[0], fy: h[1], u: 1, a: 0, leave: false }]; inst.set(i, arr); }
      w.forEach((key) => { if (!arr.some((p) => p.k === key && !p.leave)) { const f = arr.find((p) => p.k === 'h' && !p.leave) || arr[0]; arr.push({ k: key, fx: f.x ?? f.fx, fy: f.y ?? f.fy, u: 0, a: Math.max(0.4, f.a), leave: false }); } });
      arr.forEach((p) => { if (!p.leave && !w.includes(p.k)) { p.leave = true; p.fx = p.x ?? p.fx; p.fy = p.y ?? p.fy; p.u = 0; } });
      const keep = arr.find((p) => p.k === 'h' && !p.leave) || arr.find((p) => !p.leave);
      for (const p of arr) {
        p.u = REDUCED ? 1 : Math.min(1, p.u + dt / DUR);
        const tg = p.leave ? target(keep.k, i) : target(p.k, i), e = ease(p.u);
        p.x = p.fx + (tg[0] - p.fx) * e; p.y = p.fy + (tg[1] - p.fy) * e;
        p.a = p.leave ? (p.u >= 1 ? 0 : p.a) : Math.min(1, p.a + dt * 3);
      }
      inst.set(i, arr.filter((p) => !(p.leave && p.a <= 0)));
    }
  }
  const seen = (i) => { const l = D.orgs[i][4] || []; let n = 0; for (const y of l) if (y <= t) n++; return n; };
  // 이 해에 명단이 확인된 큰 연대체(자막·속도 조절용)
  const majors = (y) => C.filter((c) => c.s === y && c.m.length >= 40).sort((a, b) => b.m.length - a.m.length);
  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center';
    for (let y = Math.floor(t - NOW / YW) - 1; y <= Math.ceil(t + (W - NOW) / YW) + 1; y++) {
      const x = X(y); if (x < -40 || x > W + 40) continue;
      ctx.strokeStyle = col['--line']; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.moveTo(x, 18); ctx.lineTo(x, topH); ctx.stroke();
      ctx.globalAlpha = 1; ctx.fillStyle = col['--mute']; ctx.fillText(String(y), x + YW / 2, 13);
    }
    ctx.strokeStyle = col['--accent']; ctx.globalAlpha = 0.6; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(NOW, 18); ctx.lineTo(NOW, bandY - 16); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    // 자막: 이 해에 명단이 확인된 큰 연대체
    const mj = majors(Math.floor(t));
    if (mj.length) {
      ctx.font = '600 13px system-ui, sans-serif';
      const fit = (str) => { if (ctx.measureText(str).width + 20 <= W - 16) return str; while (str.length > 4 && ctx.measureText(str + '…').width + 20 > W - 16) str = str.slice(0, -1); return str + '…'; };
      let cap = `${Math.floor(t)}년 · ` + mj.slice(0, 2).map((c) => `${c.n} ${c.m.length.toLocaleString('ko-KR')}곳`).join(' · ');
      if (ctx.measureText(cap).width + 20 > W - 16) cap = `${Math.floor(t)}년 · ${mj[0].n} ${mj[0].m.length.toLocaleString('ko-KR')}곳` + (mj.length > 1 ? ` 외 ${mj.length - 1}` : '');
      cap = fit(cap); const w = Math.min(W - 16, ctx.measureText(cap).width + 20);
      ctx.fillStyle = col['--panel']; ctx.globalAlpha = 0.92; ctx.fillRect(W / 2 - w / 2, 22, w, 24); ctx.globalAlpha = 1;
      ctx.strokeStyle = col['--line']; ctx.strokeRect(W / 2 - w / 2, 22, w, 24);
      ctx.fillStyle = col['--strong']; ctx.save(); ctx.beginPath(); ctx.rect(W / 2 - w / 2 + 4, 22, w - 8, 24); ctx.clip(); ctx.fillText(cap, W / 2, 39); ctx.restore();
    }
    D.lin.forEach(([a, b]) => { const A = C.find((c) => c.n === a), B = C.find((c) => c.n === b); if (!A || !B || t < B.s) return;
      ctx.strokeStyle = col['--mute']; ctx.globalAlpha = 0.6; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(cx(A) + A.r, A.y); ctx.lineTo(cx(B) - B.r, B.y); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; });
    C.forEach((c) => {
      if (t < c.s) return; const x = cx(c); if (x < -c.r - 200 || x > W + c.r + 200) return;
      const on = active(c), g = on ? Math.min(1, (t - c.s) / 0.25) : 1, r = c.r * g;
      ctx.beginPath(); ctx.arc(x, c.y, Math.max(1, r), 0, Math.PI * 2);
      if (on) { ctx.fillStyle = col['--accent']; ctx.globalAlpha = 0.08; ctx.fill(); ctx.globalAlpha = 1; }
      ctx.strokeStyle = col['--accent']; ctx.globalAlpha = on ? 0.9 : 0.28; ctx.lineWidth = sel === c ? 2.5 : 1.2; ctx.stroke(); ctx.lineWidth = 1; ctx.globalAlpha = 1;
      ctx.textAlign = 'center'; ctx.fillStyle = on ? col['--strong'] : col['--mute']; ctx.globalAlpha = on ? 1 : 0.6; ctx.font = `${on ? 600 : 400} 12px system-ui, sans-serif`;
      ctx.fillText(nm(c), x, c.y - c.r - 16); ctx.font = '11px system-ui, sans-serif'; ctx.fillText(sub(c), x, c.y - c.r - 3); ctx.globalAlpha = 1;
    });
    // 단체 영역 층 라벨
    ctx.textAlign = 'left'; ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = col['--mute']; ctx.fillText(mob ? '단체 영역 · 누적 참여 사건 수' : '단체 영역 · 전체 기간 누적 참여 사건 수별 층 · 층 안은 처음 기록된 해 순 · 지금까지 여러 사건에 나올수록 밝아짐', 8, bandY - 6);
    tiers.forEach(([lab, y0, h, n]) => { ctx.strokeStyle = col['--line']; ctx.beginPath(); ctx.moveTo(4, y0 - 4); ctx.lineTo(W - 4, y0 - 4); ctx.stroke();
      ctx.fillStyle = col['--mute']; ctx.fillText(lab, 6, y0 + 9); if (!mob) { ctx.globalAlpha = 0.7; ctx.fillText(`${n.toLocaleString('ko-KR')}곳`, 6, y0 + 22); ctx.globalAlpha = 1; } });
    // 점
    let nIn = 0; const hi = hover != null ? hover : focus;
    inst.forEach((arr, i) => arr.forEach((p) => {
      const atHome = p.k === 'h' && !p.leave; if (!atHome && !p.leave) nIn++;
      let fill, al;
      if (atHome) { const n = seen(i); al = [0.25, 0.25, 0.55, 0.8, 1][Math.min(4, n)]; fill = n >= 4 ? col['--strong'] : n >= 2 ? col['--accent'] : col['--mute']; }
      else { const ci = +p.k.slice(1).split(':')[0], pv = C[ci] && C[ci].prev.has(i); fill = pv ? col['--accent'] : NEWC; al = 0.95; }
      ctx.globalAlpha = p.a * al; ctx.fillStyle = i === hi ? col['--strong'] : fill;
      const s = i === hi ? dot + 2.5 : atHome ? dot : Math.min(2.2, S * 0.75); ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      if (i === focus) { ctx.globalAlpha = 1; ctx.strokeStyle = col['--strong']; ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, Math.PI * 2); ctx.stroke(); }
    }));
    ctx.globalAlpha = 1;
    $('cf-year').textContent = Math.floor(t) + '년';
    $('cf-stat').textContent = `기록에 나타난 단체 ${inst.size.toLocaleString('ko-KR')}곳 · 지금 연대체 안 ${nIn.toLocaleString('ko-KR')}곳`;
    const tipOrg = hover != null ? hover : null;
    if (tipOrg != null) { const p = (inst.get(tipOrg) || [])[0]; if (p) { const o = D.orgs[tipOrg], r = D.roots[o[2]];
      const tip = o[0] + (r !== o[0] ? ` (${r})` : '') + ` · 참여 사건 ${total(tipOrg)}개`; ctx.font = '12px system-ui, sans-serif'; const w = ctx.measureText(tip).width + 12;
      const tx = Math.min(W - w - 4, Math.max(4, p.x + 8)), ty = Math.max(4, p.y - 26);
      ctx.fillStyle = col['--panel']; ctx.globalAlpha = 0.95; ctx.fillRect(tx, ty, w, 20); ctx.globalAlpha = 1; ctx.strokeStyle = col['--line']; ctx.strokeRect(tx, ty, w, 20);
      ctx.fillStyle = col['--text']; ctx.fillText(tip, tx + 6, ty + 14); } }
  }
  // 재생 속도(연/초): 큰 명단이 있는 해는 약 2.4초, 기록이 없는 해는 약 0.35초에 지나감 → 속도 선택은 배율
  const targetRate = () => (majors(Math.floor(t)).length ? 1 / 2.4 : C.some((c) => active(c) || Math.floor(t) === c.s) ? 1 / 1.4 : 1 / 0.35);
  function loop(ts) {
    const dt = Math.min(0.05, (ts - (last || ts)) / 1000); last = ts;
    if (visible) {
      if (playing) { rate += (targetRate() - rate) * Math.min(1, dt * 4); t = Math.min(T1, t + dt * rate * speed); $('cf-range').value = t; if (t >= T1) setPlay(false); }
      step(dt || 0.016); draw();
    }
    requestAnimationFrame(loop);
  }
  function setPlay(v) { playing = v; $('cf-play').textContent = v ? '❚❚ 멈춤' : (t >= T1 ? '↺ 처음부터' : '▶ 재생'); $('cf-play').setAttribute('aria-pressed', String(v)); }
  function info(c) {
    sel = c; const box = $('cf-info'); if (!c) { box.hidden = true; return; }
    const m = new Set(c.m), prev = C.filter((o) => o !== c && o.s < c.s).map((o) => [o, o.m.filter((k) => m.has(k)).length]).sort((a, b) => b[1] - a[1])[0];
    const roots = new Set(c.m.map((k) => D.orgs[k][2])).size;
    box.hidden = false;
    box.innerHTML = `<b>${c.n}</b> · ${c.i} · ${c.s}년 명단 · 참여 단체 ${c.m.length.toLocaleString('ko-KR')}곳 (최상위 조직 기준 ${roots.toLocaleString('ko-KR')}곳) · 이전 사건 이력 있음 ${c.prev.size.toLocaleString('ko-KR')}곳(${c.pct}%) · 이 사건 첫 기록 ${(c.m.length - c.prev.size).toLocaleString('ko-KR')}곳` +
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
    C.forEach((c) => { c.m.forEach((k) => { appear[k] = Math.min(appear[k], c.s); });
      c.prev = new Set(c.m.filter((k) => (D.orgs[k][4] || []).some((y) => y < c.s))); c.pct = c.m.length ? Math.round(c.prev.size / c.m.length * 100) : 0; });
    layout();
    $('cf-range').min = T0; $('cf-range').max = T1;
    $('cf-play').addEventListener('click', () => { if (t >= T1) { t = T0; inst.clear(); } setPlay(!playing); });
    $('cf-range').addEventListener('input', (e) => { t = +e.target.value; setPlay(false); });
    $('cf-speed').addEventListener('change', (e) => { speed = +e.target.value; });
    cv.addEventListener('mousemove', (e) => { const h = hit(e); hover = h.org; cv.style.cursor = h.org != null || h.coal ? 'pointer' : 'default'; });
    cv.addEventListener('mouseleave', () => { hover = null; });
    cv.addEventListener('click', (e) => { const h = hit(e); if (h.org != null && (!h.coal || h.d < 6) && window.OT_openOrg) window.OT_openOrg(D.orgs[h.org][0]); else { focus = null; info(h.coal || null); } });
    let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(layout, 150); });
    requestAnimationFrame(loop);
    if (!REDUCED) setPlay(true); else { t = 2016.5; $('cf-range').value = t; }
  }
  const load = () => (D ? Promise.resolve() : fetch('data/coalition_flow.json').then((r) => r.json()).then((d) => { D = d; init(); }));
  const io = new IntersectionObserver((es) => { if (started || !es.some((x) => x.isIntersecting)) return; started = true; io.disconnect(); load(); }, { threshold: 0.25 });
  io.observe(cv);
  // 다른 탭으로 바꾸면 멈춤
  window.OT_flowVisible = (v) => { visible = v; if (!v) setPlay(false); else if (D) layout(); };
  // 프로필의 '연대체 흐름에서 보기': 해당 단체 점을 강조하고, 처음 기록된 해로 이동
  window.OT_flowFocus = (name) => {
    started = true; io.disconnect();
    load().then(() => { const i = D.orgs.findIndex((o) => o[0] === name); if (i < 0) return;
      focus = i; t = Math.max(T0, appear[i] - 0.3); $('cf-range').value = t; setPlay(false); setTimeout(() => setPlay(true), 400); });
  };
})();
