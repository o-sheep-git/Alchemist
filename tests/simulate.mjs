import { pathToFileURL } from 'node:url';
import { areas, goal, recipes, materials, materialArea } from '../js/data.mjs';
import { createGame, expandRecipe } from '../js/game.mjs';

export function seededRandom(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

// 秒単位。判断で立ち止まる間も、自動生産とゲーム内時計は進む。
export const policies = {
  beginner: { tap: 0.62, switch: 3.2, decision: 11.2, maxSpend: 0.18, auto: 0.78, tryAutomation: true },
  investment: { tap: 0.38, switch: 1.8, decision: 4, maxSpend: 0.6, auto: 0.65 },
  basicOrders: { tap: 0.34, switch: 1.5, decision: 3, maxSpend: 0.45, auto: 0.55, basic: true },
  automation: { tap: 0.39, switch: 1.5, decision: 3, maxSpend: 0.55, auto: 1.35 },
  fastest: { tap: 0.16, switch: 0.74, decision: 1.13, maxSpend: 0.55, auto: 0.77, replaceStale: true },
};

export function simulate(seed, policy, trace) {
  const game = createGame({ random: seededRandom(seed) });
  if (trace) {
    const actions = ['advance', 'gather', 'craft', 'upgrade', 'deliver', 'replace', 'unlockArea', 'buyFinalRecipe', 'deliverFinal', 'buySlot', 'configureSlot'];
    for (const action of actions) {
      const execute = game[action];
      game[action] = (...args) => {
        const result = execute(...args);
        if (action === 'advance' || result) trace.push([action, ...args]);
        return result;
      };
    }
  }
  const { state } = game;
  const marks = {};
  let time = 0;
  let screen = 'gather';
  let target = null;
  let nextInvestment = 0;
  let nextAutomation = 0;

  function spend(seconds, tab) {
    if (tab && screen !== tab) {
      time += policy.switch * 1000;
      screen = tab;
    }
    time += seconds * 1000;
    game.advance(time);
  }

  function plan(item, quantity, planStock = { ...state.stock }, work = {}, raw = {}) {
    const missing = Math.max(0, quantity - planStock[item]);
    planStock[item] = Math.max(0, planStock[item] - quantity);
    if (!missing) return { work, raw };
    if (Object.hasOwn(materials, item)) {
      raw[item] = (raw[item] ?? 0) + missing;
    } else {
      for (const [id, count] of Object.entries(recipes[item].inputs)) plan(id, missing * count, planStock, work, raw);
      work[item] = (work[item] ?? 0) + missing;
    }
    return { work, raw };
  }

  const speed = (kind, target) => game.upgradeQuote(kind, target)?.capacity ?? 0;
  function estimate({ work, raw }) {
    const gatherTime = Object.entries(raw).reduce((sum, [id, n]) => {
      const stage = materialArea[id];
      const manualRate = speed('gather', stage) / areas[stage].materials.length / policy.tap;
      return sum + n / (manualRate + speed('collect', id));
    }, 0);
    const craftTime = Object.values(work).reduce((sum, n) => sum + Math.ceil(n / speed('craft')), 0) * policy.tap;
    return gatherTime + craftTime;
  }

  function invest(product, amount, milestone) {
    if (time < nextInvestment) return false;
    nextInvestment = time + policy.decision * 1000;
    const { raw, work } = plan(product, amount);
    const baseline = estimate({ raw, work });
    const projected = expandRecipe(product, amount);
    const budget = Math.min(state.money, milestone * policy.maxSpend);
    const candidates = [];
    function add(kind, id, benefit, tab) {
      const quote = game.upgradeQuote(kind, id);
      if (quote?.count && quote.cost <= budget && benefit > 0) {
        candidates.push({ kind, id, tab, score: benefit / (quote.cost + milestone * 0.002) });
      }
    }
    for (const [id, count] of Object.entries(projected)) {
      const stage = materialArea[id];
      const manual = speed('gather', stage) / areas[stage].materials.length / policy.tap;
      const auto = speed('collect', id);
      const potential = Math.max(raw[id] ?? 0, count * 0.35);
      const manualGain = potential * (1 / (manual + auto) - 1 / (manual * 2 + auto));
      const gather = candidates.find(candidate => candidate.kind === 'gather' && candidate.id === stage);
      if (gather) {
        const quote = game.upgradeQuote('gather', stage);
        gather.score += manualGain / (quote.cost + milestone * 0.002);
      } else {
        add('gather', stage, manualGain, 'gather');
      }
      const faster = auto ? auto * 2 : 1;
      const experiment = policy.tryAutomation && !marks.firstAutoCollect && state.levels.gather[0] >= 3 ? 12 : 1;
      add('collect', id, potential * (1 / (manual + auto) - 1 / (manual + faster)) * policy.auto * experiment, 'gather');
    }

    const craftGain = Object.values(work).reduce((sum, n) => sum
      + (Math.ceil(n / speed('craft')) - Math.ceil(n / (speed('craft') * 2))) * policy.tap, 0);
    add('craft', undefined, craftGain, 'craft');
    for (const [index, slot] of state.slots.entries()) {
      const n = work[slot.item] ?? 0;
      const rate = speed('slot', index);
      add('slot', index, Math.min(n, baseline * rate) * policy.tap / speed('craft') * policy.auto, 'craft');
    }
    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    if (!best) return false;
    spend(policy.tap, best.tab);
    game.upgrade(best.kind, best.id, 1);
    marks.firstUpgrade ??= time;
    if (best.kind === 'collect') marks.firstAutoCollect ??= time;
    return true;
  }

  function automate(product, amount) {
    if (time < nextAutomation) return false;
    nextAutomation = time + policy.decision * 1600;
    const needs = plan(product, amount);
    const desired = Object.entries(needs.work).filter(([id]) => id !== goal.item)
      .sort((a, b) => b[1] - a[1]);
    if (!desired.length) return false;
    const slot = state.slots.length;
    const remaining = desired.reduce((sum, [, count]) => sum + count, 0);
    const experiment = policy.tryAutomation && slot === 0 ? 3 : 10;
    if (remaining > (experiment + slot * 24) / policy.auto && game.buySlot()) {
      spend(policy.tap, 'craft');
      marks.firstAutoCraft ??= time;
      return true;
    }
    let changed = false;
    for (const [index, machine] of state.slots.entries()) {
      const [id, count] = desired[index] ?? [];
      const item = count >= 2 ? id : null;
      if (machine.item === item && machine.enabled === Boolean(item)) continue;
      spend(policy.tap, 'craft');
      game.configureSlot(index, item, Boolean(item));
      changed = true;
    }
    return changed;
  }

  while (time < 7200000 && !state.clear) {
    const next = areas[state.stage + 1];
    const milestone = next?.price ?? goal.price;
    if (next && state.money >= next.price) {
      spend(policy.tap + policy.decision, 'gather');
      game.unlockArea(state.stage + 1);
      marks[next.id] = time;
      if (policy.replaceStale && state.now >= state.replaceAt) {
        spend(policy.tap, 'orders');
        game.replace(state.orders[2].id);
      }
      target = null;
      continue;
    }
    if (!next && !state.finalRecipe && state.money >= goal.price) {
      spend(policy.tap + policy.decision, 'craft');
      game.buyFinalRecipe();
      marks.recipe = time;
    }
    if (state.finalRecipe && state.stock[goal.item]) {
      spend(policy.tap, 'orders');
      game.deliverFinal();
      break;
    }
    if (!state.finalRecipe && !state.orders.some(o => o.id === target?.id)) {
      spend(policy.decision, 'orders');
      const sorted = state.orders.map(order => ({
        order, value: order.reward * (policy.basic && recipes[order.item].stage === 0 ? 5 : 1)
          / (policy.decision + estimate(plan(order.item, order.quantity))),
      })).sort((a, b) => b.value - a.value);
      target = sorted[0].order;
    }
    const product = state.finalRecipe ? goal.item : target.item;
    const quantity = state.finalRecipe ? goal.quantity : target.quantity;
    if (!state.finalRecipe && state.stock[product] >= quantity) {
      spend(policy.tap, 'orders');
      const order = game.deliver(target.id);
      if (!order) {
        // 自動錬金で依頼品が使われたら、次の判断で割り当てを更新する。
        nextAutomation = time;
      } else {
        marks.firstOrder ??= time;
        target = null;
      }
      continue;
    }
    if (automate(product, quantity)) continue;
    if (invest(product, quantity, milestone)) continue;

    const { work, raw } = plan(product, quantity);
    if (policy === policies.beginner && !marks.firstCraft && state.stage === 0) {
      const early = Object.keys(recipes).find(id => game.craftable(id));
      if (early) {
        spend(policy.tap, 'craft');
        game.craft(early);
        marks.firstCraft = time;
        continue;
      }
    }
    const canCraft = Object.entries(work).filter(([id]) => game.craftable(id))
      .sort(([a], [b]) => Number(a !== product) - Number(b !== product));
    if (canCraft.length) {
      spend(policy.tap, 'craft');
      if (game.craft(canCraft[0][0])) marks.firstCraft ??= time;
      continue;
    }
    const needed = Object.entries(raw).sort(([a, countA], [b, countB]) =>
      countB / (speed('gather', materialArea[b]) + speed('collect', b)) -
      countA / (speed('gather', materialArea[a]) + speed('collect', a)));
    spend(policy.tap, 'gather');
    if (needed.length) game.gather(materialArea[needed[0][0]]);
  }
  for (const name of Object.keys(marks)) marks[name] -= state.startedAt ?? 0;
  return { seed, minutes: state.clear ? state.clear.elapsed / 60000 : null, marks, stats: state.stats, stage: state.stage };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const selected = process.argv.slice(2);
  const seeds = selected.includes('--suite')
    ? [7, 19, 42, 71, 100, 233, 914, ...Array.from({ length: 40 }, (_, i) => (i + 1) * 1009)]
    : selected.map(Number);
  if (!seeds.length) seeds.push(7, 19, 42, 71, 100, 233, 914);
  if (seeds.some(seed => !Number.isInteger(seed) || seed < 0)) throw new Error('シードは0以上の整数にしてください');
  for (const [name, policy] of Object.entries(policies)) {
    const results = seeds.map(seed => simulate(seed, policy));
    const times = results.map(r => r.minutes).filter(time => time !== null).sort((a, b) => a - b);
    const mid = Math.floor(times.length / 2);
    const median = times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2;
    const band = times.length ? `${times[0].toFixed(1)}〜${times.at(-1).toFixed(1)}分（中央値 ${median.toFixed(1)}分）` : '未クリア';
    console.log(`${name}: ${times.length}/${seeds.length}件クリア、${band}`);
    if (times.length < seeds.length) console.log('  未クリア:', results.filter(r => r.minutes === null).map(r => r.seed));
    const example = results.find(r => r.seed === 42) ?? results[0];
    console.log('  代表例（秒）', Object.fromEntries(Object.entries(example.marks).map(([key, value]) => [key, Math.round(value / 1000)])), example.stats);
  }
}
