// 匯出：作答紀錄 CSV、排行榜 CSV、紀念冊 HTML、完整備份 JSON（全部在主控電腦產生）
import { SPEED, esc, rankList, itemGlyph } from './common.js';

const BOM = '﻿';
const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCSV = (rows) => BOM + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');

function download(name, content, type) {
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

function answerText(q, a) {
  if (!a) return '';
  if (q.type === 'choice' || q.type === 'couple') return a.choice != null ? `${'ABCD'[a.choice]}. ${q.options[a.choice] ?? ''}` : '';
  if (q.type === 'number') return a.value != null ? `${a.value} ${q.unit || ''}`.trim() : '';
  if (q.type === 'zhuazhou') {
    const name = (id) => q.items.find((i) => i.id === id)?.name || '';
    return `第一個：${name(a.first)}／第二個：${name(a.second) || '—'}／速度：${SPEED[a.speed] ?? '—'}`;
  }
  return '';
}

function correctText(q, rev) {
  if (q.type === 'choice') return `${'ABCD'[q.answer]}. ${q.options[q.answer]}`;
  if (q.type === 'number') return `${q.answer} ${q.unit || ''}`.trim();
  if (q.type === 'sort') return q.items.map((i) => i.label || i.photo).join(' → ');
  if (q.type === 'couple') return rev?.answer != null ? `Dia：${q.options[rev.answer]}${rev.hank != null ? `／Hank：${q.options[rev.hank]}` : ''}` : '';
  if (q.type === 'zhuazhou') {
    const name = (id) => (id === 'none' ? '拒抓' : q.items.find((i) => i.id === id)?.name || '');
    return rev ? `第一個：${name(rev.first)}／第二個：${name(rev.second) || '—'}／速度：${SPEED[rev.speed] ?? '—'}` : '';
  }
  return '';
}

export function buildExports(room, game, flat) {
  room = room || {};
  const players = room.players || {};
  const scores = room.scores || {};
  const results = room.results || {};
  const answers = room.answers || {};
  const reveals = room.reveals || {};
  const ranked = rankList(players, scores);
  const order = ranked.map((p) => p.uid);

  // 1. 作答紀錄
  const rows = [['回合', '題號', '題目', '名次', '暱稱', '作答', '正確答案', '結果', '作答秒數', '得分']];
  for (const q of flat) {
    if (!results[q.key] && !answers[q.key]) continue;
    for (const uid of order) {
      const p = players[uid];
      const a = answers[q.key]?.[uid];
      const r = results[q.key]?.[uid];
      const status = !a ? '未作答' : q.type === 'sort' ? (r?.correct ? '全對' : `${r?.c ?? 0} 張正確`) : q.type === 'number' ? (r?.closest ? '最接近' : '—') : r?.correct ? '答對' : (q.type === 'zhuazhou' ? (r?.pts ? '部分猜中' : '沒猜中') : '答錯');
      rows.push([q.roundTitle, q.inRound + 1, q.text, ranked.find((x) => x.uid === uid)?.rank, p.name, q.type === 'sort' ? (a ? `排對 ${r?.c ?? 0}/${q.items.length} 張` : '') : answerText(q, a), correctText(q, reveals[q.key]), status,
        r?.ms != null && q.type !== 'zhuazhou' ? (r.ms / 1000).toFixed(1) : '', r?.pts ?? 0]);
    }
  }
  const answersCSV = toCSV(rows);

  // 2. 排行榜
  const boardCSV = toCSV([['名次', '頭像', '暱稱', '總分', '給漢堡的祝福'], ...ranked.map((p) => [p.rank, p.avatar, p.name, p.total, p.wish || ''])]);

  // 3. 紀念冊
  const memorial = buildMemorial(room, game, flat, ranked);

  // 4. 備份
  const backup = JSON.stringify({ exportedAt: new Date().toISOString(), game, room }, null, 2);

  return { answersCSV, boardCSV, memorial, backup };
}

export function downloadExports(room, game, flat) {
  const { answersCSV, boardCSV, memorial, backup } = buildExports(room, game, flat);
  const tag = '漢堡大挑戰';
  download(`${tag}-作答紀錄.csv`, answersCSV, 'text/csv;charset=utf-8');
  setTimeout(() => download(`${tag}-排行榜.csv`, boardCSV, 'text/csv;charset=utf-8'), 400);
  setTimeout(() => download(`${tag}-紀念冊.html`, memorial, 'text/html;charset=utf-8'), 800);
  setTimeout(() => download(`${tag}-完整備份.json`, backup, 'application/json'), 1200);
}

function buildMemorial(room, game, flat, ranked) {
  const zzq = flat.find((q) => q.type === 'zhuazhou');
  const zzRev = zzq ? room.reveals?.[zzq.key] : null;
  const zzAns = zzq ? room.answers?.[zzq.key] || {} : {};
  const counts = {};
  for (const a of Object.values(zzAns)) if (a?.first) counts[a.first] = (counts[a.first] || 0) + 1;
  const max = Math.max(1, ...Object.values(counts));
  const item = (id) => zzq?.items.find((i) => i.id === id);
  const firstItem = zzRev ? item(zzRev.first) : null;
  const secondItem = zzRev ? item(zzRev.second) : null;
  const bestWish = room.awards?.bestWish;
  const created = room.meta?.createdAt ? new Date(room.meta.createdAt) : new Date();
  const dateStr = `${created.getFullYear()}.${String(created.getMonth() + 1).padStart(2, '0')}.${String(created.getDate()).padStart(2, '0')}`;

  const zzBars = zzq ? zzq.items.slice().sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0)).map((it) => `
    <div class="bar-row ${zzRev?.first === it.id ? 'hit' : ''}"><span class="bl">${itemGlyph(it)} ${esc(it.name)}</span>
      <span class="bt"><i style="width:${((counts[it.id] || 0) / max) * 100}%"></i></span><span class="bn">${counts[it.id] || 0}</span></div>`).join('') : '';

  const cards = ranked.map((p) => {
    const a = zzAns[p.uid];
    const f = a ? item(a.first) : null;
    const s = a ? item(a.second) : null;
    return `<div class="gc ${bestWish === p.uid ? 'best' : ''}">
      <div class="gh"><span class="av">${esc(p.avatar)}</span><div><div class="gn">${esc(p.name)}</div><div class="gs">第 ${p.rank} 名 · ${p.total.toLocaleString()} 分</div></div>${bestWish === p.uid ? '<span class="tag">最佳祝福</span>' : ''}</div>
      ${f ? `<div class="gz">抓週預測：${itemGlyph(f)} ${esc(f.name)}${s ? `、${itemGlyph(s)} ${esc(s.name)}` : ''}</div>` : ''}
      ${p.wish ? `<div class="gw">「${esc(p.wish)}」</div>` : ''}
    </div>`;
  }).join('');

  const top = ranked.slice(0, 10).map((p) => `<tr><td class="r">${p.rank}</td><td>${esc(p.avatar)} ${esc(p.name)}</td><td class="s">${p.total.toLocaleString()}</td></tr>`).join('');

  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(game.babyName || '漢堡')} 周歲紀念冊</title>
