(() => {
  'use strict';
  const Y0 = 2006, Y1 = 2027; // 축: 2006년 ~ 2026년 (각 연도는 한 칸)
  const SECTIONS = {
    a: { title: '이 단체, 어떤 활동을 했을까?', sub: '진보 진영에서 제기된 이슈' },
    b: { title: '이 단체, 이런 이슈에도 참여했을까?', sub: '보수 진영에서 제기된 이슈' }
  };
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pos = (y) => ((y - Y0) / (Y1 - Y0) * 100).toFixed(3) + '%';
  const rnd = (seed) => { let s = seed >>> 0 || 1; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; };
  const hash = (str) => { let h = 2166136261; for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
  const FULL = /^\d{4}-\d{2}-\d{2}$/;
  const MEMT = (t) => t === '연대체 가입' || t === '아카이브 기증';  // 횟수에 넣지 않는 명단 기록
  // 출처 표시: 원문 발췌(quote)가 있으면 인용, 없으면 조사자 근거 요약(note)
  const srcText = (s) => (s.quote ? `<q>${esc(s.quote)}</q>` : s.note ? `<div class="snote"><span>근거 요약</span> ${esc(s.note)}</div>` : '');
  const memLabel = (r) => (r.type === '아카이브 기증' ? '123 아카이브 기증 단체 명단 (참여 보완 근거)' : `${r.coalition} 참가단체 명단`);

  let D, ISSUE = {}, EV = {}, UND = {}, MEM = {}, YEARCOUNT = {}, LAST = {};
  const st = { sec: 'a', view: 'year', group: 'root', issue: {}, year: {}, org: null };

  Promise.all([fetch('data.json').then((r) => r.json()), fetch('data/org_profiles.json').then((r) => (r.ok ? r.json() : [])).catch(() => []), fetch('data/org_regions.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}))])
    .then(([data, profs, regs]) => { D = data; REGOV = regs || {}; (profs || []).forEach((p) => [p.org_name, ...(p.aliases || [])].forEach((n) => { PROF[pkey(n)] ||= p; })); prepare(); bind(); bindRel(); bindGeo(); bindCF(); render(); })
    .catch(() => { document.querySelector('.wrap').insertAdjacentHTML('beforeend', '<div class="panel">데이터를 불러오지 못했습니다.</div>'); });

  function prepare() {
    D.issues.forEach((i) => { ISSUE[i.key] = i; });
    // 횟수 기준: 입장 '부합' 기록, 같은 단체·같은 사건·같은 날 = 1회
    D.records.filter((r) => r.stance === '부합').forEach((r) => {
      const k = r.org + '\u0000' + r.issue;
      if (MEMT(r.type)) { (MEM[k] ||= []).push(r); return; }
      if (r.date && FULL.test(r.date)) {
        (EV[k] ||= {});
        (EV[k][r.date] ||= []).push(r);
        const y = +r.date.slice(0, 4);
        LAST[r.issue] = Math.max(LAST[r.issue] || 0, y);
      } else {
        (UND[k] ||= []).push(r);
      }
    });
    Object.entries(EV).forEach(([k, byDate]) => {
      const issue = k.split('\u0000')[1];
      Object.keys(byDate).forEach((d) => {
        const y = +d.slice(0, 4);
        ((YEARCOUNT[issue] ||= {})[y] = (YEARCOUNT[issue][y] || 0) + 1);
      });
    });
    D.issues.forEach((i) => { st.issue[i.section] ??= null; });
    Object.entries(D.rel || {}).forEach(([c, e]) => { PAR[c] = e.p; REL[c] = e; (KIDS[e.p] ||= []).push(c); });
    Object.values(KIDS).forEach((a) => a.sort((x, y) => x.localeCompare(y, 'ko')));
    // 상설 연합: 회원 ↔ 연합체 (여러 곳 가능, 최상위 여부에는 영향 없음)
    Object.entries(D.uni || {}).forEach(([m, us]) => us.forEach(([u, sub, url]) => { (UMEM[u] ||= []).push({ m, sub, url }); (UOF[m] ||= []).push({ u, sub, url }); }));
    Object.values(UMEM).forEach((a) => a.sort((x, y) => x.m.localeCompare(y.m, 'ko')));
    // 조직 계보: 전신 → 후신
    (D.lin || []).forEach(([f, t, sub, when, url, note]) => { const e = { f, t, sub, when, url, note }; (LINF[f] ||= []).push(e); (LINT[t] ||= []).push(e); });
    D.records.filter((r) => r.stance === '부합').forEach((r) => { (SECOF[r.org] ||= new Set()).add(ISSUE[r.issue].section); });
  }
  const PAR = {}, REL = {}, KIDS = {}, SECOF = {}, UMEM = {}, UOF = {}, LINF = {}, LINT = {};
  const desc = (o) => (KIDS[o] || []).reduce((a, c) => a + 1 + desc(c), 0);
  // 단체를 누르면 언제나 같은 팝업: 왼쪽 관계도, 오른쪽 프로필, 아래 단체 기록
  const openOrg = (o, issue) => {
    if (SECOF[o]) st.org = o;
    render();
    openRel(rootOf(o), o, issue || curIssue());
  };
  const goOrg = (o) => openOrg(o);
  window.OT_openOrg = (o) => openOrg(o);  // 연대체 흐름(flow.js)에서 단체 프로필 열기

  const REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let LASTFIELD = '';
  const issuesOf = (sec) => D.issues.filter((i) => i.section === sec);
  const nEv = (org, ik) => Object.keys(EV[org + '\u0000' + ik] || {}).length;
  const nUnd = (org, ik) => new Set((UND[org + '\u0000' + ik] || []).map((r) => r.source)).size;
  // 참여 횟수: 직접 활동(일 단위 날짜는 같은 날 1회, 날짜 미확인은 출처별 1회) + 연대체 가입(연대체별 1회)
  // 아카이브 기증은 참여의 보완 근거: 다른 기록이 없을 때만 1회로 인정
  const nCo = (org, ik) => new Set((MEM[org + '\u0000' + ik] || []).filter((r) => r.type === '연대체 가입').map((r) => r.coalition)).size;
  const hasArch = (org, ik) => (MEM[org + '\u0000' + ik] || []).some((r) => r.type === '아카이브 기증');
  const nAll = (org, ik) => { const b = nEv(org, ik) + nUnd(org, ik) + nCo(org, ik); return b || (hasArch(org, ik) ? 1 : 0); };
  const brk = (org, ik) => {
    const p = [], e = nEv(org, ik), u = nUnd(org, ik), c = nCo(org, ik), a = hasArch(org, ik);
    if (e) p.push(`직접 활동 ${e}`); if (u) p.push(`날짜 미확인 ${u}`); if (c) p.push(`연대체 ${c}`);
    if (a) p.push(e + u + c ? '아카이브 기증(보완)' : '아카이브 기증 1');
    return p.join(' · ');
  };
  const orgsIn = (ik) => {
    const s = new Set();
    Object.keys(EV).concat(Object.keys(UND), Object.keys(MEM)).forEach((k) => { const [o, i] = k.split('\u0000'); if (i === ik) s.add(o); });
    return [...s];
  };
  const endOf = (i) => (i.open ? Math.max(i.start, LAST[i.key] || i.start) : i.end);
  const memOf = (ik) => [...new Set(Object.keys(MEM).filter((k) => k.endsWith('\u0000' + ik)).map((k) => k.split('\u0000')[0]))]
    .filter((o) => !nAll(o, ik)).sort((a, b) => a.localeCompare(b, 'ko'));
  const isMem = (org, ik) => !!MEM[org + '\u0000' + ik];
  const curIssue = () => {
    const list = issuesOf(st.sec);
    let k = st.issue[st.sec];
    if (!k || !ISSUE[k]) { k = list.slice().sort((a, b) => orgsIn(b.key).length - orgsIn(a.key).length)[0].key; st.issue[st.sec] = k; st.year[st.sec] = ISSUE[k].start; }
    return ISSUE[k];
  };

  function bind() {
    const all = [...new Set(D.records.filter((r) => r.stance === '부합').map((r) => r.org).concat(Object.keys(KIDS), Object.keys(UMEM)))].sort((a, b) => a.localeCompare(b, 'ko'));
    $('org-list').innerHTML = all.map((o) => `<option value="${esc(o)}"></option>`).join('');
    const go = () => {
      const v = $('q').value.trim(); if (!v) return;
      const o = all.find((x) => x === v) || all.find((x) => x.includes(v));
      if (!o) { $('q-msg').textContent = '찾는 단체가 기록에 없습니다'; return; }
      $('q-msg').textContent = '';
      const fam = SECOF[o] ? [o] : subtree(o);
      const ok = (i) => fam.some((x) => actIn(x, i.key));
      const hasIn = (sec) => (ok(curIssue()) && sec === st.sec ? curIssue() : null) || issuesOf(sec).find(ok);
      const sec = hasIn(st.sec) ? st.sec : (hasIn('a') ? 'a' : 'b');
      const hit = hasIn(sec);
      if (!hit) { $('q-msg').textContent = '이 단체의 활동 기록이 없습니다'; return; }
      st.sec = sec; st.issue[sec] = hit.key; st.year[sec] = hit.start;
      openOrg(o, hit);
    };
    let last = '';
    const once = () => { const v = $('q').value.trim(); if (v && v === last && !$('rel').hidden) return; last = v; go(); };
    $('q').addEventListener('change', once);
    $('q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); once(); } });
    $('q').addEventListener('input', () => { last = ''; });
    document.querySelectorAll('.seg button[data-view]').forEach((b) => b.addEventListener('click', () => { st.view = b.dataset.view; render(); }));
    const streamList = (box, list) => box.addEventListener('toggle', () => {
      const l = list; l.classList.remove('run');
      if (!box.open || REDUCED) return;
      runStream(l);
    });
    streamList($('others-box'), $('others'));
    streamList($('members-box'), $('members'));
  }

  // 한 행씩 위에서 아래로 차례로 나타나기
  function runStream(l) {
    l.classList.remove('run'); if (REDUCED) return;
    const cols = Math.max(1, getComputedStyle(l).gridTemplateColumns.split(' ').length), items = l.children;
    const rows = Math.ceil(items.length / cols), step = Math.min(45, 1500 / Math.max(1, rows));
    [...items].forEach((li, i) => li.style.setProperty('--i', `${Math.round(Math.floor(i / cols) * step + (i % cols) * 12)}ms`));
    void l.offsetWidth; l.classList.add('run');
  }
  // 사건별 참여 구성: 연대체 명단별 · 직접 활동 · 아카이브 기증
  function composition(ik) {
    const flat = orgsIn(ik), co = {}, dir = new Set(), arch = new Set();
    flat.forEach((o) => {
      if (nEv(o, ik) + nUnd(o, ik)) dir.add(o);
      (MEM[o + '\u0000' + ik] || []).forEach((r) => { if (r.type === '연대체 가입') (co[r.coalition] ||= new Set()).add(o); else arch.add(o); });
    });
    const cos = Object.entries(co).map(([c, s]) => [c, s.size]).sort((a, b) => b[1] - a[1]);
    const inCo = new Set(Object.values(co).flatMap((s) => [...s]));
    return { flat, cos, co, dir, arch, overlap: [...dir].filter((o) => inCo.has(o)).length };
  }
  function compLine(ik) {
    const c = composition(ik), f = (n) => n.toLocaleString('ko-KR');
    const parts = c.cos.slice(0, 3).map(([n, k]) => `${esc(n)} 명단 ${f(k)}곳`);
    if (c.cos.length > 3) parts.push(`그 밖의 연대체 ${c.cos.length - 3}곳 명단 ${f(c.cos.slice(3).reduce((a, x) => a + x[1], 0))}곳`);
    if (c.dir.size) parts.push(`직접 활동 ${f(c.dir.size)}곳`);
    if (c.arch.size) parts.push(`아카이브 기증 명단 ${f(c.arch.size)}곳`);
    return `<b>참여 단체 ${f(c.flat.length)}곳</b> = ${parts.join(' · ')}${c.overlap ? ` <span>(직접 활동과 명단에 함께 있는 단체 ${f(c.overlap)}곳)</span>` : ''}`;
  }
  const LV = { ik: '', q: '', reg: '', mode: '' };
  function renderList(issue) {
    const ik = issue.key, c = composition(ik);
    if (LV.ik !== ik) { LV.ik = ik; LV.q = ''; LV.reg = ''; LV.mode = ''; $('lq').value = ''; }
    const regs = {}; c.flat.forEach((o) => { const r = regionOf(o); regs[r] = (regs[r] || 0) + 1; });
    const order = Object.keys(regs).sort((a, b) => (EXTRA.includes(a) - EXTRA.includes(b)) || regs[b] - regs[a]);
    $('lreg').innerHTML = `<option value="">모든 지역 (${c.flat.length})</option>` + order.map((r) => `<option value="${esc(r)}"${r === LV.reg ? ' selected' : ''}>${esc(r)} (${regs[r]})</option>`).join('');
    const modes = [['', `모든 참여 방식 (${c.flat.length})`]];
    if (c.dir.size) modes.push(['d', `직접 활동 (${c.dir.size})`]);
    c.cos.forEach(([n, k]) => modes.push(['c:' + n, `${n} 명단 (${k})`]));
    if (c.arch.size) modes.push(['a', `아카이브 기증 명단 (${c.arch.size})`]);
    $('lmode').innerHTML = modes.map(([v, t]) => `<option value="${esc(v)}"${v === LV.mode ? ' selected' : ''}>${esc(t)}</option>`).join('');
    drawList(issue, c, true);
  }
  function drawList(issue, c, anim) {
    const ik = issue.key, q = LV.q.replace(/\s+/g, '');
    const ok = (o) => (!LV.reg || regionOf(o) === LV.reg)
      && (!LV.mode || (LV.mode === 'd' ? c.dir.has(o) : LV.mode === 'a' ? c.arch.has(o) : (c.co[LV.mode.slice(2)] || new Set()).has(o)))
      && (!q || o.replace(/\s+/g, '').includes(q));
    const rows = c.flat.filter(ok).sort((a, b) => a.localeCompare(b, 'ko'));
    $('lcnt').textContent = `${rows.length.toLocaleString('ko-KR')}곳`;
    const L = $('alist');
    L.innerHTML = rows.length ? rows.map((o) => `<li><button type="button" class="oi" data-o="${esc(o)}" aria-pressed="${o === st.org}"><span class="od" aria-hidden="true">·</span><span class="on">${esc(o)}</span><span class="oc2">${c.dir.has(o) ? '직접 활동' : c.arch.has(o) && !nAll(o, ik) ? '기증 명단' : '명단 등재'}</span></button></li>`).join('') : '<li class="empty">조건에 맞는 단체가 없습니다.</li>';
    L.querySelectorAll('.oi').forEach((b) => b.addEventListener('click', () => pick(b.dataset.o, issue)));
    if (anim) runStream(L);
  }


  // ── 연대체 흐름: 탭(애니메이션 | 흐름도 | 참여 표) ─────────────────
  const ORDI = () => D.issues.map((i, n) => [i, n]).sort((a, b) => a[0].start - b[0].start || a[1] - b[1]).map((x) => x[0]);
  const kindOf = (o, ik) => (nEv(o, ik) + nUnd(o, ik) ? 'd' : MEM[o + '\u0000' + ik] ? 'm' : '');
  let ORGISS = null;
  const orgIss = () => { if (ORGISS) return ORGISS; ORGISS = {}; const ord = ORDI(), rank = {}; ord.forEach((i, n) => { rank[i.key] = n; });
    Object.keys(EV).concat(Object.keys(UND), Object.keys(MEM)).forEach((k) => { const [o, ik] = k.split('\u0000'); (ORGISS[o] ||= new Set()).add(ik); });
    Object.keys(ORGISS).forEach((o) => { ORGISS[o] = [...ORGISS[o]].sort((a, b) => rank[a] - rank[b]); }); return ORGISS; };
  const CF = { tab: 'anim', min: 5, base: null, sort: 'cnt', mxOrd: 'year', mxN: 50, mxQ: '', mxReg: '' };
  function cfTab(t) {
    CF.tab = t;
    document.querySelectorAll('#cf-tabs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cf === t)));
    $('cf-anim').hidden = t !== 'anim'; $('cf-sankey').hidden = t !== 'sankey'; $('cf-matrix').hidden = t !== 'matrix';
    if (window.OT_flowVisible) window.OT_flowVisible(t === 'anim');
    if (t === 'sankey') drawSankey(); if (t === 'matrix') drawMatrix();
  }
  function bindCF() {
    document.querySelectorAll('#cf-tabs button').forEach((b) => b.addEventListener('click', () => cfTab(b.dataset.cf)));
    document.querySelectorAll('#sk-min button').forEach((b) => b.addEventListener('click', () => { CF.min = +b.dataset.min; document.querySelectorAll('#sk-min button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); drawSankey(); }));
    document.querySelectorAll('#sk-sort button').forEach((b) => b.addEventListener('click', () => { CF.sort = b.dataset.s; document.querySelectorAll('#sk-sort button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); drawSankey(); }));
    $('sk-base').addEventListener('change', () => { CF.base = $('sk-base').value; drawSankey(); });
    document.querySelectorAll('#mx-ord button').forEach((b) => b.addEventListener('click', () => { CF.mxOrd = b.dataset.o; document.querySelectorAll('#mx-ord button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); drawMatrix(); }));
    $('mx-q').addEventListener('input', () => { CF.mxQ = $('mx-q').value.trim(); CF.mxN = 50; drawMatrix(); });
    $('mx-reg').addEventListener('change', () => { CF.mxReg = $('mx-reg').value; CF.mxN = 50; drawMatrix(); });
    $('mx-more').addEventListener('click', () => { CF.mxN += 50; drawMatrix(); });
    let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (CF.tab === 'sankey') drawSankey(); }, 200); });
  }
  // 흐름도: 기준 사건 A와 각 사건 B에 모두 기록이 있는 단체(A ∩ B) 수
  function drawSankey() {
    const ord = ORDI(), sets = {}; ord.forEach((i) => { sets[i.key] = new Set(orgsIn(i.key)); });
    const sel = $('sk-base');
    if (!CF.base || !sets[CF.base] || !sets[CF.base].size) CF.base = ord.slice().sort((a, b) => sets[b.key].size - sets[a.key].size)[0].key;
    sel.innerHTML = ord.filter((i) => sets[i.key].size).map((i) => `<option value="${i.key}"${i.key === CF.base ? ' selected' : ''}>기준 사건: ${esc(i.short)} ${i.start} · ${sets[i.key].size.toLocaleString('ko-KR')}곳</option>`).join('');
    const A = ISSUE[CF.base], SA = sets[A.key], NA = SA.size;
    let nodes = ord.filter((i) => i.key !== A.key).map((i) => { const l = [...sets[i.key]].filter((o) => SA.has(o)); return { i, l, c: l.length, pct: Math.round(l.length / NA * 100) }; })
      .filter((n) => n.c >= CF.min && n.c > 0);
    nodes.sort(CF.sort === 'year' ? (a, b) => ord.indexOf(a.i) - ord.indexOf(b.i) : (a, b) => b.c - a.c || ord.indexOf(a.i) - ord.indexOf(b.i));
    const box = $('sk-wrap'), Wc = Math.max(340, box.clientWidth || 900), mob = Wc < 640;
    const fs = mob ? 11 : 13, minH = mob ? 28 : 16, gap = mob ? 8 : 10, top = 34, bw = mob ? 14 : 20;
    const xL = mob ? 8 : 24, xR = Math.round(Wc * (mob ? 0.42 : 0.5)), labX = xR + bw + 8;
    const total = nodes.reduce((a, n) => a + n.c, 0) || 1, avail = Math.max(260, nodes.length * (minH + gap) + 80);
    const k = Math.max(0.05, (avail - nodes.length * gap) / total);
    let y = top; nodes.forEach((n) => { n.h = Math.max(minH, n.c * k); n.y = y; y += n.h + gap; });
    const H = Math.max(y + 10, 300), barH = H - top - 10, kL = barH / total;
    let ly = top; nodes.forEach((n) => { n.ly = ly; n.lh = n.c * kL; ly += n.lh; });
    const hue = (p) => (0.18 + Math.min(1, p / 60) * 0.45).toFixed(2);
    const short = (t, m) => (t.length > m ? t.slice(0, m - 1) + '…' : t);
    let h = `<svg viewBox="0 0 ${Wc} ${H}" role="img" aria-label="${esc(A.short)} 기준 공통 참여 단체 흐름도">`;
    h += nodes.map((n, ix) => { const x0 = xL + bw, x1 = xR, m = (x0 + x1) / 2, a0 = n.ly, a1 = n.ly + n.lh, b0 = n.y, b1 = n.y + n.h;
      return `<path class="sk-rib" data-ix="${ix}" d="M${x0},${a0}C${m},${a0} ${m},${b0} ${x1},${b0}L${x1},${b1}C${m},${b1} ${m},${a1} ${x0},${a1}Z" fill="var(--accent)" fill-opacity="${hue(n.pct)}"></path>`; }).join('');
    h += `<rect x="${xL}" y="${top}" width="${bw}" height="${barH}" rx="3" fill="var(--strong)" fill-opacity=".9"/>`;
    h += `<text x="${xL}" y="${top - 12}" font-size="${fs + 2}" font-weight="700" fill="var(--strong)">${esc(A.short)} ${A.start} · 전체 ${NA.toLocaleString('ko-KR')}곳</text>`;
    h += nodes.map((n, ix) => { const cy = n.y + n.h / 2, nm = `${n.i.short} ${n.i.start}`, cnt = `공통 ${n.c.toLocaleString('ko-KR')}곳 (기준 대비 ${n.pct}%)`;
      const lab = mob ? `<text x="${labX}" y="${cy - 2}" font-size="${fs}" fill="var(--text)">${esc(short(nm, 14))}</text><text x="${labX}" y="${cy + fs}" font-size="${fs - 1}" fill="var(--mute)">${esc(cnt)}</text>`
        : `<text x="${labX}" y="${cy + 4}" font-size="${fs}" fill="var(--text)">${esc(nm)} <tspan fill="var(--mute)">· ${esc(cnt)}</tspan></text>`;
      return `<g class="sk-node" data-ix="${ix}"><rect x="${xR}" y="${n.y}" width="${bw}" height="${n.h}" rx="2" fill="var(--strong)" fill-opacity=".75"/>${lab}</g>` +
        `<text class="sk-sw" data-k="${n.i.key}" x="${Wc - 6}" y="${cy + 5}" text-anchor="end" font-size="${fs + 3}" fill="var(--accent)" role="button" aria-label="${esc(n.i.short)}을 기준으로 전환"><title>이 사건을 기준으로 전환</title>⇄</text>`; }).join('');
    if (!nodes.length) h += `<text x="${xR}" y="${top + 40}" font-size="${fs}" fill="var(--mute)">조건에 맞는 공통 참여 사건이 없습니다.</text>`;
    h += '</svg>';
    box.innerHTML = h; $('sk-list').hidden = true;
    let tip = document.querySelector('.sk-tip'); if (!tip) { tip = document.createElement('div'); tip.className = 'sk-tip'; tip.hidden = true; document.body.appendChild(tip); }
    const show = (n) => { box.querySelectorAll('.sk-rib').forEach((x) => x.classList.toggle('on', +x.dataset.ix === nodes.indexOf(n)));
      const L = $('sk-list'); L.hidden = false;
      L.innerHTML = `<h4>${esc(A.short)} ${A.start} ∩ ${esc(n.i.short)} ${n.i.start} · 공통 참여 ${n.c.toLocaleString('ko-KR')}곳 <button type="button" class="lk" data-sw="${n.i.key}" style="font-size:13px;margin-left:8px">⇄ ${esc(n.i.short)} 기준으로 보기</button></h4><ul class="olist">${n.l.slice().sort((x, y2) => x.localeCompare(y2, 'ko')).map((o) => `<li><button type="button" class="oi" data-o="${esc(o)}"><span class="od" aria-hidden="true">·</span><span class="on">${esc(o)}</span></button></li>`).join('')}</ul>`;
      L.querySelectorAll('.oi').forEach((x) => x.addEventListener('click', () => openOrg(x.dataset.o, n.i)));
      L.querySelector('[data-sw]').addEventListener('click', () => { CF.base = n.i.key; drawSankey(); $('cf-sec').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      L.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
    box.querySelectorAll('.sk-rib,.sk-node').forEach((el) => { const n = nodes[+el.dataset.ix], txt = `${A.short} ${A.start} ∩ ${n.i.short} ${n.i.start} · 공통 참여 ${n.c.toLocaleString('ko-KR')}곳 (기준 대비 ${n.pct}%)`;
      el.addEventListener('mousemove', (e) => { tip.hidden = false; tip.textContent = txt; tip.style.left = Math.min(innerWidth - 320, e.clientX + 12) + 'px'; tip.style.top = (e.clientY + 14) + 'px'; });
      el.addEventListener('mouseleave', () => { tip.hidden = true; });
      el.addEventListener('click', () => show(n));
      el.addEventListener('dblclick', () => { CF.base = n.i.key; drawSankey(); }); });
    box.querySelectorAll('.sk-sw').forEach((el) => el.addEventListener('click', () => { tip.hidden = true; CF.base = el.dataset.k; drawSankey(); }));
  }
  // 참여 표: 사건 × 단체
  function simOrder() {
    const ord = ORDI(), sets = ord.map((i) => new Set(orgsIn(i.key)));
    const jac = (a, b) => { let n = 0; a.forEach((x) => { if (b.has(x)) n++; }); return n / (a.size + b.size - n || 1); };
    let cl = ord.map((i, n) => ({ ids: [n] }));
    const sim = (p, q) => { let s = 0; p.ids.forEach((a) => q.ids.forEach((b) => { s += jac(sets[a], sets[b]); })); return s / (p.ids.length * q.ids.length); };
    while (cl.length > 1) { let best = [-1, 0, 1]; for (let a = 0; a < cl.length; a++) for (let b = a + 1; b < cl.length; b++) { const v = sim(cl[a], cl[b]); if (v > best[0]) best = [v, a, b]; }
      const [, a, b] = best, A = cl[a], B = cl[b];
      // 이어 붙일 때 맞닿는 끝이 가장 비슷하도록 뒤집기
      const opts = [[A.ids, B.ids], [A.ids, B.ids.slice().reverse()], [A.ids.slice().reverse(), B.ids], [A.ids.slice().reverse(), B.ids.slice().reverse()]];
      const pick2 = opts.map((o) => [jac(sets[o[0][o[0].length - 1]], sets[o[1][0]]), o]).sort((x, y) => y[0] - x[0])[0][1];
      cl = cl.filter((_, n) => n !== a && n !== b).concat({ ids: pick2[0].concat(pick2[1]) }); }
    return cl[0].ids.map((n) => ord[n]);
  }
  function drawMatrix() {
    const ord = CF.mxOrd === 'sim' ? simOrder() : ORDI(), oi = orgIss();
    const all = Object.keys(oi).sort((a, b) => oi[b].length - oi[a].length || oi[b].filter((ik) => kindOf(b, ik) === 'd').length - oi[a].filter((ik) => kindOf(a, ik) === 'd').length || a.localeCompare(b, 'ko'));
    if (!$('mx-reg').options.length) { const rc = {}; all.forEach((o) => { const r = regionOf(o); rc[r] = (rc[r] || 0) + 1; });
      $('mx-reg').innerHTML = `<option value="">모든 지역</option>` + Object.keys(rc).sort((a, b) => (EXTRA.includes(a) - EXTRA.includes(b)) || rc[b] - rc[a]).map((r) => `<option value="${esc(r)}">${esc(r)} (${rc[r]})</option>`).join(''); }
    const q = CF.mxQ.replace(/\s+/g, '');
    const rows = all.filter((o) => (!q || o.replace(/\s+/g, '').includes(q)) && (!CF.mxReg || regionOf(o) === CF.mxReg));
    const vis = rows.slice(0, CF.mxN);
    let h = '<table class="mx"><thead><tr><th class="mo">단체 <small>참여 사건 수</small></th>' + ord.map((i) => `<th title="${esc(i.name)} · ${esc(i.period)}"><span class="vh">${esc(i.short)}</span><small>${String(i.start).slice(2)}</small></th>`).join('') + '</tr></thead><tbody>';
    h += vis.map((o) => `<tr><td class="mo"><button type="button" data-o="${esc(o)}" title="${esc(o)}">${esc(o)}<small>${oi[o].length}</small></button></td>` + ord.map((i) => {
      const kd = kindOf(o, i.key); if (!kd) return '<td class="c"></td>';
      const tt = `${o} · ${i.short} · ${kd === 'd' ? `참여 ${nAll(o, i.key)}회 (${brk(o, i.key)})` : brk(o, i.key) || '명단 등재'}`;
      return `<td class="c ${kd}"><button type="button" data-o="${esc(o)}" data-k="${i.key}" title="${esc(tt)}" aria-label="${esc(tt)}"></button></td>`; }).join('') + '</tr>').join('');
    h += '</tbody></table>';
    $('mx-wrap').innerHTML = rows.length ? h : '<p class="muted" style="padding:14px">조건에 맞는 단체가 없습니다.</p>';
    $('mx-more').hidden = rows.length <= CF.mxN;
    $('mx-cnt').textContent = `${vis.length.toLocaleString('ko-KR')} / ${rows.length.toLocaleString('ko-KR')}곳 표시`;
    $('mx-wrap').querySelectorAll('td.mo button').forEach((b) => b.addEventListener('click', () => openOrg(b.dataset.o)));
    $('mx-wrap').querySelectorAll('td.c button').forEach((b) => b.addEventListener('click', () => openOrgIssue(b.dataset.o, b.dataset.k)));
  }
  // 단체 프로필을 열고 특정 사건 기록으로 바로 이동
  function openOrgIssue(o, ik) {
    openOrg(o, ISSUE[ik]);
    setTimeout(() => showRecIssue(ik), 60);
  }
  function showRecIssue(ik) {
    M.rtab = 'rec'; M.recIssue = ik; drawRecords();
    const R = $('rel-rec'); R.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const c = R.querySelector(`.oc[data-k="${ik}"]`); if (c) { c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); }
    R.querySelectorAll('.ev').forEach((e) => { e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash'); });
  }
  // ── 단체 프로필: 20년 활동 궤적 (2006~2026) ─────────────────
  const YR = (s) => { const m = String(s || '').match(/(19|20)\d\d/); return m ? +m[0] : null; };
  function orgMarks(o) {
    const out = [];
    (orgIss()[o] || []).forEach((ik) => {
      const i = ISSUE[ik], kd = kindOf(o, ik); let y = null;
      Object.keys(EV[o + '\u0000' + ik] || {}).forEach((d) => { const v = YR(d); if (v && (!y || v < y)) y = v; });
      (UND[o + '\u0000' + ik] || []).concat(MEM[o + '\u0000' + ik] || []).forEach((r) => { const v = YR(r.date); if (v && (!y || v < y)) y = v; });
      out.push({ y: y || i.start, ik, kd, label: i.short, tip: `${y || i.start} · ${i.short} · ${kd === 'd' ? '직접 활동' : '연대체 명단·기증 등재'}` });
    });
    return out;
  }
  function trajHtml(o) {
    const ms = orgMarks(o), p = profileOf(o), hist = [];
    if (p) { if (p.founded_date) hist.push({ y: YR(p.founded_date), t: `${p.founded_date} 설립` }); (p.history || []).forEach((e) => { const y = YR(e.date); if (y) hist.push({ y, t: `${e.date} ${e.event}` }); }); if (p.dissolved_date) hist.push({ y: YR(p.dissolved_date), t: `${p.dissolved_date} 해산` }); }
    const rel = [];
    (LINT[o] || []).forEach((e) => rel.push({ n: e.f, kind: '전신', y: YR(e.when) }));
    (LINF[o] || []).forEach((e) => rel.push({ n: e.t, kind: '후신', y: YR(e.when) }));
    if (!ms.length && !hist.length && !rel.length) return '';
    const W = 640, L = 22, R = 618, x = (y) => L + (Math.max(2006, Math.min(2026, y)) - 2006) / 20 * (R - L);
    const lane0 = 34, relLane = 92, H = rel.length ? 118 + rel.length * 4 : 84;
    const stack = {};
    const mk = ms.sort((a, b) => a.y - b.y).map((m) => { const n = (stack[m.y] = (stack[m.y] || 0) + 1) - 1; return { ...m, cx: x(m.y), cy: lane0 - n * 11 + 14 }; });
    let g = `<line x1="${L}" y1="${lane0 + 22}" x2="${R}" y2="${lane0 + 22}" stroke="var(--line)"/>`;
    for (let y = 2006; y <= 2026; y += 2) g += `<line x1="${x(y)}" y1="${lane0 + 19}" x2="${x(y)}" y2="${lane0 + 25}" stroke="var(--line)"/>` + (y % 4 === 2 ? `<text x="${x(y)}" y="${lane0 + 38}" font-size="12" text-anchor="middle" fill="var(--mute)">${y}</text>` : '');
    if (mk.length > 1) g += `<polyline class="trj-path" points="${mk.map((m) => `${m.cx},${m.cy}`).join(' ')}" fill="none" stroke="var(--accent)" stroke-opacity=".45" stroke-width="1.2"/>`;
    hist.filter((h) => h.y).forEach((h) => { const hx = x(h.y), cy = lane0 + 22; g += `<path class="mk trh" d="M${hx},${cy - 5}L${hx + 5},${cy}L${hx},${cy + 5}L${hx - 5},${cy}Z" fill="var(--mute)" data-y="${h.y}"><title>${esc(h.t)}${h.y < 2006 ? ' (2006년 이전 · 왼쪽 끝에 표시)' : ''}</title></path>`; });
    mk.forEach((m) => { g += `<circle class="mk trm" cx="${m.cx}" cy="${m.cy}" r="4.5" data-k="${m.ik}" data-y="${m.y}" fill="${m.kd === 'd' ? 'var(--accent)' : 'var(--panel)'}" stroke="var(--accent)" stroke-width="1.5"><title>${esc(m.tip)} · 누르면 아래 기록으로 이동</title></circle>`; });
    rel.forEach((r, n) => { const rm = orgMarks(r.n), ys = rm.map((m) => m.y).concat(r.y ? [r.y] : []), yy = relLane + n * 14;
      if (!ys.length) return; const a = x(Math.min(...ys)), b = x(Math.max(...ys));
      g += `<g class="mk trl" data-n="${esc(r.n)}" opacity=".55"><line x1="${a}" y1="${yy}" x2="${Math.max(b, a + 4)}" y2="${yy}" stroke="var(--mute)" stroke-dasharray="3 3"/>` +
        rm.map((m) => `<circle cx="${x(m.y)}" cy="${yy}" r="3" fill="${m.kd === 'd' ? 'var(--mute)' : 'none'}" stroke="var(--mute)"/>`).join('') +
        `<text x="${Math.min(R - 4, b + 8)}" y="${yy + 4}" font-size="12" fill="var(--mute)" text-anchor="${b > R - 120 ? 'end' : 'start'}">${r.kind} · ${esc(r.n)}</text><title>${r.kind} ${esc(r.n)} · 누르면 그 단체 프로필로 이동</title></g>`; });
    g += `<line class="trj-head" x1="${L}" y1="6" x2="${L}" y2="${lane0 + 26}" stroke="var(--strong)" stroke-width="1.5" opacity="0"/>`;
    return `<div class="trj"><div class="trj-h"><b>20년 활동 궤적 <span class="muted" style="font-weight:400">2006~2026</span></b><span><button type="button" class="btn sm" data-trp="1" style="min-height:30px;padding:2px 10px">▶ 궤적 재생</button> <button type="button" class="lk" data-trf="1" style="font-size:12px">연대체 흐름에서 보기</button></span></div>` +
      `<div class="trj-k">● 직접 활동 · ○ 연대체 명단·기증 등재 · ◆ 조직 연혁</div>` +
      `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o)}의 2006~2026년 활동 궤적">${g}</svg>` +
      (rel.length ? '<p class="trj-n">전신·후신 기록은 참고용 점선이며 이 단체 횟수에 합산하지 않습니다.</p>' : '') + '</div>';
  }
  function bindTraj(P, o) {
    const sv = P.querySelector('.trj svg'); if (!sv) return;
    sv.querySelectorAll('.trm').forEach((c) => c.addEventListener('click', () => showRecIssue(c.dataset.k)));
    sv.querySelectorAll('.trl').forEach((g) => g.addEventListener('click', () => openOrg(g.dataset.n, M.issue)));
    const fb = P.querySelector('[data-trf]'); if (fb) fb.addEventListener('click', () => { closeRel(); cfTab('anim'); $('cf-sec').scrollIntoView({ behavior: 'smooth', block: 'start' }); if (window.OT_flowFocus) window.OT_flowFocus(o); });
    const pb = P.querySelector('[data-trp]'); if (!pb) return;
    pb.addEventListener('click', () => {
      const marks = [...sv.querySelectorAll('.trm,.trh')], head = sv.querySelector('.trj-head'), path = sv.querySelector('.trj-path');
      const L = 22, R = 618, t0 = performance.now(), D2 = REDUCED ? 1 : 2500;
      marks.forEach((m) => { m.style.opacity = '.15'; });
      let len = 0; if (path) { len = path.getTotalLength(); path.style.strokeDasharray = len; path.style.strokeDashoffset = len; }
      head.setAttribute('opacity', '.8');
      const tick = (now) => { const u = Math.min(1, (now - t0) / D2), hx = L + u * (R - L), y = 2006 + u * 20;
        head.setAttribute('x1', hx); head.setAttribute('x2', hx);
        marks.forEach((m) => { if (+m.dataset.y <= y || (+m.dataset.y < 2006)) m.style.opacity = '1'; });
        if (path) { const pts = path.getAttribute('points').split(' ').map((p) => +p.split(',')[0]); const last = pts.filter((px) => px <= hx).length;
          path.style.strokeDashoffset = last >= pts.length ? 0 : len * (1 - Math.max(0, last - 1) / Math.max(1, pts.length - 1)); }
        if (u < 1) requestAnimationFrame(tick); else { head.setAttribute('opacity', '0'); marks.forEach((m) => { m.style.opacity = ''; }); if (path) path.style.strokeDashoffset = 0; } };
      requestAnimationFrame(tick);
    });
  }

  function render() {
    const issue = curIssue();
    renderStats(); renderTabs(); renderTimeline(issue); renderField(issue);
  }

  function renderStats() {
    const orgs = new Set(D.records.filter((r) => r.stance === '부합').map((r) => r.org));
    const total = Object.values(EV).reduce((a, b) => a + Object.keys(b).length, 0);
    const mem = Object.values(MEM).length;
    $('stats').innerHTML = [['사건', D.issues.length], ['단체', orgs.size], ['직접 활동', total], ['연대체 가입', mem], ['출처', Object.keys(D.sources).length]]
      .map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
    $('foot-note').textContent = D.note || '';
  }

  function renderTabs() {
    $('tabs').innerHTML = Object.entries(SECTIONS).map(([k, s]) =>
      `<button type="button" class="tab" data-sec="${k}" aria-pressed="${k === st.sec}"><b>${esc(s.title)}</b><span>${esc(s.sub)} ${issuesOf(k).length}개</span></button>`).join('');
    $('tabs').querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => { st.sec = b.dataset.sec; render(); }));
    window.onresize ||= (() => { let t; return () => { clearTimeout(t); t = setTimeout(render, 200); }; })();
  }

  function renderTimeline(issue) {
    const list = issuesOf(st.sec);
    document.querySelectorAll('.seg button[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === st.view)));
    $('view-year').hidden = st.view !== 'year';
    $('view-flow').hidden = st.view !== 'flow';
    $('tl-hint').textContent = st.view === 'year' ? '연도를 누르면 그해 발생한 사건이 아래에 나옵니다' : '사건별로 이어진 기간을 한눈에 봅니다';

    // 연도별
    const selYear = st.year[st.sec] ?? issue.start;
    const starts = [...new Set(list.map((i) => i.start))].sort((a, b) => a - b);
    let h = '<div class="axis"></div>';
    for (let y = Y0 + 1; y < Y1; y++) h += `<div class="tick" style="left:${pos(y)}"></div>`;
    h += `<div class="edge" style="left:0">${Y0}</div><div class="edge" style="right:0">${Y1 - 1}</div>`;
    const end = issue.open ? Y1 : endOf(issue) + 1;
    h += `<div class="span${issue.open ? ' open' : ''}" style="left:${pos(issue.start)};width:${((end - issue.start) / (Y1 - Y0) * 100).toFixed(3)}%"></div>`;
    h += `<div class="span-lab" style="left:${pos((issue.start + end) / 2)}">${issue.open ? issue.start + '~' : issue.start === endOf(issue) ? issue.start : issue.start + '–' + endOf(issue)}</div>`;
    starts.forEach((y) => {
      const n = list.filter((i) => i.start === y).length, on = y === selYear;
      const d = on ? 16 : n > 1 ? 13 : 10;
      h += `<button type="button" class="yr${n > 1 ? ' multi' : ''}" data-year="${y}" aria-pressed="${on}" aria-label="${y}년 사건 ${n}개" style="left:${pos(y + 0.5)}"><span class="lab">${y}</span><span class="dot" style="width:${d}px;height:${d}px;margin-top:${(16 - d) / 2}px"></span></button>`;
    });
    $('tl').innerHTML = h;
    $('tl').querySelectorAll('.yr').forEach((b) => b.addEventListener('click', () => {
      const y = +b.dataset.year, idx = list.filter((i) => i.start === y);
      st.year[st.sec] = y;
      if (!idx.some((i) => i.key === issue.key)) st.issue[st.sec] = idx[0].key;
      st.org = null; render();
    }));
    const chipList = list.filter((i) => i.start === selYear);
    $('chips').innerHTML = `<span class="dim" style="font-size:14px;margin-right:4px">${selYear}년 발생 사건 ${chipList.length}개</span>` +
      chipList.map((i) => `<button type="button" class="chip" data-k="${i.key}" aria-pressed="${i.key === issue.key}">${esc(i.short)}<small>${esc(i.period)}</small></button>`).join('');
    $('chips').querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => { st.issue[st.sec] = b.dataset.k; st.org = null; render(); }));

    // 사건 흐름
    let f = '<div class="frow headr"><span></span>';
    for (let y = Y0; y < Y1; y++) f += `<span>${y % 2 === 0 ? String(y).slice(2) : ''}</span>`;
    f += '<span></span></div>';
    list.forEach((i) => {
      const on = i.key === issue.key, last = i.open ? Y1 - 1 : endOf(i), yc = YEARCOUNT[i.key] || {};
      const mx = Math.max(1, ...Object.values(yc));
      f += `<button type="button" class="frow" data-k="${i.key}" aria-pressed="${on}" aria-label="${esc(i.name)} ${esc(i.period)}"><span class="nm">${esc(i.short)}</span>`;
      for (let y = Y0; y < Y1; y++) {
        if (y >= i.start && y <= last) {
          const a = 0.16 + 0.84 * ((yc[y] || 0) / mx);
          f += `<span class="cell" style="background:rgba(var(--rgb),${a.toFixed(2)})${on ? ';outline:1px solid var(--accent);outline-offset:-1px' : ''}" title="${y}년 기록 ${yc[y] || 0}건"></span>`;
        } else f += '<span class="cell"></span>';
      }
      f += `<span class="pd">${esc(i.period)}</span></button>`;
    });
    $('flow').innerHTML = f;
    $('flow').querySelectorAll('.frow[data-k]').forEach((b) => b.addEventListener('click', () => {
      st.issue[st.sec] = b.dataset.k; st.year[st.sec] = ISSUE[b.dataset.k].start; st.org = null; render();
    }));
  }

  const mobile = () => window.innerWidth < 640;
  function layout(items, seed, H) {
    const W = 1000;
    const total = items.reduce((a, o) => a + o.w, 0) || 1;
    for (let fill = Math.min(0.34, 0.05 + 0.035 * items.length); fill > 0.05; fill *= 0.85) {
      const k = Math.sqrt((W * H * fill) / (Math.PI * total)), r1 = rnd(seed), placed = [];
      let ok = true;
      for (const o of items) {
        const r = Math.max(mobile() ? 26 : 16, Math.min(120, Math.sqrt(o.w) * k));
        let best = null;
        for (let t = 0; t < 900 && !best; t++) {
          const x = r + r1() * (W - 2 * r), y = r + r1() * (H - 2 * r);
          if (placed.every((p) => Math.hypot(p.x - x, p.y - y) > p.r + r + 6)) best = { x, y };
        }
        if (!best) { ok = false; break; }
        placed.push({ ...o, r, x: best.x, y: best.y });
      }
      if (ok) return placed;
    }
    return [];
  }

  // ── 단체 프로필 · 통합 타임라인 ─────────────────────
  let PROF = {};  // 정규화한 이름 → 프로필
  const pkey = (s) => String(s || '').replace(/[\s·.ㆍ_()]/g, '');
  const profileOf = (o) => PROF[pkey(o)] || null;
  const knownOrg = (n) => { const p = PROF[pkey(n)]; const cand = [n, p && p.org_name].filter(Boolean); return cand.find((x) => SECOF[x] || KIDS[x] || UMEM[x] || UOF[x]) || null; };
  const STATUS = { active: ['활동 중', 'ok'], dissolved: ['해산', 'gone'], renamed: ['개명·전환', 'ren'] };
  const fmtDate = (d) => (d ? String(d).replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$1.$2.$3').replace(/^(\d{4})-(\d{2})$/, '$1.$2') : '');
  const ext = (u, t) => (u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${t || '출처'} ↗</a>` : '');
  const TL = { f: 'all', o: 'desc' };
  function timelineItems(o) {
    const p = profileOf(o), items = [];
    (p && p.history || []).forEach((h) => items.push({ k: 'h', d: String(h.date || ''), h }));
    const by = {};
    D.records.filter((r) => r.org === o && r.stance === '부합').forEach((r) => {
      const key = MEMT(r.type) ? 'm' + r.id : r.issue + '|' + (r.date && FULL.test(r.date) ? r.date : 'x' + r.source);
      (by[key] ||= []).push(r);
    });
    Object.values(by).forEach((rs) => items.push({ k: MEMT(rs[0].type) ? 'm' : 'a', d: rs[0].date || '', rs }));
    const sk = (d) => (/^\d{4}/.test(d) ? (d + '-00-00').slice(0, 10) : '');
    items.sort((a, b) => { const x = sk(a.d), y = sk(b.d); if (!x || !y) return (x ? -1 : 1) * (x === y ? 0 : 1); return TL.o === 'desc' ? y.localeCompare(x) : x.localeCompare(y); });
    return items;
  }
  function profileInfoHtml(o) {
    const p = profileOf(o);
    let h = '';
    if (p) {
      const s = STATUS[p.status] || null;
      h += `<div class="pf-head"><span class="over">단체 프로필</span>${s ? ` <span class="st ${s[1]}">${s[0]}</span>` : ''}</div>`;
      if (p.aliases && p.aliases.length) h += `<div class="pf-al muted">다른 이름 · ${p.aliases.map(esc).join(', ')}</div>`;
      const g = [];
      if (p.founded_date) g.push(['설립', fmtDate(p.founded_date)]);
      if (p.dissolved_date) g.push(['해산', fmtDate(p.dissolved_date)]);
      const r = p.representative;
      if (r && r.name) g.push(['공식 대표자', `${esc(r.name)}${r.title ? ' ' + esc(r.title) : ''}${r.as_of ? ` · ${esc(fmtDate(r.as_of))} 기준` : ''} ${ext(r.source_url)}${r.note ? `<br><small class="muted">${esc(r.note)}</small>` : ''}`]);
      if (p.official_url) g.push([/wikipedia\.org/.test(p.official_url) ? '참고 자료' : '공식 홈페이지', ext(p.official_url, /wikipedia\.org/.test(p.official_url) ? '위키백과' : p.official_url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))]);
      if (g.length) h += `<dl class="pf-grid">${g.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
    }
    return h;
  }
  // 상설 연합 소속 + 조직 계보 (전신·후신·합당·분화). 계보는 양방향으로 연결
  function linkageHtml(o) {
    let h = '';
    const chip = (n) => { const k = knownOrg(n); return k ? `<button type="button" class="lch" data-go="${esc(k)}">${esc(n)}</button>` : `<span class="lch off" title="이 사이트에 활동 기록이 없는 단체">${esc(n)}</span>`; };
    const ups = UOF[o] || [];
    if (ups.length) h += `<div class="pf-sec">상설 연합 소속</div>` + ups.map(({ u, sub, url }) => `<div class="lrow"><span class="lk2"><span class="rt u">${esc(sub.replace('상설 연합 ', ''))}</span></span><span class="lv">${chip(u)} ${ext(url, '근거')}</span></div>`).join('');
    if (UMEM[o]) h += `<div class="relrow muted" style="margin-top:6px">상설 연합 회원 ${UMEM[o].length}곳 · 왼쪽 관계도와 전체 등록 조직도에서 볼 수 있습니다.</div>`;
    const me = `<span class="lch me">${esc(o)}</span>`;
    const rows = [];
    (LINT[o] || []).forEach((e) => rows.push(['전신', `${chip(e.f)}<i>→</i>${me}`, e]));
    (LINF[o] || []).forEach((e) => rows.push(['후신', `${me}<i>→</i>${chip(e.t)}`, e]));
    const p = profileOf(o), L = p && p.lineage || {}, seen = new Set(rows.map((r) => r[2].f + '>' + r[2].t));
    const addP = (list, lab, dir) => (list || []).forEach((n) => { const key = dir ? n + '>' + o : o + '>' + n; if (!seen.has(key) && ![...seen].some((x) => x.includes(n))) rows.push([lab, dir ? `${chip(n)}<i>→</i>${me}` : `${me}<i>→</i>${chip(n)}`, null]); });
    addP(L.merged_from, '합당 전신', 1); addP(L.split_from, '분리 전신', 1); addP(L.predecessors, '전신', 1); addP(L.successors, '후신', 0);
    if (rows.length) h += `<div class="pf-sec">조직 계보</div>` + rows.map(([k, v, e]) => `<div class="lrow"><span class="lk2">${k}</span><span class="lv">${v}${e ? `<small class="muted lsub">${esc(e.sub)}${e.when ? ' · ' + esc(e.when) : ''}</small>${ext(e.url, '근거')}` : ''}</span></div>`).join('');
    return h;
  }
  function timelineHtml(o) {
    let h = '';
    const items = timelineItems(o);
    const nh = items.filter((x) => x.k === 'h').length, na = items.length - nh;
    h += `<div class="tl-top"><span class="muted" style="font-size:13px">조직 연혁과 사건 활동을 날짜순으로 합쳤습니다</span><span class="tl-ctl"><span class="seg sm" role="group" aria-label="타임라인 필터">${[['all', `전체 ${items.length}`], ['h', `조직 연혁 ${nh}`], ['a', `활동 기록 ${na}`]].map(([k, t]) => `<button type="button" data-tf="${k}" aria-pressed="${TL.f === k}">${t}</button>`).join('')}</span><span class="seg sm" role="group" aria-label="정렬">${[['desc', '최신순'], ['asc', '오래된순']].map(([k, t]) => `<button type="button" data-to="${k}" aria-pressed="${TL.o === k}">${t}</button>`).join('')}</span></span></div>`;
    const shown = items.filter((x) => TL.f === 'all' || (TL.f === 'h' ? x.k === 'h' : x.k !== 'h'));
    h += shown.length ? `<ol class="ptl">${shown.map((x) => {
      if (x.k === 'h') return `<li class="t-h"><span class="mk" aria-hidden="true"></span><div class="td">${esc(fmtDate(x.d))} · 조직 연혁</div><div>${esc(x.h.event)}</div>${x.h.source_url ? `<div class="ts">${ext(x.h.source_url)}</div>` : ''}</li>`;
      const r0 = x.rs[0], iss = ISSUE[r0.issue], s = D.sources[r0.source];
      const badge = `<button type="button" class="ib" data-iss="${r0.issue}" title="이 사건으로 이동">${esc(iss.short)}</button>`;
      if (x.k === 'm') return `<li class="t-a m"><span class="mk" aria-hidden="true"></span><div class="td">${x.d ? esc(fmtDate(x.d)) + ' 기준' : '기준일 미확인'} · ${esc(r0.type)}</div><div>${badge} <span class="muted">${esc(memLabel(r0))}</span></div><div class="ts">${ext(s.url, esc(s.outlet) + ' · ' + esc(s.title))}</div></li>`;
      const srcs = [...new Set(x.rs.map((r) => r.source))].map((k) => { const t = D.sources[k]; return `${srcText(t)}<div class="ts">${ext(t.url, esc(t.outlet) + ' · ' + esc(t.title))}</div>`; }).join('');
      return `<li class="t-a"><span class="mk" aria-hidden="true"></span><div class="td">${x.d && FULL.test(x.d) ? esc(fmtDate(x.d)) : '날짜 미확인'} · ${esc([...new Set(x.rs.map((r) => r.type))].join('/'))}</div><div>${badge}</div>${srcs}</li>`;
    }).join('')}</ol>` : '<div class="muted" style="font-size:14px;padding:8px 0">표시할 기록이 없습니다.</div>';
    return h;
  }
  // 프로필 영역 안의 버튼 연결. redraw: 필터·정렬을 바꿨을 때 다시 그리는 함수
  function bindProfile(box, redraw, onOrg, onIssue) {
    box.querySelectorAll('[data-tf]').forEach((b) => b.addEventListener('click', () => { TL.f = b.dataset.tf; redraw(); }));
    box.querySelectorAll('[data-to]').forEach((b) => b.addEventListener('click', () => { TL.o = b.dataset.to; redraw(); }));
    box.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => onOrg(b.dataset.go)));
    box.querySelectorAll('[data-iss]').forEach((b) => b.addEventListener('click', () => onIssue(b.dataset.iss)));
  }
  const goIssue = (o, ik) => {
    const i = ISSUE[ik]; st.sec = i.section; st.issue[i.section] = ik; st.year[i.section] = i.start;
    if (SECOF[o]) st.org = o;
    render(); $('field').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // ── 지역별 보기 ─────────────────────────────────────
  // 단체명에 들어 있는 지명(시·도, 시·군·구)으로 광역 단위를 자동 분류. 가장 앞에 나오는 지명을 기준으로 함
  const RG = {
    서울: '서울|종로|용산|성동|광진|동대문|중랑|성북|강북|도봉|노원|은평|서대문|마포|양천|강서|구로|금천|영등포|동작구|동작지역|관악|서초|강남|송파|강동',
    부산: '부산|부경|해운대|사하구|사상구|동래|연제|영도구|기장군|금정',
    대구: '대구|대경|달서|달성군',
    인천: '인천|부평|계양|미추홀|강화군|강화도|강화지역',
    광주: '광주|광전|광산구',
    대전: '(?<![연반])대전(?!환)|대덕',
    울산: '울산|울주',
    세종: '세종',
    경기: '경기|수원|성남|고양(?!이)|용인|부천|안산|안양|남양주|화성|평택|의정부|시흥|파주|김포|광명|군포|하남|오산|이천|안성|의왕|양주|포천|여주|동두천|과천|구리|가평|양평|연천',
    강원: '강원|춘천|원주|강릉|동해|태백|속초|삼척|홍천|횡성|영월|평창|정선군|정선지역|철원|화천|양구|양양',
    충북: '충북|청주|충주|제천|보은군|옥천|영동군|영동지역|증평|진천|괴산|단양',
    충남: '충남|천안|공주시|보령|아산|서산|논산|계룡|당진(?!주)|금산|부여군|서천|청양|홍성|태안',
    전북: '전북|전주|군산|익산|정읍|남원|김제|완주군|진안|무주|임실|순창|고창|부안',
    전남: '전남|목포|여수|순천|나주|광양|담양|곡성|구례|고흥|보성|화순|장흥|강진|해남|영암|무안|함평|영광군|영광지역|장성군|완도|진도군|신안',
    경북: '경북|포항|경주|김천|안동|구미|영주|영천|문경|경산|군위|의성|청송|영덕|청도|성주|칠곡|예천|울진|울릉',
    경남: '경남|창원|마산|진주|통영|사천|김해|밀양|거제|양산|의령|함안|창녕|남해|하동|산청군|산청지역|함양|거창|합천',
    제주: '제주|서귀포'
  };
  const RG_TOK = [];
  Object.entries(RG).forEach(([r, s]) => s.split('|').forEach((t) => RG_TOK.push([t, r])));
  RG_TOK.sort((a, b) => b[0].replace(/\(.*\)/, '').length - a[0].replace(/\(.*\)/, '').length);
  const RG_RE = new RegExp(RG_TOK.map(([t]) => `(${t})`).join('|'), 'g');
  const RG_CACHE = {};
  const NAT = '전국 단위', ABROAD = '해외', UNK = '지역 미상', EXTRA = [NAT, ABROAD, UNK];
  let REGOV = {};  // 소재지 조사 결과 {단체명: [시도|전국|해외, 근거URL]} — 이름 기반 자동 분류보다 우선
  const regionOf = (o) => {
    if (o in RG_CACHE) return RG_CACHE[o];
    RG_RE.lastIndex = 0; const m = RG_RE.exec(o);
    const ov = REGOV[o];
    if (ov) return (RG_CACHE[o] = ov[0] === '전국' ? NAT : ov[0] === '해외' ? ABROAD : ov[0]);
    let r = UNK;
    if (m) { const gi = m.slice(1).findIndex((x) => x !== undefined); r = RG_TOK[gi][1]; }
    return (RG_CACHE[o] = r);
  };
  let MAP = null;
  const loadMap = () => MAP ? Promise.resolve(MAP) : fetch('korea.json').then((r) => r.json()).then((m) => (MAP = m));
  const LABEL_FIX = { 전남: [6, 20], 서울: [-6, -4], 인천: [-16, 4], 경기: [10, 22], 대전: [0, 2], 세종: [-8, -8], 광주: [0, 0], 대구: [0, 0], 울산: [6, 0], 부산: [6, 4] };
  function regionData(issue) {
    const ik = issue.key, by = {};
    const add = (o, kind) => { const r = regionOf(o); (by[r] ||= { dir: [], mem: [] })[kind].push(o); };
    orgsIn(ik).forEach((o) => add(o, 'dir'));
    memOf(ik).forEach((o) => add(o, 'mem'));
    return by;
  }
  function mapSvg(by, sel, cls) {
    const max = Math.max(1, ...MAP.regions.map((g) => (by[g.name] ? by[g.name].dir.length + by[g.name].mem.length : 0)));
    let s = `<svg class="kmap ${cls || ''}" viewBox="-10 -6 ${MAP.w + 20} ${MAP.h + 12}" role="group" aria-label="지역 지도">`;
    MAP.regions.forEach((g) => {
      const b = by[g.name], n = b ? b.dir.length + b.mem.length : 0;
      const a = n ? (0.14 + 0.66 * Math.sqrt(n / max)).toFixed(2) : '0.04';
      s += `<path d="${g.d}" class="rg${g.name === sel ? ' sel' : ''}${n ? '' : ' none'}" data-r="${g.name}" style="fill:rgba(var(--rgb),${a})" tabindex="0" role="button" aria-label="${g.name} 단체 ${n}곳"><title>${g.name} · 단체 ${n}곳</title></path>`;
    });
    MAP.regions.forEach((g) => {
      const b = by[g.name], n = b ? b.dir.length + b.mem.length : 0, f = LABEL_FIX[g.name] || [0, 0];
      const x = g.lx + f[0], y = g.ly + f[1];
      s += `<text class="rl${n ? '' : ' none'}" x="${x}" y="${y}" text-anchor="middle">${g.name}<tspan x="${x}" dy="13">${n || ''}</tspan></text>`;
    });
    return s + '</svg>';
  }
  function renderGeo(issue) {
    const box = $('geo-field');
    loadMap().then(() => {
      if (st.group !== 'region') return;
      const by = regionData(issue);
      const tot = (r) => (by[r] ? by[r].dir.length + by[r].mem.length : 0);
      const regs = MAP.regions.map((g) => g.name).filter((r) => tot(r)).sort((a, b) => tot(b) - tot(a));
      box.innerHTML = `<div class="geo-wrap"><div class="geo-map">${mapSvg(by, null)}</div><div class="geo-side">` +
        `<p class="muted" style="font-size:13px;margin:0 0 10px">지역을 누르면 그 지역 단체 목록이 열립니다. 색이 진할수록 단체가 많습니다.</p>` +
        `<div class="geo-ex">${EXTRA.map((r) => `<button type="button" class="btn geo-nat" data-r="${r}">${r} ${tot(r)}곳 →</button>`).join('')}</div>` +
        `<div class="mchips" style="margin-top:12px">${regs.map((r) => `<button type="button" class="mchip" style="border-style:solid" data-r="${r}">${r} ${tot(r)}</button>`).join('')}</div>` +
        `<p class="muted" style="font-size:12px;margin:12px 0 0">지역은 소재지 조사 결과(근거가 있는 경우 단체 팝업에 링크)를 먼저 쓰고, 없으면 단체명에 들어 있는 지명으로 자동 분류했습니다. 전국 단위로 활동하는 단체는 '${NAT}', 소재를 확인하지 못한 단체는 '${UNK}'에 모았습니다.</p></div></div>`;
      box.querySelectorAll('[data-r]').forEach((el) => {
        const f = () => openGeo(el.dataset.r, issue);
        el.addEventListener('click', f);
        el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } });
      });
    });
  }
  const G = { region: null, issue: null, ret: null };
  function openGeo(region, issue) {
    G.region = region; G.issue = issue; G.ret = document.activeElement;
    $('geo').hidden = false; document.body.style.overflow = 'hidden';
    $('geo-body').classList.remove('split');
    drawGeo(true);
    requestAnimationFrame(() => { $('geo').classList.add('show'); setTimeout(() => $('geo-body').classList.add('split'), REDUCED ? 0 : 140); });
    setTimeout(() => $('geo-close').focus(), 0);
  }
  function closeGeo() {
    $('geo').classList.remove('show'); document.body.style.overflow = '';
    setTimeout(() => { $('geo').hidden = true; }, 160);
    if (G.ret && G.ret.focus) G.ret.focus();
  }
  function drawGeo(first) {
    const by = regionData(G.issue), b = by[G.region] || { dir: [], mem: [] }, ik = G.issue.key;
    $('geo-name').textContent = `${G.region} · 단체 ${b.dir.length + b.mem.length}곳`;
    $('geo-issue').textContent = `${G.issue.name} · ${G.issue.period}`;
    const cnt = (r) => (by[r] ? by[r].dir.length + by[r].mem.length : 0);
    $('geo-map').innerHTML = mapSvg(by, G.region, 'pop') + `<div class="geo-ex">${EXTRA.map((r) => `<button type="button" class="btn geo-nat" data-r="${r}"${G.region === r ? ' aria-pressed="true"' : ''}>${r} ${cnt(r)}곳</button>`).join('')}</div>`;
    $('geo-map').querySelectorAll('[data-r]').forEach((el) => {
      const f = () => { if (el.dataset.r !== G.region) { G.region = el.dataset.r; drawGeo(false); } };
      el.addEventListener('click', f);
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } });
    });
    const dir = b.dir.map((o) => ({ o, n: nAll(o, ik), u: 0 })).sort((x, y) => y.n - x.n || x.o.localeCompare(y.o, 'ko'));
    const mem = b.mem.slice().sort((x, y) => x.localeCompare(y, 'ko'));
    const total = dir.length + mem.length;
    const step = REDUCED ? 0 : Math.min(32, 1400 / Math.max(1, total)), base = first && !REDUCED ? 420 : 60;
    let k = 0;
    const line = (html, cls) => `<div class="gl ${cls || ''}" style="animation-delay:${Math.round(base + (k++) * step)}ms">${html}</div>`;
    const up = (o) => { if (!PAR[o]) return ''; const r = rootOf(o); return ` <span class="gu">${esc(r)} ${pathTo(o).some((x) => REL[x] && REL[x].t === 'a') ? '가맹' : '산하'}</span>`; };
    let h = line(`<span class="gp">$</span> 지역=${esc(G.region)} · 사건=${esc(G.issue.short)}`, 'cmd');
    h += dir.map((d) => line(`<button type="button" class="go" data-o="${esc(d.o)}"><span class="gn">${esc(d.o)}</span>${up(d.o)}<span class="gc">${d.n}회</span></button>`)).join('');
    if (mem.length) {
      h += line(`<span class="gp">#</span> 연대체 명단에만 등재된 단체 ${mem.length}곳 (활동 횟수 미반영)`, 'cmd sub');
      h += mem.map((o) => line(`<button type="button" class="go" data-o="${esc(o)}"><span class="gn">${esc(o)}</span>${up(o)}<span class="gc">명단 등재</span></button>`)).join('');
    }
    h += line(`<span class="gp">✓</span> ${total}곳 · 참여 기록 합계 ${dir.reduce((x, d) => x + d.n, 0)}회<span class="gcur" aria-hidden="true"></span>`, 'cmd done');
    $('geo-list').innerHTML = h;
    $('geo-list').scrollTop = 0;
    $('geo-list').querySelectorAll('.go').forEach((el) => el.addEventListener('click', () => { closeGeo(); setTimeout(() => openOrg(el.dataset.o, G.issue), 170); }));
  }
  function bindGeo() {
    $('geo-close').addEventListener('click', closeGeo);
    $('geo').addEventListener('click', (e) => { if (e.target === $('geo')) closeGeo(); });
    document.addEventListener('keydown', (e) => {
      if ($('geo').hidden) return;
      if (e.key === 'Escape') closeGeo();
      if (e.key === 'Tab') {
        const f = [...$('geo-box').querySelectorAll('button,a,[tabindex="0"]')].filter((x) => x.offsetParent !== null || x.closest('svg'));
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });
  }

  // ── 최상위 조직 보기 ────────────────────────────────
  const rootOf = (o) => { let x = o, n = 0; while (PAR[x] && n++ < 20) x = PAR[x]; return x; };
  const pathTo = (o) => { const p = [o]; let x = o, n = 0; while (PAR[x] && n++ < 20) { x = PAR[x]; p.unshift(x); } return p; };
  const subtree = (o) => (KIDS[o] || []).flatMap((c) => [c, ...subtree(c)]);
  const viaAff = (o, root) => pathTo(o).slice(pathTo(o).indexOf(root) + 1).some((x) => REL[x] && REL[x].t === 'a');
  const actIn = (o, ik) => nEv(o, ik) || nUnd(o, ik) || isMem(o, ik);
  const dirIn = (o, ik) => nEv(o, ik) || nUnd(o, ik);
  const shortName = (o) => {
    const p = PAR[o]; if (!p) return o;
    const k = (s) => s.replace(/[\s·.ㆍ_]/g, '');
    if (k(o).startsWith(k(p)) && k(o).length > k(p).length + 1) {
      let i = 0, j = 0; const kp = k(p);
      while (j < kp.length && i < o.length) { if (/[\s·.ㆍ_]/.test(o[i])) { i++; continue; } i++; j++; }
      return o.slice(i).replace(/^[\s·.ㆍ_]+/, '') || o;
    }
    return o;
  };
  function rootItems(issue) {
    const ik = issue.key, by = {};
    orgsIn(ik).forEach((o) => { (by[rootOf(o)] ||= new Set()).add(o); });
    return Object.entries(by).map(([r, set]) => {
      const sub = [...set].filter((o) => o !== r);
      const aff = sub.filter((o) => viaAff(o, r)).length;
      return { name: r, n: nAll(r, ik), u: 0, d: sub.length - aff, a: aff, rel: sub.length, kids: !!KIDS[r] };
    });
  }

  // 단체명 줄바꿈 후보: 지역·수식어 뒤, 조직 단위 앞 (그 외 글자 중간에서는 끊지 않음)
  const PRE = ['국가보안법','전국','한국','서울','부산','대구','인천','광주','대전','울산','세종','경기','강원','충북','충남','전북','전남','경북','경남','제주','광전','대경','부경','중부','남부','북부','서부','동부','민주화','민주','민족','자주','통일','평화','진보','참교육','노후','청년','여성','건강권','6·15','4·16','5·18','남북','동성애','차별금지법','기독교','여의도','박근혜','윤석열','이명박','문재인'];
  const SUF = ['기념사업회','계승사업회','반대','교회','감리회','총연합회','정권','퇴진','즉각','사업회','연구소','연구회','연구원','연합회','총연합','총연맹','연맹','연합','연대','위원회','협의회','운동본부','본부','운동','공동행동','국민행동','비상행동','부산행동','행동','노동조합','노조','센터','단체','모임','동지회','여성회','농민회','시민회의','회의','네트워크','협회','재단','유니온','동아리','언론','역사문화','교류','희망','실현','보건의료','추모','시민','국민','변호사','교사','학부모회'];
  const esr = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const RE_PRE = new RegExp('(' + PRE.sort((a, b) => b.length - a.length).map(esr).join('|') + ')', 'g');
  const RE_SUF = new RegExp('(' + SUF.sort((a, b) => b.length - a.length).map(esr).join('|') + ')', 'g');
  const RE_WI = /(을|를)?위한|(?<=[가-힣]{2})(을|를|며|하는|에서)(?=[가-힣]{2})/g;
  const softBreak = (name) => name.split(' ').map((w) => {
    if (w.length <= 4) return w;
    const cut = new Set();
    for (const re of [RE_PRE, RE_WI]) { re.lastIndex = 0; let m; while ((m = re.exec(w))) cut.add(m.index + m[0].length); }
    RE_SUF.lastIndex = 0; let m;
    while ((m = RE_SUF.exec(w))) cut.add(m.index);
    let ok = [...cut].filter((i) => i >= 2 && i <= w.length - 2).sort((a, b) => a - b);
    // 한 글자 조각이 생기면 그 앞의 끊는 자리를 없애 앞 조각에 붙임
    for (let k = 0; k < ok.length; k++) {
      const next = k + 1 < ok.length ? ok[k + 1] : w.length;
      if (next - ok[k] < 2) { ok.splice(k, 1); k--; }
    }
    let out = '', last = 0;
    ok.forEach((i) => { out += w.slice(last, i) + '​'; last = i; });
    return out + w.slice(last);
  }).join(' ');

  // 원 안에 이름이 다 들어가도록 글자 크기를 줄이고, 그래도 넘치면 줄 수를 제한(전체 이름은 말풍선에)
  function fitLabels(root) {
    requestAnimationFrame(() => root.querySelectorAll('.bub .bl').forEach((bl) => {
      const b = bl.parentElement; let fs = parseFloat(getComputedStyle(b).fontSize), n = 0;
      const over = () => bl.scrollHeight > bl.clientHeight + 1 || bl.scrollWidth > bl.clientWidth + 1;
      const MIN = mobile() ? 8.5 : 10;
      while (over() && fs > MIN && n++ < 16) { fs *= 0.92; b.style.fontSize = fs + 'px'; }  // 먼저 글자를 줄이고
      if (over() && mobile()) {  // 휴대폰: 횟수 줄을 빼고 이름만 → 그래도 안 되면 횟수만 (누르면 이름)
        const t = bl.textContent.split('\n'), cnt = t.length > 1 ? t.pop() : '';
        bl.textContent = t.join('\n');
        if (over() || b.classList.contains('subonly')) bl.textContent = b.classList.contains('subonly') ? '' : cnt;
        return;
      }
      if (over()) bl.classList.add('any');   // 그래도 안 되면 단어 중간 줄바꿈 허용
      if (over()) bl.classList.add('clip');  // 마지막으로 3줄까지만 (전체 이름은 말풍선)
    }));
  }
  function renderField(issue) {
    $('issue-over').textContent = `${SECTIONS[st.sec].title} · ${issue.period}`;
    $('issue-name').textContent = issue.name;
    $('issue-rule').textContent = issue.rule;
    document.querySelectorAll('#group-seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.g === st.group)));
    const flat = orgsIn(issue.key);
    $('issue-comp').innerHTML = flat.length ? compLine(issue.key) : '';
    if (st.sec === 'b') $('issue-comp').innerHTML = '<span>진보 진영 이슈에 나온 단체 중 이 사건 참여가 확인된 단체만 표시합니다.</span>' + (flat.length ? '<br>' + compLine(issue.key) : '');
    const geo = st.group === 'region', lst = st.group === 'all';
    $('field').hidden = geo || lst; $('geo-field').hidden = !geo; $('list-view').hidden = !lst;
    if (lst) {
      $('field-legend').textContent = '이 사건 참여 기록이 있는 모든 단체를 가나다순으로 모았습니다 · 순서는 순위가 아닙니다 · 단체를 누르면 프로필과 기록이 열립니다';
      $('others-box').hidden = true; $('members-box').hidden = true;
      if (!st.org || !inSection(st.org)) st.org = flat.slice().sort((a, b) => a.localeCompare(b, 'ko'))[0] || st.org;
      renderList(issue); return;
    }
    if (geo) {
      const mems0 = memOf(issue.key);
      $('issue-over').textContent += ` · 참여 단체 ${flat.length}곳`;
      $('field-legend').textContent = '색이 진할수록 해당 지역에 있는 참여 단체가 많습니다 · 숫자는 이 사건 참여 단체 수입니다';
      $('others-box').hidden = true; $('members-box').hidden = true;
      if (!st.org || !inSection(st.org)) st.org = flat.slice().sort((a, b) => nAll(b, issue.key) - nAll(a, issue.key))[0] || st.org;
      renderGeo(issue); return;
    }
    const grouped = st.group === 'root';
    let items = grouped ? rootItems(issue) : flat.map((o) => ({ name: o, n: nAll(o, issue.key), u: 0, d: 0, a: 0, rel: 0, kids: !!KIDS[o] }));
    items = items.map((o) => ({ ...o, sub: !o.n && !o.u, w: o.n || 0.6 }))
      .sort((a, b) => b.n - a.n || (b.d + b.a) - (a.d + a.a) || a.name.localeCompare(b.name, 'ko'));
    const mems = memOf(issue.key);
    $('issue-over').textContent += ` · 참여 단체 ${flat.length}곳` + (grouped ? ` · 최상위 조직 ${items.length}곳` : '');
    $('field-legend').textContent = grouped
      ? '원의 면적은 해당 단체의 이 사건 참여 횟수입니다(직접 활동·연대체 참가 포함, 같은 날 활동은 1회) · 속이 빈 점선 원은 단체 자체의 기록은 없고 산하·가맹 조직의 기록만 있는 경우입니다 · +숫자는 이 사건과 관련된 산하·가맹 조직 수입니다(흐린 배지는 전체 등록 수) · 산하 조직이 있는 원을 누르면 관계도가 열립니다'
      : '원의 면적은 이 사건 참여 횟수입니다(직접 활동·연대체 참가 포함, 같은 날 활동은 1회) · 작은 원은 이름이 가려져 있으니 눌러서 확인하세요';
    $('members-box').hidden = !mems.length;
    // 아카이브 기증 명단이 있는 사건(현재 윤석열 탄핵)에서만 기증 명단을 함께 안내
    const hasArch = mems.some((o) => (MEM[o + '\u0000' + issue.key] || []).some((r) => r.type === '아카이브 기증'));
    $('members-title').textContent = `연대체 명단${hasArch ? '·아카이브 기증 명단' : ''}에만 있는 단체 ${mems.length}곳 보기`;
    $('members-note').textContent = `아래 단체는 연대체 참가 명단${hasArch ? '(또는 공식 아카이브 기증 명단)' : ''}에 등재된 곳입니다. 명단 등재만으로는 개별 집회 참석을 뜻하지 않으므로 활동 횟수(원 크기)에는 반영하지 않습니다.`;
    $('members').innerHTML = mems.map((o) => `<li><button type="button" class="oi" data-o="${esc(o)}" aria-pressed="${o === st.org}"><span class="od" aria-hidden="true">·</span><span class="on">${esc(o)}</span><span class="oc2">${(MEM[o + '\u0000' + issue.key] || [])[0] && MEM[o + '\u0000' + issue.key][0].type === '아카이브 기증' ? '기증 명단' : '명단 등재'}</span></button></li>`).join('');
    $('members').querySelectorAll('.oi').forEach((b) => b.addEventListener('click', () => pick(b.dataset.o, issue)));
    // 본체 기록 없이 산하·가맹 기록만 있는 최상위 조직은 최소 점선 원으로 항상 보이게 (최대 12곳)
    const MAXB = mobile() ? 24 : 40;
    const subs = grouped ? items.filter((o) => o.sub && (o.d || o.a)).slice(0, 12) : [];
    const main = items.filter((o) => !subs.includes(o)).slice(0, MAXB - subs.length);
    const shown = main.concat(subs), rest = items.filter((o) => !shown.includes(o));
    $('others-box').hidden = !rest.length;
    $('others-title').textContent = `그 외 ${grouped ? '최상위 조직' : '참여 단체'} ${rest.length}곳 보기`;
    // 가운데점 + 단체명 목록, 3~4열. 펼칠 때 위에서부터 차례로 출력
    $('others').innerHTML = rest.map((o) => `<li><button type="button" class="oi" data-o="${esc(o.name)}" aria-pressed="${o.name === st.org}"><span class="od" aria-hidden="true">·</span><span class="on">${esc(o.name)}</span><span class="oc2">${o.n ? o.n + '회' : ''}${o.rel ? ` +${o.rel}` : ''}</span></button></li>`).join('');
    $('others').querySelectorAll('.oi').forEach((b) => b.addEventListener('click', () => pick(b.dataset.o, issue)));
    if (!items.length) { $('field').innerHTML = st.sec === 'b' ? '<div class="empty">이 탭은 진보 진영 이슈에 나온 단체가 보수 진영에서 제기된 이슈에도 참여했는지를 보여줍니다.<br>아직 그런 참여가 확인된 단체가 없습니다.</div>' : '<div class="empty">아직 수집된 직접 활동 기록이 없습니다.</div>'; if (!st.org || !inSection(st.org)) st.org = mems[0] || st.org; return; }
    const H = mobile() ? 1000 : 520;
    $('field').style.aspectRatio = `1000/${H}`;
    const placed = layout(shown, hash(issue.key + st.group), H);
    if (!st.org || !inSection(st.org)) {
      const score = (o) => issuesOf(st.sec).reduce((a, i) => a + nAll(o, i.key), 0);
      const top = flat.map((o) => ({ name: o, n: nAll(o, issue.key) })).sort((a, b) => b.n - a.n || score(b.name) - score(a.name))[0];
      st.org = top ? top.name : st.org;
    }
    // 사건(또는 섹션·보기 방식)이 바뀔 때만 등장 효과: 큰 원부터 차례로, 빛났다가 원래 원과 글자가 보임
    const fkey = st.sec + '|' + issue.key + '|' + st.group;
    const anim = fkey !== LASTFIELD && !REDUCED; LASTFIELD = fkey;
    const order = placed.map((p, i) => i).sort((a, b) => placed[b].r - placed[a].r);
    const rank = {}; order.forEach((i, k) => { rank[i] = k; });
    const step = Math.min(45, 1100 / Math.max(1, placed.length));
    $('field').innerHTML = placed.map((p, idx) => {
      const W = 1000, d = p.r * 2;
      const fs = (Math.max(1.05, Math.min(1.7, p.r / 38)) * (mobile() ? 1.9 : 1)).toFixed(2);
      const subTxt = [p.d ? `산하 ${p.d}` : '', p.a ? `가맹 ${p.a}` : ''].filter(Boolean).join(' · ');
      const label = p.r >= (mobile() ? 40 : 30) ? `${softBreak(p.name)}\n${p.n ? p.n + '회' : p.sub && grouped ? subTxt : ''}` : '';
      const title = `${p.name} · ${p.n ? '참여 ' + p.n + '회 (' + brk(p.name, issue.key) + ')' : '단체 자체 참여 기록 없음'}${subTxt ? ' · ' + subTxt : ''}${p.kids ? ` · 이 사건 관련 하위·가맹 ${p.rel}곳 / 전체 등록 ${subtree(p.name).length}곳 · 누르면 관계도` : ''}`;
      const cls = 'bub' + (p.sub && grouped && (p.d || p.a) ? ' subonly' : '');
      const on = grouped ? rootOf(st.org || '') === p.name : p.name === st.org;
      return `<button type="button" class="${cls}${anim ? ' enter' : ''}" data-o="${esc(p.name)}" aria-pressed="${on}" title="${esc(title)}" aria-label="${esc(title)}" style="${anim ? `--d:${Math.round(rank[idx] * step)}ms;` : ''}left:${((p.x - p.r) / W * 100).toFixed(2)}%;top:${((p.y - p.r) / H * 100).toFixed(2)}%;width:${(d / W * 100).toFixed(2)}%;height:${(d / H * 100).toFixed(2)}%;font-size:${fs}cqw"><span class="bl">${esc(label)}</span>${grouped && p.kids ? (p.rel ? `<span class="kid" aria-hidden="true">+${p.rel}</span>` : `<span class="kid all" aria-hidden="true">+${subtree(p.name).length}</span>`) : ''}${grouped && p.sub && subTxt && !label ? `<span class="sublab" aria-hidden="true">${esc(p.name.length > 11 ? p.name.slice(0, 10) + '…' : p.name)}<br>${esc(subTxt)}</span>` : ''}</button>`;
    }).join('');
    $('field').querySelectorAll('.bub').forEach((b) => b.addEventListener('click', () => pick(b.dataset.o, issue)));
    fitLabels($('field'));
  }

  // 원·칩·목록을 누르면 그 단체 팝업
  function pick(o, issue) { if (SECOF[o] || KIDS[o] || UMEM[o]) openOrg(o, issue); }

  // ── 관계도 팝업 ────────────────────────────────────
  const M = { root: null, sel: null, tab: 'issue', compact: null, issue: null, ret: null };
  function openRel(root, focus, issue) {
    const wasOpen = !$('rel').hidden;
    M.root = root; M.sel = focus || root; M.rtab = 'rec'; M.recFor = null; M.tab = 'issue'; M.issue = issue; M.compact = null; M.anim = !REDUCED;
    if (!wasOpen) M.ret = document.activeElement;
    $('rel').hidden = false; document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => $('rel').classList.add('show'));
    drawRel();
    $('rel-body').scrollTop = 0;
    if (!wasOpen) setTimeout(() => $('rel-close').focus(), 0);
  }
  function closeRel() {
    $('rel').classList.remove('show'); document.body.style.overflow = '';
    setTimeout(() => { $('rel').hidden = true; }, 160);
    if (M.ret && M.ret.focus) M.ret.focus();
  }
  // 관계도 자식: 직할·가맹 하위 + (관계도 기준 단체일 때) 상설 연합 회원
  const tkids = (o) => { const k = KIDS[o] || []; return o === M.root && UMEM[o] ? k.concat(UMEM[o].map((x) => x.m).filter((m) => !k.includes(m))) : k; };
  const etype = (c, p) => (PAR[c] === p && REL[c] ? REL[c].t : 'u');
  const ETAG = { d: '직할', a: '가맹', u: '상설 연합' };
  function relNodes() {
    const ik = M.issue.key, keep = new Set([M.root]);
    subtree(M.root).forEach((o) => { if (actIn(o, ik) || o === M.sel) pathTo(o).forEach((x) => keep.add(x)); });
    (UMEM[M.root] || []).forEach(({ m }) => { if (actIn(m, ik) || m === M.sel) keep.add(m); });
    return keep;
  }
  function drawRel() {
    const ik = M.issue.key, root = M.root, all = subtree(root).concat((UMEM[root] || []).map((x) => x.m)), keep = relNodes();
    const nRel = [...keep].filter((o) => o !== root && actIn(o, ik)).length;
    $('rel-name').textContent = root;
    $('rel-self').textContent = `이 사건 참여 ${nAll(root, ik)}회` + (nAll(root, ik) ? ` (${brk(root, ik)})` : '');
    $('rel-issue').textContent = `${M.issue.name} · ${M.issue.period}`;
    document.querySelectorAll('#rel-tabs button').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.t === M.tab));
      b.textContent = b.dataset.t === 'issue' ? `이 사건 관련 조직 (${nRel})` : `전체 등록 조직도 (${all.length})`;
    });
    const small = window.innerWidth <= 768;
    if (M.compact === null) M.compact = small && keep.size > 12;
    $('rel-switch').hidden = !(M.tab === 'issue' && small);
    $('rel-switch').textContent = M.compact ? '관계도로 보기' : '목록으로 보기';
    $('rel-legend').hidden = M.tab !== 'issue' || M.compact;
    const L = $('rel-left');
    if (M.tab === 'issue') { L.innerHTML = M.compact ? listTree(root, keep, ik) : svgTree(root, keep, ik, M.anim && !M.compact); if (!M.compact) M.anim = false; }
    else L.innerHTML = fullTree(root, ik);
    if (!KIDS[root] && !UMEM[root]) L.insertAdjacentHTML('beforeend', '<p class="muted" style="font-size:13px;margin:8px 0 0">등록된 상위·하위·가맹 조직이 없는 단체입니다.</p>');
    L.querySelectorAll('[data-n]').forEach((g) => {
      const f = () => { selectNode(g.dataset.n); if (window.innerWidth <= 768) $('rel-right').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
      g.addEventListener('click', (e) => { e.preventDefault(); f(); });
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } });
    });
    const sel = L.querySelector('.sel');
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    drawPanel();
  }
  const _cv = document.createElement('canvas').getContext('2d');
  const textW = (t, px) => { _cv.font = `${px || 13}px Inter, 'Noto Sans KR', sans-serif`; return Math.ceil(_cv.measureText(t).width); };
  function svgTree(root, keep, ik, anim) {
    // 모든 이름은 점 오른쪽에 두고, 하위 줄기는 이름이 끝난 뒤에서 시작 → 이름과 선·형제 이름이 겹치지 않음
    const RH = 30, PADX = 20, PADY = 22, GAP = 56;
    const kids = (o) => tkids(o).filter((c) => keep.has(c) && c !== o);
    const TP = {};
    const rad = (o) => { const n = nAll(o, ik); return n ? Math.min(16, 5 + 3.2 * Math.sqrt(n)) : 7; };
    const lab = (o) => (o === root ? o : shortName(o)) + (nAll(o, ik) ? ` · ${nAll(o, ik)}회` : '');
    const depth = {}, colW = [];
    const walk = (o, d) => { depth[o] = d; const ks = kids(o).filter((c) => !(c in depth)); ks.forEach((c) => { TP[c] = o; }); if (ks.length) colW[d] = Math.max(colW[d] || 0, rad(o) + 7 + textW(lab(o)) + GAP); ks.forEach((c) => walk(c, d + 1)); };
    walk(root, 0);
    const colX = [PADX + 16]; for (let d = 1; d <= colW.length; d++) colX[d] = colX[d - 1] + Math.max(120, colW[d - 1] || 0);
    let leaf = 0; const pos = {};
    const place = (o) => {
      const ks = kids(o).filter((c) => TP[c] === o), d = depth[o];
      if (!ks.length) pos[o] = { x: colX[d], y: PADY + (leaf++) * RH };
      else { ks.forEach(place); pos[o] = { x: colX[d], y: (pos[ks[0]].y + pos[ks[ks.length - 1]].y) / 2 }; }
    };
    place(root);
    let W = 0; Object.keys(pos).forEach((o) => { W = Math.max(W, pos[o].x + rad(o) + 7 + textW(lab(o)) + PADX); });
    const H = PADY * 2 + Math.max(0, leaf - 1) * RH;
    // 등장 순서: 위 단계부터, 같은 단계는 위에서 아래로. 선이 상위에서 출발해 하위에 닿으면 이름이 나타남
    const seq = Object.keys(pos).filter((o) => o !== root).sort((a, b) => depth[a] - depth[b] || pos[a].y - pos[b].y);
    const step = Math.max(12, Math.min(70, 1500 / Math.max(1, seq.length))), DUR = 380;
    const at = {}; seq.forEach((o, k) => { at[o] = k * step; });
    let s = `<svg class="rtree${anim ? ' anim' : ''}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(root)} 관계도">`;
    let defs = '';
    seq.forEach((o, k) => {
      const P = TP[o], p = pos[P], c = pos[o];
      const x0 = p.x + rad(P) + 7 + textW(lab(P)) + 2, sx = x0 + 6, ex = c.x - rad(o) - 2, mx = (sx + ex) / 2;
      const d = `M${x0} ${p.y} H${sx} C${mx} ${p.y} ${mx} ${c.y} ${ex} ${c.y}`;
      let clip = '';
      if (anim) {  // 선을 따라 그려지도록 마스크 (점선 가맹 관계도 그대로 유지)
        defs += `<mask id="ce${k}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><path d="${d}" fill="none" stroke="#fff" stroke-width="4" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1"><animate attributeName="stroke-dashoffset" from="1" to="0" begin="${(at[o] / 1000).toFixed(3)}s" dur="${DUR / 1000}s" fill="freeze" calcMode="spline" keySplines="0.3 0 0.2 1" keyTimes="0;1"/></path></mask>`;
        clip = ` mask="url(#ce${k})"`;
      }
      const et = etype(o, P);
      s += `<path d="${d}" class="edge${et === 'a' ? ' aff' : et === 'u' ? ' uni' : ''}"${clip}/>`;
    });
    if (defs) s += `<defs>${defs}</defs>`;
    Object.keys(pos).forEach((o) => {
      const { x, y } = pos[o], r = rad(o), n = nAll(o, ik);
      const kind = n ? 'n' : 'z';
      const tip = `${o} · ${n ? '참여 ' + n + '회 (' + brk(o, ik) + ')' : '이 사건 참여 기록 없음'}`;
      const delay = anim && o !== root ? ` style="animation-delay:${at[o] + DUR - 60}ms"` : '';
      s += `<g class="node k-${kind}${o === M.sel ? ' sel' : ''}${delay ? ' seq' : ''}"${delay} data-n="${esc(o)}" tabindex="0" role="button" aria-label="${esc(tip)}"><title>${esc(tip)}</title>` +
        `<rect x="${x - 12}" y="${y - 13}" width="${r + 19 + textW(lab(o))}" height="26" class="hit"/><circle cx="${x}" cy="${y}" r="${r}" class="dot"/>` +
        `<text x="${x + r + 7}" y="${y + 4.5}">${esc(lab(o))}</text></g>`;
    });
    return s + '</svg>';
  }
  function listTree(root, keep, ik) {
    const row = (o, d, par) => {
      const n = nAll(o, ik), et = par ? etype(o, par) : null, t = et ? ETAG[et] : '';
      const ks = d > 0 && !PAR[o] ? [] : tkids(o).filter((c) => keep.has(c));
      return `<li><button type="button" class="tn${o === M.sel ? ' sel' : ''}${actIn(o, ik) ? ' on' : ''}" data-n="${esc(o)}">${t ? `<span class="rt ${et}">${t}</span>` : ''}${esc(d ? shortName(o) : o)}${n ? ` <small>${n}회</small>` : ''}</button>${ks.length ? `<ul>${ks.map((c) => row(c, d + 1, o)).join('')}</ul>` : ''}</li>`;
    };
    return `<ul class="ltree">${row(root, 0, null)}</ul>`;
  }
  function fullTree(root, ik) {
    const cnt = (o) => subtree(o).length;
    const row = (o) => {
      const ks = KIDS[o] || [], t = REL[o] && REL[o].t === 'a' ? '가맹' : '직할';
      const b = `<button type="button" class="tn${o === M.sel ? ' sel' : ''}${actIn(o, ik) ? ' on' : ''}" data-n="${esc(o)}"><span class="rt ${REL[o].t}">${t}</span>${esc(shortName(o))}${nAll(o, ik) ? ` <small>${nAll(o, ik)}회</small>` : ''}</button>`;
      if (!ks.length) return `<li>${b}</li>`;
      const open = o === M.sel || subtree(o).includes(M.sel) || subtree(o).some((x) => actIn(x, ik));
      return `<li><details${open ? ' open' : ''}><summary>${b} <small class="muted">하위 ${cnt(o)}</small></summary><ul>${ks.map(row).join('')}</ul></details></li>`;
    };
    const top = KIDS[root] || [];
    const sec = (t, name) => {
      const list = top.filter((c) => REL[c] && REL[c].t === t);
      return list.length ? `<details class="tsec" open><summary>${name} <small class="muted">${list.length}곳 · 그 아래까지 ${list.reduce((a, c) => a + 1 + cnt(c), 0)}곳</small></summary><ul class="ltree">${list.map(row).join('')}</ul></details>` : '';
    };
    const um = UMEM[root] || [];
    const usec = um.length ? `<details class="tsec" open><summary>상설 연합 회원 <small class="muted">${um.length}곳 · 평시 회원제 연합</small></summary><ul class="ltree">${um.map(({ m, sub }) => `<li><button type="button" class="tn${m === M.sel ? ' sel' : ''}${actIn(m, ik) ? ' on' : ''}" data-n="${esc(m)}"><span class="rt u">${esc(sub.replace('상설 연합 ', ''))}</span>${esc(m)}${nAll(m, ik) ? ` <small>${nAll(m, ik)}회</small>` : ''}</button></li>`).join('')}</ul></details>` : '';
    return `<p class="muted" style="font-size:13px;margin:0 0 8px">이 사건 기록이 있는 조직은 진하게 표시됩니다.</p>${sec('d', '직할 산하')}${sec('a', '공식 가맹')}${usec}`;
  }
  function drawPanel() {
    const o = M.sel, P = $('rel-right');
    const path = pathTo(o).slice(pathTo(o).indexOf(M.root));
    const crumb = path.length > 1 ? path.map((x, i) => (i ? `<span class="rt ${REL[x].t}">${REL[x].t === 'a' ? '공식 가맹' : '직할'}</span> ` : '') + (x === o ? `<b>${esc(i ? shortName(x) : x)}</b>` : `<button type="button" class="lk" data-n="${esc(x)}">${esc(i ? shortName(x) : x)}</button>`)).join(' <span class="muted">›</span> ') : '';
    let h = (crumb ? `<div class="crumb">${crumb}</div>` : '') + `<h3>${esc(o)}</h3>`;
    if (REL[o]) {
      h += `<div class="relrow"><span class="rt ${REL[o].t}">${REL[o].t === 'a' ? '공식 가맹' : '직할 산하'}</span> 상위: ${esc(PAR[o])} · ` +
        (REL[o].u ? `<a href="${esc(REL[o].u)}" target="_blank" rel="noopener noreferrer">조직 관계 근거 ↗</a>` : '<span class="muted">관계 근거: 단체명에 산하 조직 표기가 있음</span>') + '</div>';
    } else if (KIDS[o]) h += `<div class="relrow muted">최상위 조직 · 산하·가맹 조직 ${subtree(o).length}곳</div>`;
    if (SECOF[o] || REGOV[o]) {
      const rg = regionOf(o), ov = REGOV[o];
      h += `<div class="relrow"><span class="muted">지역 ·</span> ${esc(rg)} <span class="muted" style="font-size:12px">(${ov ? '소재지 조사 결과' : rg === UNK ? '소재지 미확인' : '단체명의 지명으로 분류'})</span>${ov && ov[1] ? ` ${ext(ov[1], '근거')}` : ''}</div>`;
    }
    h += trajHtml(o);
    h += profileOf(o) ? profileInfoHtml(o) : '<p class="muted" style="font-size:13px;margin:12px 0 0">아직 등록된 프로필 정보가 없습니다. 아래 단체 기록에서 활동을 확인할 수 있습니다.</p>';
    h += linkageHtml(o);
    P.innerHTML = h;
    P.querySelectorAll('[data-n]:not(.trl)').forEach((b) => b.addEventListener('click', () => selectNode(b.dataset.n)));
    bindTraj(P, o);
    bindProfile(P, drawPanel, (n) => { if (n === M.root || subtree(M.root).includes(n)) selectNode(n); else openOrg(n, M.issue); }, () => {});
    P.scrollTop = 0;
    drawRecords();
  }
  function selectNode(n) {
    M.sel = n;
    if (SECOF[n]) st.org = n;
    render(); drawRel();
  }
  // 아래 구역: 단체 기록 (사건별 기록 | 통합 타임라인)
  function drawRecords() {
    const o = M.sel, R = $('rel-rec');
    if (M.recFor !== o) { M.recFor = o; M.recIssue = null; }
    const all = D.issues, nOf = (i) => nAll(o, i.key);
    const k = all.filter((i) => nOf(i)).length, tot = all.reduce((a, i) => a + nOf(i), 0), mk = 0;
    let h = `<div class="rec-head"><div><span class="over">단체 기록</span><div class="rec-title">${esc(o)} <span class="dim" style="font-size:14px;font-weight:400">· 사건 ${k}개 · 총 ${tot}회${mk ? ` · 연대체 가입 ${mk}건` : ''}</span></div></div>` +
      `<div class="seg sm" role="group" aria-label="단체 기록 보기"><button type="button" data-rt="rec" aria-pressed="${M.rtab !== 'tl'}">사건별 기록</button><button type="button" data-rt="tl" aria-pressed="${M.rtab === 'tl'}">통합 타임라인</button></div></div>`;
    if (!SECOF[o] && !profileOf(o)) {
      R.innerHTML = h + '<div class="muted" style="font-size:14px;padding:10px 0">이 단체 이름으로 된 활동 기록은 없습니다. 위 관계도에서 하위 조직을 눌러 확인하세요.</div>';
      R.querySelectorAll('[data-rt]').forEach((b) => b.addEventListener('click', () => { M.rtab = b.dataset.rt; drawRecords(); }));
      return;
    }
    if (M.rtab === 'tl') {
      h += timelineHtml(o);
    } else {
      ['a', 'b'].forEach((sec) => {
        const list = issuesOf(sec);
        h += `<div class="rec-sec">${esc(SECTIONS[sec].title)}</div><div class="cells">` + list.map((i) => {
          const n = nOf(i), bd = n ? brk(o, i.key) : '';
          const cls = i.key === M.recIssue ? 'oc cur' : n ? 'oc' : 'oc zero';
          return `<button type="button" class="${cls}" data-k="${i.key}" aria-pressed="${i.key === M.recIssue}" aria-label="${esc(i.name)} 참여 ${n}회"><span style="font-size:14px;font-weight:500">${esc(i.short)}</span><br><span style="font-size:12px;opacity:.8">${esc(i.period)}</span><b>${n}<small>회</small></b>${bd ? `<span class="obk">${esc(bd)}</span>` : ''}</button>`;
        }).join('') + '</div>';
      });
      const rows = [];
      all.filter((i) => !M.recIssue || i.key === M.recIssue).forEach((i) => {
        Object.entries(EV[o + '\u0000' + i.key] || {}).forEach(([d, rs]) => rows.push({ d, i, rs }));
        if (UND[o + '\u0000' + i.key]) rows.push({ d: null, i, rs: UND[o + '\u0000' + i.key] });
        (MEM[o + '\u0000' + i.key] || []).forEach((r) => rows.push({ d: r.date, i, rs: [r], mem: true }));
      });
      rows.sort((a, b) => (b.d || '0000').localeCompare(a.d || '0000'));
      h += `<div class="rec-sec">${M.recIssue ? `${esc(ISSUE[M.recIssue].short)} 기록 <button type="button" class="lk" data-clr="1" style="font-size:13px;margin-left:8px">전체 보기</button>` : '전체 기록 · 위 칸을 누르면 해당 사건 기록만 볼 수 있습니다'}</div>`;
      h += rows.length ? '<div class="evs">' + rows.map(({ d, i, rs, mem }) => {
        const r0 = rs[0], badge = `<button type="button" class="ib" data-iss="${i.key}" title="이 사건 화면으로 이동">${esc(i.short)}</button>`;
        if (mem) {
          const s = D.sources[r0.source];
          return `<div class="ev"><div class="d">${d ? esc(d) + ' 기준' : '기준일 미확인'}</div><div>${badge} <span class="muted">· ${esc(r0.type)} · ${esc(memLabel(r0))}</span><div class="src"><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.outlet)} · ${esc(s.title)}</a></div></div></div>`;
        }
        const meta = [r0.location, [...new Set(rs.map((r) => r.type))].join('/'), [...new Set(rs.map((r) => r.role))].join('/')].filter(Boolean).map(esc).join(' · ');
        const srcs = [...new Set(rs.map((r) => r.source))].map((sk) => { const s = D.sources[sk]; return `<div class="src">${srcText(s)}<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.outlet)} · ${esc(s.title)}</a></div>`; }).join('');
        const dl = d ? esc(d) : (rs.find((r) => r.date) ? `${esc(rs.find((r) => r.date).date)}<br><small class="muted">일자 미확정</small>` : '날짜 미확인');
        return `<div class="ev"><div class="d">${dl}</div><div>${badge} <span class="muted">· ${meta}</span>${srcs}</div></div>`;
      }).join('') + '</div>' : '<div class="muted" style="padding:10px 0">확인된 기록이 없습니다.</div>';
    }
    R.innerHTML = h;
    R.querySelectorAll('[data-rt]').forEach((b) => b.addEventListener('click', () => { M.rtab = b.dataset.rt; drawRecords(); }));
    R.querySelectorAll('.oc[data-k]').forEach((b) => b.addEventListener('click', () => { M.recIssue = M.recIssue === b.dataset.k ? null : b.dataset.k; drawRecords(); }));
    R.querySelectorAll('[data-clr]').forEach((b) => b.addEventListener('click', () => { M.recIssue = null; drawRecords(); }));
    bindProfile(R, drawRecords, (n) => openOrg(n, M.issue), (ik) => { closeRel(); goIssue(o, ik); });
  }
  function bindRel() {
    $('rel-close').addEventListener('click', closeRel);
    $('rel').addEventListener('click', (e) => { if (e.target === $('rel')) closeRel(); });
    document.addEventListener('keydown', (e) => {
      if ($('rel').hidden) return;
      if (e.key === 'Escape') closeRel();
      if (e.key === 'Tab') {
        const f = [...$('rel-box').querySelectorAll('button,a,[tabindex="0"],summary')].filter((x) => x.offsetParent !== null);
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });
    document.querySelectorAll('#rel-tabs button').forEach((b) => b.addEventListener('click', () => { M.tab = b.dataset.t; drawRel(); }));
    $('rel-switch').addEventListener('click', () => { M.compact = !M.compact; drawRel(); });
    document.querySelectorAll('#group-seg button').forEach((b) => b.addEventListener('click', () => { st.group = b.dataset.g; render(); }));
    const relist = () => { const is = curIssue(); drawList(is, composition(is.key), false); };
    $('lq').addEventListener('input', () => { LV.q = $('lq').value.trim(); relist(); });
    $('lreg').addEventListener('change', () => { LV.reg = $('lreg').value; relist(); });
    $('lmode').addEventListener('change', () => { LV.mode = $('lmode').value; relist(); });
  }

  const inSection = (org) => issuesOf(st.sec).some((i) => nAll(org, i.key));

})();
