import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';

const isCount = n => Number.isSafeInteger(n) && n >= 0;
function fingerprint(...parts) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}
function randomSize(min, max, seed) {
  const width = BigInt(max - min + 1);
  const space = 1n << 64n;
  for (let attempt = 0; ; attempt++) {
    const n = BigInt('0x' + fingerprint('size', seed, attempt).slice(0, 16));
    if (n < space - space % width) return min + Number(n % width);
  }
}

/** One record is the sampling unit even if several people speak in it. */
export function selectTexts(inputs, options = {}) {
  if (typeof inputs === 'string') inputs = [inputs];
  assert.ok(Array.isArray(inputs), 'texts 须为数组');
  assert.ok(options.rounds===undefined || options.rounds===1, '多轮抽取请调用 composeTextSeries');
  const {mode = options.count === undefined ? 'all' : 'random', count, roles, seed} = options;
  assert.ok(['all','random','first'].includes(mode), '抽取方式须为 all、random 或 first');
  assert.ok(!roles || (Array.isArray(roles) && roles.every(r => typeof r === 'string' && r.trim())), 'roles 须为身份数组');
  assert.ok(seed === undefined || typeof seed === 'string' || Number.isSafeInteger(seed), 'seed 须为字符串或整数');
  assert.ok(mode === 'random' || seed === undefined, 'seed 仅用于随机抽取');
  const ids = new Set();
  for (const row of inputs) {
    if (row?.id == null) continue;
    assert.ok(typeof row.id === 'string' && row.id.trim(), '已提供的文本编号须为非空字符串');
    assert.ok(!ids.has(row.id), '文本编号重复：' + row.id);
    ids.add(row.id);
  }
  const occurrences = new Map();
  const records = inputs.map(row => {
    const text = typeof row === 'string' ? row : row?.text ?? row?.transcript;
    assert.ok(typeof text === 'string' && text.trim(), '每段输入须有原文');
    let id = row.id;
    if (id == null) {
      const base = 'T-' + fingerprint('text',text).slice(0,20);
      let n = occurrences.get(base) ?? 0;
      do { n++; id = base + (n === 1 ? '' : '-' + n); } while (ids.has(id));
      occurrences.set(base,n);
      ids.add(id);
    }
    const recordRoles = row.roles ?? (row.role ? [row.role] : []);
    assert.ok(Array.isArray(recordRoles) && recordRoles.every(r => typeof r === 'string' && r.trim()), '文本角色须为字符串数组');
    return {id, text, roles:[...recordRoles]};
  });
  const eligible = roles?.length ? records.filter(r => r.roles.some(role => roles.includes(role))) : records;
  let low = eligible.length, high = eligible.length;
  if (mode === 'all') {
    assert.ok(count === undefined, '全选时无需指定数量');
  } else {
    [low,high] = Array.isArray(count) ? count : [count,count];
    assert.ok((!Array.isArray(count) || count.length === 2) && isCount(low) && isCount(high) && low <= high, '数量须为非负整数或 [最少,最多]');
    assert.ok(mode === 'random' || low === high, '范围数量采用随机模式');
  }
  let ordered = eligible, size = Math.min(high, eligible.length), usedSeed = null;
  if (mode === 'random') {
    usedSeed = String(seed ?? randomBytes(12).toString('hex'));
    size = randomSize(Math.min(low, eligible.length), size, usedSeed);
    // Hash-ranking keeps a draw independent of the order in which a corpus was supplied.
    ordered = eligible.map(r => ({r,rank:fingerprint('record',usedSeed,r.id)}))
      .sort((a,b) => a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : a.r.id.localeCompare(b.r.id)).map(x => x.r);
  }
  const rows = ordered.slice(0,size);
  return {rows, audit:{mode,seed:usedSeed,requested:count ?? 'all',roles:roles ?? [],
    available:records.length,eligible:eligible.length,selected:rows.length,
    shortfall:Math.max(0,low-eligible.length),ids:rows.map(r => r.id)}};
}