<link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;700&family=Noto+Sans+TC:wght@400;700;900&display=swap" rel="stylesheet">
<style>
:root{--bun:#e9a23b;--bun-d:#c27a22;--let:#5fae3a;--tom:#e2483a;--che:#ffc532;--pat:#6b3a1f;--ink:#3b2414;--soft:#7a5b43;--cream:#fff7e8}
*{box-sizing:border-box}body{margin:0;font-family:'Noto Sans TC','PingFang TC','Microsoft JhengHei',sans-serif;color:var(--ink);background:var(--cream)}
.page{max-width:820px;margin:0 auto;padding:32px 28px}
.cover{text-align:center;padding:56px 20px 40px;background:var(--bun);color:#fff;border-radius:0 0 48px 48px;box-shadow:inset 0 -10px 0 var(--bun-d)}
.cover h1{font-size:44px;margin:12px 0 6px;font-weight:900;text-shadow:0 3px 0 var(--bun-d)}.cover p{margin:0;font-size:18px;font-weight:700}
.stack{display:inline-flex;flex-direction:column;align-items:center;width:120px}
.stack div{width:100%}.t1{height:48px;background:#f3b551;border-radius:70px 70px 10px 10px;box-shadow:inset 0 -6px 0 var(--bun-d)}.t2{height:12px;background:var(--let);border-radius:8px}.t3{height:9px;background:var(--che);width:104%!important}.t4{height:20px;background:var(--pat);border-radius:10px}.t5{height:18px;background:#f3b551;border-radius:6px 6px 22px 22px;box-shadow:inset 0 -5px 0 var(--bun-d)}
h2{font-size:24px;font-weight:900;margin:36px 0 14px;display:flex;align-items:center;gap:10px}h2::after{content:'';flex:1;height:4px;border-radius:4px;background:repeating-linear-gradient(90deg,var(--tom) 0 18px,var(--let) 18px 36px,var(--che) 36px 54px)}
.stats{display:flex;gap:12px;flex-wrap:wrap}.stat{flex:1;min-width:140px;background:#fff;border:3px solid #f3dcb5;border-radius:18px;padding:14px;text-align:center}.stat b{display:block;font-family:Fredoka,sans-serif;font-size:32px;color:var(--tom)}
table{width:100%;border-collapse:collapse;background:#fff;border-radius:16px;overflow:hidden;border:3px solid #f3dcb5}td{padding:9px 14px;border-bottom:1px solid #f6ead6;font-size:16px}td.r{font-family:Fredoka,sans-serif;font-weight:700;width:56px;text-align:center;color:var(--bun-d)}td.s{text-align:right;font-family:Fredoka,sans-serif;font-weight:700}
tr:nth-child(1) td{background:#fff6d6;font-weight:900}tr:nth-child(2) td{background:#eef8e8}tr:nth-child(3) td{background:#ffece9}
.zz{background:#fff;border:3px solid #f3dcb5;border-radius:18px;padding:18px}.zz .res{font-size:18px;font-weight:700;line-height:1.8;margin-bottom:12px}
.bar-row{display:grid;grid-template-columns:120px 1fr 40px;gap:10px;align-items:center;margin:5px 0;font-size:15px}.bt{height:14px;background:#f6ead6;border-radius:8px;overflow:hidden}.bt i{display:block;height:100%;background:var(--bun)}.bar-row.hit .bt i{background:var(--tom)}.bar-row.hit{font-weight:900}.bn{font-family:Fredoka,sans-serif;text-align:right}
.seal{display:inline-grid;place-items:center;width:1.15em;height:1.15em;border-radius:.2em;background:#d7263d;color:#fff;font-weight:900;font-size:.85em}
.cards{display:grid;grid-template-columns:1fr 1fr;gap:12px}.gc{background:#fff;border:3px solid #f3dcb5;border-radius:18px;padding:14px;break-inside:avoid}.gc.best{border-color:var(--tom)}
.gh{display:flex;align-items:center;gap:10px}.av{font-size:34px}.gn{font-weight:900;font-size:17px}.gs{color:var(--soft);font-size:13px;font-family:Fredoka,'Noto Sans TC',sans-serif}.tag{margin-left:auto;background:var(--tom);color:#fff;border-radius:99px;padding:2px 10px;font-size:12px;font-weight:700}
.gz{margin-top:8px;font-size:14px;color:var(--soft)}.gw{margin-top:8px;font-size:15px;line-height:1.6;background:#fff8ea;border-radius:12px;padding:8px 10px}
.foot{text-align:center;color:var(--soft);margin:40px 0 10px;font-size:14px}
@media print{body{background:#fff}.page{padding:0 8mm}.cover{border-radius:0 0 32px 32px;-webkit-print-color-adjust:exact;print-color-adjust:exact}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}h2{break-after:avoid}}
@page{size:A4;margin:12mm 0}
@media(max-width:600px){.cards{grid-template-columns:1fr}}
</style></head><body>
<div class="cover"><div class="stack"><div class="t1"></div><div class="t2"></div><div class="t3"></div><div class="t4"></div><div class="t5"></div></div>
<h1>${esc(game.babyName || '漢堡')} 周歲快樂！</h1><p>${esc(game.title || '漢堡大挑戰')} · ${dateStr}</p></div>
<div class="page">
<div class="stats"><div class="stat"><b>${ranked.length}</b>位賓客參加</div><div class="stat"><b>${flat.length}</b>道關卡</div><div class="stat"><b>${ranked.filter((p) => p.wish).length}</b>則祝福</div></div>
<h2>🏆 排行榜</h2><table>${top}</table>
${zzq ? `<h2>🎯 抓週大預測</h2><div class="zz"><div class="res">🥇 第一個抓到：${firstItem ? `${itemGlyph(firstItem)} ${esc(firstItem.name)}（${esc(firstItem.meaning)}）` : zzRev?.first === 'none' ? '拒抓！' : '—'}<br>
🥈 第二個：${secondItem ? `${itemGlyph(secondItem)} ${esc(secondItem.name)}` : '—'}　⏱ ${zzRev ? SPEED[zzRev.speed] ?? '' : ''}${zzRev?.elapsed != null ? `（${zzRev.elapsed.toFixed(1)} 秒）` : ''}</div>
<div style="color:var(--soft);font-size:14px;margin-bottom:6px">大家押的第一個</div>${zzBars}</div>` : ''}
<h2>💌 給${esc(game.babyName || '漢堡')}的話</h2><div class="cards">${cards}</div>
<div class="foot">🍔 謝謝大家陪${esc(game.babyName || '漢堡')}過第一個生日 🍔</div>
</div></body></html>`;
}
