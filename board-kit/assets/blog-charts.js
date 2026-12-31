/* 画图代码，不依赖别的库。写 plot('名字',{…})，画到 <figure data-chart="名字"> 里；宽度变了、折叠打开了会自己重画。
   时间一律用秒，按新加坡时间显示。颜色写变量名，例如 '--s1'。

   type 不写 = 时间图。一张图可以叠这些：
     series:[{name,color,pts:[[秒,值],…],step,sign}]   线。值写 null 就断开；step 阶梯线；sign 按正负分绿红（只给盈亏用）
     bars:{name,pts,up,down}                            柱。up、down 是正负两边的颜色
     stack:{names,colors,pts:[[秒,值1,值2,…],…]}        堆叠柱
     candles:[[秒,开,高,低,收],…]                       K 线
     gap:1              给前两条线中间的差上色，谁在上面用谁的颜色
     refs:[[值,'名字','--warn'],…]                      横的虚线
     marks:[[秒,'名字'],…]                              竖的事件线，字挤了会自动换行错开
     bands:[[从,到,'名字','--s2'],…]                    底色时段，颜色可不写
     strips:[[从,到,'名字','--warn'],…]                 贴着零线的短条，说明某一段在发生什么，名字在读数里
     gems:[[秒,'名字','--ink2'],…]                      零线上的菱形，标结束或发生的那一刻
     ticks:[秒,…]                                       图底下的短竖线，标很多次重复的事，比如每次资金费结算
     fmt 数字写法   from/to 时间范围   h 画图区高度   zero:false 纵轴不从 0 开始   end:1 线尾写数值
     tip:秒=>['一行字',['--s1','名字','值'],…]          读数要写的和线上的数不一样时用，自己给每一行
     panels:[{…},{…}]   几层图共用一个时间轴，每层写上面这些，再加 name
     empty:'一个都没选'  没有线可画时写什么，不写就是“还没有数据”
     clean:1 不画横格线，只留零线和左边的刻度   plain:1 不写坐标（小图用）   axis:1 只写日期那一行
   type:'ring'    {parts:[{name,v,color}],total,big,sub}   环形
   type:'fall'    {rows:[['名字',值],…,['合计']]}           瀑布。不写值的那行是到这里为止的合计
   type:'pair'    {rows:[['名字',前,后],…],names:['前','后']}   前后对比
   type:'dots'    {pts:[[x,y,'名字'],…],x:{name,fmt,log},y:{…}}   散点 */
