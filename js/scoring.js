// 計分規則（純函式，主控端計算）
// choice：答對 1000 × (1 − 秒數/限時/2)，最低 500；連對第 2 題起 +100，最多 +500；雙倍題 ×2
// number：最接近者 1000，其餘依誤差遞減，誤差超過 50% 為 0；雙倍題 ×2
// couple：猜中 Dia 的答案 800；雙倍題 ×2
// sort：12 張照片排序，排對 c 張得 2000 × c ÷ 12（全對 2000）
// zhuazhou：第一個猜中 1000 + 2000 ×（1 − 選此物人數 ÷ 總下注人數）；第二個 +500；速度 +300

export function computeResults(q, answers, prevScores, ctx = {}) {
  answers = answers || {};
  prevScores = prevScores || {};
  const mult = q.double ? 2 : 1;
  const results = {};
  const uids = new Set([...Object.keys(answers), ...Object.keys(ctx.players || {})]);

  if (q.type === 'choice') {
    const limit = (q.time || 20) * 1000;
    for (const uid of uids) {
      const a = answers[uid];
      const prevStreak = prevScores[uid]?.streak || 0;
      if (!a || a.choice == null) { results[uid] = { pts: 0, correct: false, answered: false, streak: 0 }; continue; }
      const ms = Math.max(0, Math.min(limit, (a.at || 0) - (ctx.startAt || 0)));
      const correct = a.choice === q.answer;
      const streak = correct ? prevStreak + 1 : 0;
      const base = correct ? Math.max(500, Math.round(1000 * (1 - ms / limit / 2))) : 0;
      const bonus = correct ? Math.min(500, 100 * (streak - 1)) : 0;
      results[uid] = { pts: base * mult + bonus, correct, answered: true, ms, choice: a.choice, streak, bonus };
    }
  } else if (q.type === 'number') {
    const ans = Number(q.answer);
    const denom = Math.max(Math.abs(ans), ((q.max ?? 100) - (q.min ?? 0)) * 0.1, 1);
    const errs = {};
    for (const uid of uids) {
      const a = answers[uid];
      if (a && a.value != null && !Number.isNaN(Number(a.value))) errs[uid] = Math.abs(Number(a.value) - ans) / denom;
    }
    const minErr = Math.min(...Object.values(errs));
    for (const uid of uids) {
      const prevStreak = prevScores[uid]?.streak || 0;
      if (!(uid in errs)) { results[uid] = { pts: 0, correct: false, answered: false, streak: prevStreak }; continue; }
      const e = errs[uid];
      const closest = e === minErr;
      const base = closest ? 1000 : Math.round(1000 * Math.max(0, 1 - e / 0.5));
      results[uid] = { pts: base * mult, correct: closest, closest, answered: true, value: Number(answers[uid].value), err: e, ms: (answers[uid].at || 0) - (ctx.startAt || 0), streak: prevStreak };
    }
  } else if (q.type === 'couple') {
    const target = ctx.diaAnswer;
    for (const uid of uids) {
      const a = answers[uid];
      const prevStreak = prevScores[uid]?.streak || 0;
      if (!a || a.choice == null) { results[uid] = { pts: 0, correct: false, answered: false, streak: prevStreak }; continue; }
      const correct = target != null && a.choice === target;
      results[uid] = { pts: correct ? 800 * mult : 0, correct, answered: true, choice: a.choice, ms: (a.at || 0) - (ctx.startAt || 0), streak: prevStreak };
    }
  } else if (q.type === 'sort') {
    // 排序題：每張放對位置算一張，排對越多分數越高（全對 2000 分）
    const correct = ctx.correctOrder || [];
    const n = correct.length || 1;
    for (const uid of uids) {
      const a = answers[uid];
      const prevStreak = prevScores[uid]?.streak || 0;
      if (!a || !Array.isArray(a.order)) { results[uid] = { pts: 0, correct: false, answered: false, c: 0, streak: prevStreak }; continue; }
      const c = correct.filter((id, k) => a.order[k] === id).length;
      results[uid] = { pts: Math.round(2000 * c / n) * mult, correct: c === n, answered: true, c, n, ms: (a.at || 0) - (ctx.startAt || 0), streak: prevStreak };
    }
  } else if (q.type === 'zhuazhou') {
    const res = ctx.zz || {};
    const bets = Object.entries(answers).filter(([, a]) => a && a.first);
    const total = bets.length || 1;
    const cnt = bets.filter(([, a]) => a.first === res.first).length;
    for (const uid of uids) {
      const a = answers[uid];
      const prevStreak = prevScores[uid]?.streak || 0;
      if (!a || !a.first) { results[uid] = { pts: 0, correct: false, answered: false, streak: prevStreak }; continue; }
      const hitFirst = !!res.first && res.first !== 'none' && a.first === res.first;
      const hitSecond = !!res.second && a.second === res.second;
      const hitSpeed = res.speed != null && a.speed === res.speed;
      const firstPts = hitFirst ? Math.round(1000 + 2000 * (1 - cnt / total)) : 0;
      const pts = firstPts + (hitSecond ? 500 : 0) + (hitSpeed ? 300 : 0);
      results[uid] = { pts, correct: hitFirst, answered: true, hitFirst, hitSecond, hitSpeed, firstPts, first: a.first, second: a.second || null, speed: a.speed ?? null, streak: prevStreak };
    }
  }

  const scores = {};
  for (const [uid, r] of Object.entries(results)) {
    const prev = prevScores[uid] || { total: 0, streak: 0 };
    scores[uid] = { total: (prev.total || 0) + r.pts, streak: r.streak ?? prev.streak ?? 0, last: r.pts };
  }
  return { results, scores };
}

export function optionStats(answers, n) {
  const counts = Array(n).fill(0);
  for (const a of Object.values(answers || {})) if (a && a.choice != null && a.choice < n) counts[a.choice]++;
  return counts;
}
