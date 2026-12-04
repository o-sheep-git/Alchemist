import { pathToFileURL } from 'node:url';
import { areas, balance, goal, recipes, materials, materialArea } from '../js/data.mjs';
import { createGame, expandRecipe } from '../js/game.mjs';

export function seededRandom(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

// 秒単位。判断で立ち止まる間も、自動生産とゲーム内時計は進む。
export const policies = {
  beginner: { tap: 0.62, switch: 3.2, decision: 11.2, maxSpend: 0.18, auto: 0.78, tryAutomation: true, travel: 1.35, study: 22 },
  investment: { tap: 0.38, switch: 1.8, decision: 4, maxSpend: 0.6, auto: 0.65 },
  basicOrders: { tap: 0.34, switch: 1.5, decision: 3, maxSpend: 0.45, auto: 0.55, basic: true },
  automation: { tap: 0.39, switch: 1.5, decision: 3, maxSpend: 0.55, auto: 1.35, bufferCraft: true },
  fastest: { tap: 0.16, switch: 0.74, decision: 1.13, maxSpend: 0.55, auto: 0.77, replaceStale: true },
};

const rawPerItem = Object.fromEntries(Object.keys(recipes).map(id => [id, expandRecipe(id)]));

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
  const gatherAtUnlock = {};
  const stageSamples = areas.map(() => []);
  const ordersByRegion = areas.map(() => 0);
  let manualCrafted = 0;
  let time = 0;
  let screen = 'gather';
  let selectedRecipe = Object.keys(recipes)[0];
  let selectedArea = 0;
  const checkedRecipes = new Set();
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

  function craftRecipe(id) {
    if (id !== selectedRecipe) {
      spend(policy.tap, 'craft');
      selectedRecipe = id;
    }
    if (policy.study && recipes[id].stage > 0 && !checkedRecipes.has(id)) {
      spend(policy.study);
      checkedRecipes.add(id);
    }
    spend(policy.tap, 'craft');
    const made = game.craft(id);
    manualCrafted += made;
    return made;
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
  const rawStock = () => Object.keys(materials).reduce((sum, id) => sum + state.stock[id], 0);

  function snapshot(force = false) {
    const area = areas[state.stage];
    const samples = stageSamples[state.stage];
    if (!force && samples.length && time - samples.at(-1).time < 15000) return;
    const active = state.clear ? null : state.finalRecipe ? goal : target ?? state.orders[state.stage];
    const inventory = active ? plan(active.item, active.quantity) : { raw: {}, work: {} };
    const missing = [...Object.entries(inventory.raw), ...Object.entries(inventory.work)]
      .filter(([id]) => id !== active?.item)
      .sort(([, a], [, b]) => b - a).slice(0, 3);
    const collector = Object.fromEntries(area.materials.map(id => {
      const quote = game.upgradeQuote('collect', id);
      const increase = quote.nextCapacity - quote.capacity;
      return [id, {
        rate: Math.round(quote.capacity * 10) / 10, stock: state.stock[id],
        goldPerRate: increase > 0 ? Math.round(quote.cost / increase) : null,
      }];
    }));
    samples.push({ time, gathered: state.stats.gathered, rawStock: rawStock(), orders: state.stats.orders,
      manualGather: game.gatherCapacity(state.stage), currentOrder: state.orders[state.stage].quantity,
      collector, missing, ordersByRegion: [...ordersByRegion] });
  }
  function estimate({ work, raw }) {
    const gatherTime = Object.entries(raw).reduce((sum, [id, n]) => {
      const stage = materialArea[id];
      const manualRate = speed('gather', stage) / areas[stage].materials.length / policy.tap;
      return sum + n / (manualRate + speed('collect', id));
    }, 0);
    const craftTime = Object.entries(work).reduce((sum, [id, n]) => sum + Math.ceil(n / game.manualCraftLimit(id)), 0) * policy.tap;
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
      if (quote?.affordable && quote.cost <= budget && benefit > 0) {
        candidates.push({ kind, id, tab, score: benefit / (quote.cost + milestone * 0.002) });
      }
    }
    let gatherGain = 0;
    let gatherRegion = state.stage;
    let largestGain = 0;
    for (const [id, count] of Object.entries(projected)) {
      const stage = materialArea[id];
      const gather = game.upgradeQuote('gather', stage);
      const auto = speed('collect', id);
      const divisor = areas[stage].materials.length * policy.tap;
      const manual = gather.capacity / divisor;
      const nextManual = gather.nextCapacity / divisor;
      const potential = Math.max(raw[id] ?? 0, count * 0.24 - state.stock[id]);
      const gain = potential * (1 / (manual + auto) - 1 / (nextManual + auto));
      gatherGain += gain;
      if (gain > largestGain) {
        largestGain = gain;
        gatherRegion = stage;
      }
      const quote = game.upgradeQuote('collect', id);
      const experiment = policy.tryAutomation && !marks.firstAutoCollect && state.levels.gather >= 3 ? 12 : 1;
      if (policy.autoCollect !== false) {
        // 余裕があれば、購入後に数段強化する効果も見て投資先を決める。
        const canBuild = !policy.tryAutomation && !quote.level && budget >= quote.cost * 10 && state.stage > 0;
        const faster = quote.nextCapacity * (canBuild ? 8 : 1);
        const gain = potential * (1 / (manual + auto) - 1 / (manual + faster)) / (canBuild ? 3 : 1);
        add('collect', id, gain * policy.auto * experiment, 'gather');
      }
    }
    add('gather', gatherRegion, gatherGain, 'gather');
    for (const [index, slot] of state.slots.entries()) {
      const n = work[slot.item] ?? 0;
      const quote = game.upgradeQuote('slot', index);
      if (!slot.item || !n) continue;
      const supply = Math.min(...Object.entries(rawPerItem[slot.item]).map(([id, count]) =>
        (speed('collect', id) + state.stock[id] / Math.max(10, baseline)) / count));
      const extra = Math.max(0, Math.min(quote.nextCapacity, supply * 2) - quote.capacity);
      const saved = Math.min(n, baseline * extra) / game.manualCraftLimit(slot.item);
      add('slot', index, saved * policy.tap * policy.auto, 'craft');
    }
    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    if (!best) return false;
    spend(policy.tap, best.tab);
    game.upgrade(best.kind, best.id);
    marks.firstUpgrade ??= time;
    if (best.kind === 'collect') marks.firstAutoCollect ??= time;
    return true;
  }

  function automate(product, amount) {
    if (policy.autoCraft === false) return false;
    if (time < nextAutomation) return false;
    nextAutomation = time + policy.decision * 1600;
    const needs = plan(product, amount);
    const desired = Object.entries(needs.work).filter(([id]) => id !== goal.item)
      .sort(([a, na], [b, nb]) => nb / game.manualCraftLimit(b) - na / game.manualCraftLimit(a));
    if (!desired.length) return false;
    const slot = state.slots.length;
    const remaining = desired.reduce((sum, [id, count]) => sum + count / game.manualCraftLimit(id), 0);
    const experiment = policy.tryAutomation && slot === 0 ? 2 : 4;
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
    snapshot();
    const next = areas[state.stage + 1];
    const milestone = next?.price ?? goal.price;
    if (next && state.money >= next.price) {
      spend(policy.tap + policy.decision, 'gather');
      snapshot(true);
      game.unlockArea(state.stage + 1);
      marks[next.id] = time;
      gatherAtUnlock[next.id] = { level: state.levels.gather, capacity: game.gatherCapacity(state.stage) };
      target = null;
      continue;
    }
    // 最終レシピの購入で資金を使い切らず、最終工程の素材と枠の強化資金を残す。
    const finalReserve = goal.price * 0.12;
    if (!next && !state.finalRecipe && state.money >= goal.price + finalReserve) {
      spend(policy.tap + policy.decision, 'craft');
      game.buyFinalRecipe();
      marks.recipe = time;
    }
    if (state.finalRecipe && state.stock[goal.item]) {
      spend(policy.tap);
      game.deliverFinal();
      break;
    }
    if (!state.finalRecipe && !state.orders.some(order => order.id === target?.id)) {
      const ready = state.orders.filter(order => state.stock[order.item] >= order.quantity)
        .sort((a, b) => b.reward - a.reward);
      if (ready.length) {
        target = ready[0];
      } else {
        spend(policy.decision);
        const ranked = state.orders.map(order => {
          const seconds = estimate(plan(order.item, order.quantity));
          const preference = policy.basic && order.region === 0 ? 1.8
            : order.region === state.stage ? (policy.tryAutomation || policy.bufferCraft ? 1.4 : 1.15) : 1;
          return { order, seconds, score: order.reward * preference / (policy.decision + seconds) };
        }).sort((a, b) => b.score - a.score);
        target = ranked[0].order;
        if (policy.replaceStale && target.region < state.stage && ranked[0].seconds > 25 && state.now >= state.replaceAt) {
          spend(policy.tap);
          game.replace(target.id);
          target = state.orders[target.region];
        }
      }
    }
    const product = state.finalRecipe ? goal.item : target.item;
    const quantity = state.finalRecipe ? goal.quantity : target.quantity;
    if (!state.finalRecipe && state.stock[product] >= quantity) {
      spend(policy.tap);
      const order = game.deliver(target.id);
      if (!order) {
        // 自動錬金で依頼品が使われたら、次の判断で割り当てを更新する。
        nextAutomation = time;
      } else {
        marks.firstOrder ??= time;
        ordersByRegion[order.region]++;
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
        if (craftRecipe(early)) marks.firstCraft = time;
        continue;
      }
    }
    const canCraft = Object.entries(work).filter(([id, count]) => {
      // 最終工程では、材料が流入するたびに数個ずつ作るのでなく、まとまるまで待つ。
      const fill = policy.bufferCraft || state.finalRecipe ? 0.2 : 0;
      const batch = Math.max(1, Math.ceil(Math.min(count, game.manualCraftLimit(id)) * fill));
      return game.craftable(id) >= batch;
    }).sort(([a], [b]) => Number(a !== product) - Number(b !== product));
    if (canCraft.length) {
      if (craftRecipe(canCraft[0][0])) marks.firstCraft ??= time;
      continue;
    }
    const needed = Object.entries(raw).sort(([a, countA], [b, countB]) =>
      countB / (speed('gather', materialArea[b]) + speed('collect', b)) -
      countA / (speed('gather', materialArea[a]) + speed('collect', a)));
    const source = needed.length ? materialArea[needed[0][0]] : selectedArea;
    if (source !== selectedArea) {
      spend(policy.travel ?? policy.tap, 'gather');
      selectedArea = source;
    }
    spend(policy.tap, 'gather');
    if (needed.length) game.gather(source);
  }
  for (const name of Object.keys(marks)) marks[name] -= state.startedAt ?? 0;
  snapshot(true);
  const phases = stageSamples.filter(samples => samples.length).map(samples => {
    const entry = samples[0];
    const exit = samples.at(-1);
    const halfway = (entry.time + exit.time) / 2;
    const mid = samples.reduce((closest, sample) => Math.abs(sample.time - halfway) < Math.abs(closest.time - halfway) ? sample : closest);
    const supply = exit.gathered - entry.gathered;
    const consumed = supply + entry.rawStock - exit.rawStock;
    const deliveries = exit.orders - entry.orders;
    return { entry, mid, exit, supply, consumed, deliveries };
  });
  return { seed, minutes: state.clear ? state.clear.elapsed / 60000 : null, marks, gatherAtUnlock, stats: state.stats,
    rawStock: rawStock(), autoCrafted: state.stats.crafted - manualCrafted, ordersByRegion, phases };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const selected = process.argv.slice(2);
  const numericArgs = selected.filter(arg => arg !== '--phases');
  const seeds = numericArgs.includes('--suite')
    ? [7, 19, 42, 71, 100, 233, 914, ...Array.from({ length: 40 }, (_, i) => (i + 1) * 1009)]
    : numericArgs.map(Number);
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
    console.log('  代表例（秒）', Object.fromEntries(Object.entries(example.marks).map(([key, value]) => [key, Math.round(value / 1000)])), example.gatherAtUnlock, example.stats, '素材残量', example.rawStock, '自動作成数', example.autoCrafted, 'エリア別納品', example.ordersByRegion);
    if (selected.includes('--phases')) console.log(JSON.stringify(example.phases));
  }
}