const plot = (() => {
  const TZ = 28800, DAY = 86400, HOUR = 3600;
  const STEPS = [300, 900, 1800, HOUR, 2 * HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 3 * DAY, 5 * DAY, 7 * DAY, 14 * DAY, 30 * DAY, 60 * DAY, 90 * DAY, 180 * DAY, 365 * DAY];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const iso = t => new Date((t + TZ) * 1e3).toISOString();
  const plainNum = v => v.toLocaleString('en', Math.abs(v) < 1 ? { maximumSignificantDigits: 3 } : { maximumFractionDigits: 2 }).replace('-', '−');
  const col = c => `var(${c})`;
  const n1 = v => v.toFixed(1);
  const textW = s => [...String(s)].reduce((w, c) => w + (c.charCodeAt(0) > 255 ? 13.5 : 7.9), 0);
  const ok = v => v !== null && v !== undefined && Number.isFinite(v);
  let uid = 0;

  /* 提示框：整页共用一个，跟着鼠标，不会跑出窗口 */
  let box;
  const show = (html, cx, cy) => {
    if (!box) { box = document.createElement('div'); box.className = 'tip'; document.body.append(box); addEventListener('scroll', hide, { passive: true, capture: true }); }
    box.innerHTML = html; box.style.display = 'block';
    const w = box.offsetWidth, h = box.offsetHeight;
    box.style.left = Math.max(8, cx + 16 + w > innerWidth - 8 ? cx - w - 16 : cx + 16) + 'px';
    box.style.top = Math.max(8, Math.min(cy - h / 2, innerHeight - h - 8)) + 'px';
  };
  const hide = () => { if (box) box.style.display = 'none'; };
  const row = (c, name, v) => `<div><span><i style="background:${col(c)}"></i>${esc(name)}</span><b>${esc(v)}</b></div>`;
  /* 任何带 data-tip 的东西，鼠标停上去就显示它的字，换行用 \n */
  document.addEventListener('pointermove', e => {
    const t = e.target.closest?.('[data-tip]');
    if (t) show(esc(t.dataset.tip).replace(/\n/g, '<br>'), e.clientX, e.clientY);
    else if (box && !e.target.closest?.('svg[data-time]')) hide();
  });

  /* 坐标刻度：取 1、2、5 的整倍数。不用 2.5，不然只写一位小数时 0.25 会写成 0.3 */
  const nice = (lo, hi, n = 4) => {
    const raw = (hi - lo) / n || 1, mag = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 5, 10].map(k => k * mag).find(s => s >= raw * .999);
    const a = Math.floor(lo / st + 1e-9) * st, b = Math.ceil(hi / st - 1e-9) * st, out = [];
    for (let i = 0; a + i * st <= b + st / 2; i++) { const v = a + i * st; out.push(Math.abs(v) < st / 1e6 ? 0 : +v.toPrecision(12)); }
    return out;
  };
  const near = (pts, t) => {
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const m = lo + hi >> 1; if (pts[m][0] < t) lo = m; else hi = m; }
    return Math.abs(pts[lo][0] - t) <= Math.abs(pts[hi][0] - t) ? lo : hi;
  };
  /* 柱子：靠 0 的一头是平的，另一头圆角 */
  const barPath = (x, w, y0, y1) => {
    const r = Math.min(3, w / 2, Math.abs(y1 - y0)), s = y1 < y0 ? 1 : -1;
    return `M${n1(x)} ${n1(y0)}V${n1(y1 + s * r)}Q${n1(x)} ${n1(y1)} ${n1(x + r)} ${n1(y1)}H${n1(x + w - r)}Q${n1(x + w)} ${n1(y1)} ${n1(x + w)} ${n1(y1 + s * r)}V${n1(y0)}Z`;
  };

  function time(el, o) {
    const W = Math.max(200, el.clientWidth), plain = o.plain, ps = o.panels || [o], many = ps.length > 1;
    const lists = p => [...(p.series || []).map(s => s.pts), ...[p.bars?.pts, p.stack?.pts, p.candles].filter(Boolean)];
    let a = o.from ?? Infinity, b = o.to ?? -Infinity;
    if (!ok(a) || !ok(b)) for (const p of ps) for (const l of lists(p)) if (l.length) { if (o.from === undefined) a = Math.min(a, l[0][0]); if (o.to === undefined) b = Math.max(b, l.at(-1)[0]); }
    if (a === b) { a -= HOUR; b += HOUR; }
    if (!(b > a) || !o.axis && !ps.some(p => lists(p).some(l => l.some(q => ok(q[1]))))) { el.innerHTML = `<div class="blank"><b>${esc(o.empty || '还没有数据')}</b></div>`; return; }
    const cut = l => l.filter(p => p[0] >= a && p[0] <= b);
    const L = plain || o.axis ? 0 : o.left || 64, end = ps.some(p => p.end), R = plain || o.axis ? 0 : end ? 74 : 14;
    const blocks = Math.max(0, ...ps.flatMap(p => [p.bars?.pts, p.stack?.pts, p.candles].filter(Boolean).map(l => cut(l).length)));
    const slot = blocks ? (W - L - R) / blocks : 0, bw = Math.max(1.5, Math.min(34, slot * .62)), inset = blocks ? Math.min(slot, 40) / 2 : 0;
    const x = t => L + inset + (t - a) / (b - a) * (W - L - R - 2 * inset);

    const step = STEPS.find(s => (s >= DAY || b - a <= 4 * DAY) && (b - a) / s * (s < DAY ? 66 : 72) <= W - L - R) || STEPS.at(-1), ticks = [];
    for (let t = Math.ceil((a + TZ) / Math.min(step, DAY)) * Math.min(step, DAY) - TZ; t <= b; t += step) ticks.push(t);
    const tickText = (t, y) => { const X = x(t); return `<text x="${n1(X)}" y="${y}" text-anchor="${X < L + 20 ? 'start' : X > W - R - 20 ? 'end' : 'middle'}">${(t + TZ) % DAY ? iso(t).slice(11, 16) : iso(t).slice(5, 10)}</text>`; };
    if (o.axis) { el.innerHTML = `<svg viewBox="0 0 ${W} 18" aria-hidden="true">${ticks.map(t => tickText(t, 13)).join('')}</svg>`; return; }

    /* 事件的字：从上往下找第一行放得下的 */
    const rows = [], caps = [], marks = (o.marks || []).filter(m => m[0] >= a && m[0] <= b).map(m => {
      const X = x(m[0]), w = textW(m[1]), left = X + w + 8 > W, s = left ? X - w - 6 : X, e = left ? X : X + w + 12;
      let r = rows.findIndex(list => list.every(q => e < q[0] || s > q[1])); if (r < 0) r = rows.push([]) - 1; rows[r].push([s, e]);
      return { X, r, left, text: m[1] };
    });
    let yy = marks.length ? rows.length * 19 + 6 : plain ? 4 : 10, g = '', back = '', defs = '';
    const top = yy, hits = [];
    ps.forEach((p, k) => {
      if (many) { yy += k ? 20 : 0; caps.push([yy - 2, yy + 17, L + textW(p.name || '') + 4]); g += `<text x="${L}" y="${yy + 11}" class="cap">${esc(p.name || '')}</text>`; yy += 23; }
      const h = p.h || (many ? 120 : plain ? 46 : 222), f = p.fmt || o.fmt || plainNum, y0 = yy, id = 'p' + ++uid;
      const S = (p.series || []).map(s => ({ ...s, pts: cut(s.pts) })).filter(s => s.pts.length), B = p.bars && { ...p.bars, pts: cut(p.bars.pts) }, K = p.stack && { ...p.stack, pts: cut(p.stack.pts) }, C = p.candles && cut(p.candles);
      const vals = [...S.flatMap(s => s.pts.map(q => q[1])), ...(B ? B.pts.map(q => q[1]) : []), ...(K ? K.pts.map(q => q.slice(1).reduce((m, v) => m + (v || 0), 0)) : []), ...(C ? C.flatMap(q => [q[2], q[3]]) : []), ...(p.refs || []).map(r => r[0])].filter(ok);
      const zero = p.zero ?? !C; let lo = Math.min(...(zero ? [0] : []), ...vals), hi = Math.max(...(zero ? [0] : []), ...vals); if (!ok(lo) || !ok(hi)) lo = 0, hi = 1; if (hi === lo) hi = lo + 1;
      const tv = nice(lo, hi, h < 150 ? 3 : 4); if (!plain) { lo = tv[0]; hi = tv.at(-1); }
      const y = v => y0 + (hi - v) / (hi - lo) * h, base = y(Math.min(hi, Math.max(lo, 0)));
      const segs = s => s.pts.reduce((r, q) => { if (!ok(q[1])) r.push([]); else r.at(-1).push(q); return r; }, [[]]).filter(r => r.length);
      const path = (s, seg) => seg.map((q, i) => i ? (s.step ? `H${n1(x(q[0]))}V${n1(y(q[1]))}` : `L${n1(x(q[0]))} ${n1(y(q[1]))}`) : `M${n1(x(q[0]))} ${n1(y(q[1]))}`).join('');
      const area = (s, to) => segs(s).map(r => `${path(s, r)}V${n1(to)}H${n1(x(r[0][0]))}Z`).join('');

      /* 写在图里的字：几个位置里挑离线、离别的字最远的 */
      const busy = (p.refs || []).map(r => [L, W - R, y(r[0])]), lines = S.flatMap(s => segs(s).flatMap(r => r.map((q, i) => { const n = r[i + 1] || q; return [x(q[0]), x(n[0]), y(q[1]), y(s.step ? q[1] : n[1])]; })));
      const place = (text, spots) => {
        const w = textW(text), best = spots.map(([X, Y, anchor]) => {
          const x0 = anchor === 'end' ? X - w : anchor === 'middle' ? X - w / 2 : X, x1 = x0 + w, mid = Y - 4; let d = Y < y0 + 10 || Y > y0 + h - 2 ? 2 : 99;
          for (const [a0, a1, v0, v1] of lines) if (a1 >= x0 && a0 <= x1) d = Math.min(d, mid >= Math.min(v0, v1) && mid <= Math.max(v0, v1) ? 0 : Math.min(Math.abs(mid - v0), Math.abs(mid - v1)));
          for (const [a0, a1, v] of busy) if (a1 >= x0 && a0 <= x1) d = Math.min(d, Math.abs(mid - v));
          return { X, Y, anchor, x0, x1, mid, d: Math.min(d, 10) };
        }).reduce((q, r) => r.d > q.d ? r : q);
        busy.push([best.x0, best.x1, best.mid]);
        return `<text x="${n1(best.X)}" y="${n1(best.Y)}" text-anchor="${best.anchor}">${esc(text)}</text>`;
      };
      let bandText = '';
      const refText = [...(p.refs || [])].map(([v, name]) => { const Y = y(v); return place(name, [[L + 6, Y - 6, 'start'], [L + 6, Y + 16, 'start'], [W - R - 6, Y - 6, 'end'], [W - R - 6, Y + 16, 'end']]); }).join('');
      for (const [f0, t0, name, c] of p.bands || []) { const X0 = Math.max(L, x(Math.max(a, f0))), X1 = Math.min(W - R, x(Math.min(b, t0))); if (X1 > X0) back += `<rect x="${n1(X0)}" width="${n1(X1 - X0)}" y="${y0}" height="${h}" fill="${col(c || '--ink2')}" opacity="${c ? .2 : .09}"/>`, bandText += name && X1 - X0 > textW(name) + 8 ? place(name, [y0 + h - 8, y0 + 17, y0 + h / 2].map(Y => [(X0 + X1) / 2, Y, 'middle'])) : ''; }
      if (plain) { back += ticks.filter(t => !((t + TZ) % DAY)).map(t => `<line x1="${n1(x(t))}" x2="${n1(x(t))}" y1="0" y2="${y0 + h + 4}" stroke="var(--grid)"/>`).join(''); if (S[0] && zero) back += `<line x1="${n1(x(S[0].pts[0][0]))}" x2="${n1(x(S[0].pts.at(-1)[0]))}" y1="${n1(base)}" y2="${n1(base)}" stroke="var(--line-s)"/>`; }
      else back += tv.map(v => `${p.clean && v ? '' : `<line x1="${L}" x2="${W - R}" y1="${n1(y(v))}" y2="${n1(y(v))}" stroke="var(--${v ? 'grid' : 'line-s'})"/>`}<text x="${L - 8}" y="${n1(y(v) + 4)}" text-anchor="end">${esc(f(v))}</text>`).join('');

      let m = '';
      if (B) m += B.pts.filter(q => q[1]).map(q => `<path d="${barPath(x(q[0]) - bw / 2, bw, base, y(q[1]))}" fill="${col(q[1] > 0 ? B.up || '--s2' : B.down || B.up || '--s2')}" opacity=".8"/>`).join('');
      if (K) m += K.pts.map(q => { let s = 0; const last = q.reduce((l, v, i) => i && v ? i : l, -1); return q.slice(1).map((v, i) => { if (!v) return ''; const from = y(s), to = y(s += v), X = x(q[0]) - bw / 2, hh = Math.max(.5, from - to - (i + 1 === last ? 0 : 1.5)); return i + 1 === last ? `<path d="${barPath(X, bw, from, from - hh)}" fill="${col(K.colors[i])}"/>` : `<rect x="${n1(X)}" width="${n1(bw)}" y="${n1(from - hh)}" height="${n1(hh)}" fill="${col(K.colors[i])}"/>`; }).join(''); }).join('');
      if (C) m += C.map(([t, op, hh, ll, cl]) => { const X = x(t), c = col(cl >= op ? '--s1' : '--s2'), t1 = y(Math.max(op, cl)), t2 = y(Math.min(op, cl)); return `<line x1="${n1(X)}" x2="${n1(X)}" y1="${n1(y(hh))}" y2="${n1(y(ll))}" stroke="${c}"/><rect x="${n1(X - bw / 2)}" width="${n1(bw)}" y="${n1(t1)}" height="${n1(Math.max(1.5, t2 - t1))}" rx="1" fill="${c}"/>`; }).join('');
      if (p.gap && S.length > 1 && segs(S[0]).length && segs(S[1]).length) {
        /* 两条线断在同样的地方就一段一段涂，不会把没数据的时段也涂上 */
        const [A, Z] = S, sa = segs(A), sz = segs(Z), both = sa.length === sz.length ? sa.map((r, i) => [r, sz[i]]) : [[sa.flat(), sz.flat()]], over = (s, r) => `${path(s, r)}V${y0}H${n1(x(r[0][0]))}Z`;
        const shape = both.map(([ra, rz]) => `${path(A, ra)}${[...rz].reverse().map((q, i) => i && Z.step ? `V${n1(y(q[1]))}H${n1(x(q[0]))}` : `L${n1(x(q[0]))} ${n1(y(q[1]))}`).join('')}Z`).join('');
        defs += `<clipPath id="${id}a"><path d="${both.map(r => over(Z, r[1])).join('')}"/></clipPath><clipPath id="${id}b"><path d="${both.map(r => over(A, r[0])).join('')}"/></clipPath>`;
        m += `<path d="${shape}" fill="${col(A.color)}" opacity=".2" clip-path="url(#${id}a)"/><path d="${shape}" fill="${col(Z.color)}" opacity=".26" clip-path="url(#${id}b)"/>`;
      }
      if (S.some(s => s.sign)) defs += `<clipPath id="${id}u"><rect x="0" y="${y0 - 3}" width="${W}" height="${n1(Math.max(0, base - y0 + 3))}"/></clipPath><clipPath id="${id}d"><rect x="0" y="${n1(base)}" width="${W}" height="${n1(Math.max(0, y0 + h - base + 3))}"/></clipPath>`;
      if (S.length === 1 && !S[0].sign && zero && !p.bands?.some(q => q[3])) m += `<path d="${area(S[0], base)}" fill="${col(S[0].color)}" opacity=".13"/>`;
      m += (p.refs || []).map(([v, , c]) => `<line x1="${L}" x2="${W - R}" y1="${n1(y(v))}" y2="${n1(y(v))}" stroke="${col(c || '--warn')}" stroke-dasharray="5 4"/>`).join('');
      m += [...S].reverse().map(s => { const d = segs(s).map(r => path(s, r)).join(''), ln = (c, extra = '') => `<path d="${d}" fill="none" stroke="${col(c)}" stroke-width="1.6" stroke-linejoin="round"${extra}/>`; return s.sign ? [['--good', 'u'], ['--crit', 'd']].map(([c, q]) => `<g clip-path="url(#${id}${q})"><path d="${area(s, base)}" fill="${col(c)}" opacity=".15"/>${ln(c)}</g>`).join('') : ln(s.color); }).join('');
      const tails = S.map(s => ({ s, q: s.pts.slice().reverse().find(q => ok(q[1])) })).filter(q => q.q).map(({ s, q }) => ({ X: x(q[0]), Y: y(q[1]), v: q[1], c: s.sign ? (q[1] < 0 ? '--crit' : '--good') : s.color })).sort((q, r) => q.Y - r.Y);
      m += tails.filter(q => !p.gems?.some(z => Math.abs(x(z[0]) - q.X) < 14)).map(q => `<circle cx="${n1(q.X)}" cy="${n1(q.Y)}" r="3.5" fill="${col(q.c)}"/>`).join('');
      const inside = t => t >= a && t <= b;
      m = (p.strips || []).filter(q => q[1] > a && q[0] < b).map(([f0, t0, , c]) => { const X0 = x(Math.max(a, f0)); return `<rect x="${n1(X0)}" width="${n1(Math.max(2, x(Math.min(b, t0)) - X0))}" y="${n1(base - 4)}" height="8" rx="3" fill="${col(c || '--warn')}" opacity=".45"/>`; }).join('') + m;
      m += (p.gems || []).filter(q => inside(q[0])).map(([t, name, c]) => { const X = x(t), left = X + textW(name) + 14 > W; return `<path d="M${n1(X)} ${n1(base - 6)}l6 6l-6 6l-6 -6Z" fill="${col(c || '--ink2')}" stroke="var(--halo)" stroke-width="1.5"/><text x="${n1(X + (left ? -11 : 11))}" y="${n1(base + 4.5)}" text-anchor="${left ? 'end' : 'start'}" class="mark">${esc(name)}</text>`; }).join('');
      m += (p.ticks || []).filter(inside).map(t => `<line x1="${n1(x(t))}" x2="${n1(x(t))}" y1="${y0 + h}" y2="${y0 + h + 5}" stroke="var(--ink2)"/>`).join('');
      if (p.end) { let prev = -99; m += tails.map(q => { prev = Math.max(q.Y + 4, prev + 16); return `<text x="${n1(q.X + 9)}" y="${n1(prev)}" class="end">${esc(f(q.v))}</text>`; }).join(''); }
      g += m + refText + bandText;
      hits.push({ S, B, K, C, f, y, strips: p.strips || [] }); yy += h;
    });
    const bottom = yy, H = bottom + (plain ? 6 : 27);
    if (!plain) g += ticks.map(t => tickText(t, H - 4)).join('');
    /* 事件线碰到每层的标题就断开，不从字上穿过去 */
    const mline = m => { let d = `M${n1(m.X)} ${m.r * 19 + 4}`; for (const [y0, y1, x1] of caps) if (m.X < x1) d += `V${Math.max(y0, m.r * 19 + 4)}M${n1(m.X)} ${y1}`; return d + 'V' + bottom; };
    g += marks.map(m => `<path d="${mline(m)}" fill="none" stroke="var(--ink2)" stroke-dasharray="3 3" opacity=".75"/><text x="${n1(m.X + (m.left ? -6 : 6))}" y="${m.r * 19 + 15}" text-anchor="${m.left ? 'end' : 'start'}" class="mark">${esc(m.text)}</text>`).join('');
    el.innerHTML = `<svg data-time viewBox="0 0 ${W} ${H}" role="img" tabindex="0" aria-label="${esc(o.name || '')}"><defs>${defs}</defs>${back}${g}<g class="cur" visibility="hidden"><line y1="${top}" y2="${bottom}" stroke="var(--ink2)"/><g></g></g></svg>`;

    /* 读数：竖线停在最近的一个时间点，几层图一起读 */
    const svg = el.firstChild, cur = svg.querySelector('.cur'), steps = hits.flatMap(q => [...q.S.map(s => s.pts), q.B?.pts, q.K?.pts, q.C].filter(Boolean)).sort((p, q) => q.length - p.length)[0] || [];
    if (!steps.length) return;
    const pick = (pts, t) => { if (!pts.length) return null; const q = pts[near(pts, t)], gap = pts.length > 1 ? (pts.at(-1)[0] - pts[0][0]) / (pts.length - 1) : DAY; return Math.abs(q[0] - t) <= gap * 1.5 ? q : null; };
    let at = -1;
    const read = (i, cx, cy) => {
      at = i; const t = o.snap ? o.snap(steps[i][0]) : steps[i][0], X = x(t); // snap：读数取自另一套采样时，把时间换成那一笔的实际时间
      let html = `<span class="dim">${iso(t).slice(5, 16).replace('T', ' ')}</span>`, dots = '';
      if (o.tip) html += o.tip(t).map(q => typeof q === 'string' ? `<div>${esc(q)}</div>` : row(...q)).join('');
      for (const q of hits) {
        for (const [f0, t0, name, c] of q.strips) if (!o.tip && t >= f0 && t <= t0) html += row(c || '--warn', name, '');
        for (const s of q.S) { const v = pick(s.pts, t), has = v && ok(v[1]), c = s.sign && has ? (v[1] < 0 ? '--crit' : '--good') : s.color; if (!o.tip) html += row(c, s.name, has ? q.f(v[1]) : '—'); if (has) dots += `<circle cx="${n1(x(v[0]))}" cy="${n1(q.y(v[1]))}" r="4" fill="${col(c)}" stroke="var(--halo)" stroke-width="2"/>`; }
        if (q.B && !o.tip) { const v = pick(q.B.pts, t); html += row(v && v[1] < 0 ? q.B.down || q.B.up || '--s2' : q.B.up || '--s2', q.B.name, v && ok(v[1]) ? q.f(v[1]) : '—'); }
        if (q.K && !o.tip) { const v = pick(q.K.pts, t); q.K.names.forEach((name, j) => { html += row(q.K.colors[j], name, v && ok(v[j + 1]) ? q.f(v[j + 1]) : '—'); }); if (v) html += row('--line-s', '合计', q.f(v.slice(1).reduce((m, z) => m + (z || 0), 0))); }
        if (q.C && !o.tip) { const v = pick(q.C, t); if (v) ['开', '高', '低', '收'].forEach((name, j) => { html += row(v[4] >= v[1] ? '--s1' : '--s2', name, q.f(v[j + 1])); }); }
      }
      cur.setAttribute('visibility', 'visible'); cur.firstChild.setAttribute('x1', X); cur.firstChild.setAttribute('x2', X); cur.lastChild.innerHTML = dots;
      const r = svg.getBoundingClientRect(); show(html, cx ?? r.left + X / W * r.width, cy ?? r.top + r.height / 2);
    };
    const off = () => { cur.setAttribute('visibility', 'hidden'); hide(); };
    svg.onpointermove = e => { const r = svg.getBoundingClientRect(), t = a + ((e.clientX - r.left) / r.width * W - L - inset) / (W - L - R - 2 * inset) * (b - a); const i = near(steps, t); read(i, r.left + x(steps[i][0]) / W * r.width, e.clientY); };
    svg.onpointerleave = off; svg.onblur = off;
    svg.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); read(Math.max(0, Math.min(steps.length - 1, at < 0 ? steps.length - 1 : at + d))); } };
  }

  function ring(el, o) {
    const r = 76, C = 2 * Math.PI * r, sum = o.parts.reduce((s, p) => s + p.v, 0), total = o.total || sum, f = o.fmt || plainNum, gap = o.parts.filter(p => p.v).length > 1 ? 3 : 0;
    let at = 0;
    const arcs = total ? o.parts.filter(p => p.v > 0).map(p => { const len = Math.min(1, p.v / total) * C, s = `<circle cx="92" cy="92" r="${r}" fill="none" stroke="${col(p.color)}" stroke-width="14" stroke-dasharray="${Math.max(1, len - gap).toFixed(2)} ${(C * 2).toFixed(2)}" stroke-dashoffset="${(-at - gap / 2).toFixed(2)}" transform="rotate(-90 92 92)" data-tip="${esc(`${p.name}\n${f(p.v)} · ${(p.v / total * 100).toFixed(1)}%`)}"/>`; at += len; return s; }).join('') : '';
    el.innerHTML = `<svg viewBox="0 0 184 184" role="img" aria-label="${esc(o.name || '')}"><circle cx="92" cy="92" r="${r}" fill="none" stroke="var(--track)" stroke-width="14"/>${arcs}</svg><div class="mid"><div class="val">${esc(o.big)}</div><div class="lab">${esc(o.sub || '')}</div></div>`;
  }

  /* 瀑布和前后对比都是“名字 | 图 | 数字”三列，和 rank 用同一套样式 */
  const span = vals => { const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals), w = hi - lo || 1; return v => (v - lo) / w * 100; };
  function fall(el, o) {
    const f = o.fmt || plainNum; let at = 0;
    const rows = o.rows.map(([name, v]) => { if (v === undefined) return { name, v: at, a: 0, b: at, sum: 1 }; const a = at; at = +(at + v).toFixed(10); return { name, v, a, b: at }; }), p = span(rows.flatMap(r => [r.a, r.b]));
    el.innerHTML = `<div class="rank" style="--z:${p(0).toFixed(2)}%">${rows.map((r, i) => { const l = Math.min(p(r.a), p(r.b)), w = Math.abs(p(r.a) - p(r.b)); return `<div${r.sum ? ' class="sum"' : ''} data-tip="${esc(`${r.name} ${f(r.v)}${r.sum ? '' : `\n到这里 ${f(r.b)}`}`)}"><span>${esc(r.name)}</span><div class="fall"><i style="left:${l.toFixed(2)}%;width:max(2px,${w.toFixed(2)}%);background:${col(r.sum ? '--ink' : r.v < 0 ? '--crit' : '--good')}"></i>${i < rows.length - 1 ? `<u style="left:${p(r.b).toFixed(2)}%"></u>` : ''}</div><span class="${r.sum ? (r.v < 0 ? 'g-crit' : r.v > 0 ? 'g-good' : '') : ''}">${esc(f(r.v))}</span></div>`; }).join('')}</div>`;
  }
  function pair(el, o) {
    const f = o.fmt || plainNum, all = o.rows.flatMap(r => [r[1], r[2]]), p = span(all), c = o.colors || ['--s2', '--s1'];
    el.innerHTML = `<div class="rank" style="--z:${p(0).toFixed(2)}%">${o.rows.map(([name, a, b]) => `<div data-tip="${esc(`${name}\n${o.names[0]} ${f(a)}\n${o.names[1]} ${f(b)}`)}"><span>${esc(name)}</span><div class="fall"><i class="thin" style="left:${Math.min(p(a), p(b)).toFixed(2)}%;width:${Math.abs(p(a) - p(b)).toFixed(2)}%"></i><em style="left:${p(a).toFixed(2)}%;background:${col(c[0])}"></em><em style="left:${p(b).toFixed(2)}%;background:${col(c[1])}"></em></div><span><span class="dim">${esc(f(a))} →</span> ${esc(f(b))}</span></div>`).join('')}</div>`;
  }

  function dots(el, o) {
    const W = Math.max(200, el.clientWidth), H = o.h || 290, L = 64, R = 16, T = 28, Bm = 46, X = o.x || {}, Y = o.y || {}, fx = X.fmt || plainNum, fy = Y.fmt || plainNum;
    const axis = (vals, k, n) => { if (k.log) { const all = []; for (let e = -9; e < 13; e++) for (const q of [1, 2, 5]) all.push(+(q * 10 ** e).toPrecision(3)); const a = all.slice().reverse().find(v => v <= Math.min(...vals)), b = all.find(v => v >= Math.max(...vals) && v > a), t = all.filter(v => v >= a && v <= b), s = Math.log10(b / a); return { t: t.length > n ? t.filter(v => Number.isInteger(+Math.log10(v).toFixed(6))) : t, p: v => Math.log10(v / a) / s }; } const t = nice(Math.min(...(k.zero === false ? [] : [0]), ...vals), Math.max(...vals), n); return { t, p: v => (v - t[0]) / (t.at(-1) - t[0]) }; };
    const ax = axis(o.pts.map(p => p[0]), X, Math.max(2, Math.min(9, Math.floor((W - L - R) / 70)))), ay = axis(o.pts.map(p => p[1]), Y, Y.log ? 7 : 4), px = v => L + ax.p(v) * (W - L - R), py = v => H - Bm - ay.p(v) * (H - T - Bm);
    const ref = Y.ref && `<line x1="${L}" x2="${W - R}" y1="${n1(py(Y.ref[0]))}" y2="${n1(py(Y.ref[0]))}" stroke="var(--warn)" stroke-dasharray="5 4"/><text x="${W - R}" y="${n1(py(Y.ref[0]) - 6)}" text-anchor="end">${esc(Y.ref[1])}</text>`;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.name || '')}">${ay.t.map(v => `<line x1="${L}" x2="${W - R}" y1="${n1(py(v))}" y2="${n1(py(v))}" stroke="var(--grid)"/><text x="${L - 8}" y="${n1(py(v) + 4)}" text-anchor="end">${esc(fy(v))}</text>`).join('')}${ax.t.map(v => `<text x="${n1(px(v))}" y="${H - Bm + 19}" text-anchor="${px(v) > W - R - 20 ? 'end' : 'middle'}">${esc(fx(v))}</text>`).join('')}<text x="${L}" y="13">${esc(Y.name || '')}</text><text x="${W - R}" y="${H - 4}" text-anchor="end">${esc(X.name || '')}</text>${ref || ''}${o.pts.map(p => `<g data-tip="${esc(`${p[2] || ''}\n${X.name || ''} ${fx(p[0])}\n${Y.name || ''} ${fy(p[1])}`)}"><circle cx="${n1(px(p[0]))}" cy="${n1(py(p[1]))}" r="12" fill="transparent"/><circle cx="${n1(px(p[0]))}" cy="${n1(py(p[1]))}" r="5" fill="${col(p[3] || '--s1')}" fill-opacity=".75" stroke="var(--halo)" stroke-width="1.5"/></g>`).join('')}</svg>`;
  }

  const kinds = { time, ring, fall, pair, dots }, live = new Map();
  const draw = el => { const q = live.get(el), w = el.clientWidth; if (w && w !== q.w) { q.w = w; if (el.matches(':hover')) hide(); try { kinds[q.o.type || 'time'](el, q.o); } catch (e) { console.error(e); } } }; // 一张图画不出来，不能连累页面其他部分
  const ro = new ResizeObserver(list => list.forEach(e => draw(e.target)));
  /* 再调一次就是更新：plot('名字',{…新的参数})；plot('名字', null) 清空，之后改窗口大小也不会再画回来 */
  return (name, o) => document.querySelectorAll(`[data-chart="${name}"]`).forEach(el => { if (!o) { live.delete(el); ro.unobserve(el); el.replaceChildren(); hide(); return; } live.set(el, { o, w: 0 }); draw(el); ro.observe(el); });
})();
