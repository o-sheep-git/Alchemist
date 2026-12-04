import { areas, balance, goal, items, materials, materialArea, recipes } from './data.mjs';

const clamp = value => Math.min(Number.MAX_SAFE_INTEGER, value);
const emptyInventory = ids => Object.fromEntries(ids.map(id => [id, 0]));
const materialIds = Object.keys(materials);

export function expandRecipe(id, quantity = 1, result = {}, path = new Set()) {
  if (Object.hasOwn(materials, id)) {
    result[id] = (result[id] ?? 0) + quantity;
    return result;
  }
  if (path.has(id)) throw new Error('レシピに循環があります: ' + id);
  const nextPath = new Set(path).add(id);
  for (const [input, count] of Object.entries(recipes[id].inputs)) {
    expandRecipe(input, quantity * count, result, nextPath);
  }
  return result;
}

const recipeMaterials = Object.fromEntries(Object.keys(recipes).map(id => [id, expandRecipe(id)]));
const orderValues = Object.fromEntries(Object.entries(recipeMaterials).map(([id, raw]) => [
  id, Object.values(raw).reduce((sum, count) => sum + count, 0),
]));

const collectConfig = balance.equipment.collect;
const maxEquipmentLevel = Math.max(...areas.map(area => area.cap));
// 各倍率を丸めずに累積し、実際に在庫へ加える時だけ整数化する。
const collectGrowth = [0, 1];
for (let level = 2; level <= maxEquipmentLevel; level++) {
  const band = collectConfig.growth.find(entry => level <= entry.through) ?? collectConfig.growth.at(-1);
  collectGrowth[level] = collectGrowth[level - 1] * band.multiplier;
}

const regionalRecipes = areas.map((_, stage) =>
  Object.keys(recipes).filter(id => id !== goal.item && recipes[id].stage === stage));

const collectors = Object.fromEntries(materialIds.map(id => [id, {
  initial: materials[id].autoCollect?.initial ?? collectConfig.initial,
  price: materials[id].autoCollect?.price ?? collectConfig.price * materials[id].value,
  inflation: materials[id].autoCollect?.inflation ?? collectConfig.inflation,
}]));

function collectRate(id, level) {
  return collectors[id].initial * collectGrowth[level];
}

export function createGame({ now = 0, random = Math.random } = {}) {
  const state = {
    money: 0, stage: 0, finalRecipe: false, stock: emptyInventory(Object.keys(items)),
    levels: { gather: balance.equipment.gather.firstLevel, collect: emptyInventory(materialIds) },
    slots: [], orders: [], nextOrderId: 1, replaceAt: now, now, startedAt: null, clear: null,
    stats: { orders: 0, gold: 0, gathered: 0, crafted: 0, gatherTaps: 0, craftTaps: 0 },
  };
  const fractions = emptyInventory(materialIds);
  state.orders.push(newOrder(0));

  function start() {
    state.startedAt ??= state.now;
  }

  function record(key, amount = 1) {
    state.stats[key] = clamp(state.stats[key] + amount);
  }

  function creditStock(id, quantity) {
    const old = state.stock[id];
    state.stock[id] = clamp(old + quantity);
    return state.stock[id] - old;
  }

  function unlocked(id) {
    return Object.hasOwn(recipes, id) && recipes[id].stage <= state.stage
      && (id !== goal.item || state.finalRecipe);
  }

  function newOrder(region, excludedItem) {
    const config = balance.order;
    const stage = state.stage;
    const pool = regionalRecipes[region].filter(id => id !== excludedItem);
    const item = pool[Math.floor(random() * pool.length)];
    const recipe = recipes[item];
    const rates = Object.entries(recipeMaterials[item]).map(([id, needed]) => {
      const source = materialArea[id];
      const manual = gatherCapacity(source);
      const auto = collectRate(id, state.levels.collect[id]);
      return { scale: 1 + Math.floor(Math.log2(Math.max(manual, auto))),
        perSecond: (manual / areas[source].materials.length + auto) / needed };
    });
    const bottleneck = Math.min(...rates.map(rate => rate.scale));
    const growthIndex = Math.max(0, Math.min(config.lotGrowth.length - 1, bottleneck - config.lotGrowthStarts[stage]));
    const variation = 1 + (2 * random() - 1) * config.quantitySpread;
    const introductory = stage === 0 && bottleneck === 1;
    const scale = introductory ? 1 : config.lotMultiplier[stage];
    const requested = Math.round(recipe.lot[stage] * config.lotGrowth[growthIndex] * scale * variation);
    const cap = Math.floor(Math.min(...rates.map(rate => rate.perSecond)) * config.targetSeconds[stage]);
    const quantity = Math.max(1, Math.min(requested, cap));
    const premium = 1 + (2 * random() - 1) * config.rewardSpread;
    const reward = Math.ceil(orderValues[item] * quantity * config.payouts[stage]
      * config.recipeBonus[recipe.stage] * premium);
    return { id: state.nextOrderId++, region, item, quantity, reward };
  }

  function equipmentCapacity(kind, target, level) {
    if (kind === 'gather') return gatherCapacity(target, level);
    if (kind === 'collect') return collectRate(target, level);
    return slotRate(level);
  }

  function slotRate(level) {
    const config = balance.equipment.slot;
    return config.initial * config.growth ** (level - 1);
  }

  function gatherCapacity(stage, level = state.levels.gather) {
    return Math.round(areas[stage].gatherGrowth ** (level - 1));
  }

  function manualCraftLimit(id) {
    return unlocked(id) ? recipes[id].manual[state.stage] : 0;
  }

  function levelOf(kind, target) {
    switch (kind) {
      case 'gather': return Number.isInteger(target) && target >= 0 && target <= state.stage ? state.levels.gather : undefined;
      case 'collect': return Object.hasOwn(materialArea, target) && materialArea[target] <= state.stage ? state.levels.collect[target] : undefined;
      case 'slot': return Number.isInteger(target) && target >= 0 ? state.slots[target]?.level : undefined;
    }
  }

  function upgradeQuote(kind, target) {
    const level = levelOf(kind, target);
    if (level === undefined) return null;
    const config = kind === 'collect' ? collectors[target] : balance.equipment[kind];
    const capped = level >= areas[state.stage].cap;
    const cost = capped ? 0 : Math.ceil(config.price * config.inflation ** (level - (config.firstLevel ?? 0)));
    const nextLevel = capped ? level : level + 1;
    return {
      level, cost, capped, affordable: !capped && state.money >= cost,
      capacity: equipmentCapacity(kind, target, level),
      nextCapacity: equipmentCapacity(kind, target, nextLevel),
    };
  }

  function upgrade(kind, target) {
    const quote = upgradeQuote(kind, target);
    if (!quote?.affordable) return null;
    start();
    state.money -= quote.cost;
    const level = quote.level + 1;
    switch (kind) {
      case 'gather': state.levels.gather = level; break;
      case 'collect': state.levels.collect[target] = level; break;
      case 'slot': state.slots[target].level = level; break;
    }
    return { ...quote, level };
  }

  function gather(stage) {
    const level = levelOf('gather', stage);
    if (level === undefined) return null;
    start();
    const choices = areas[stage].materials;
    const weights = balance.materialWeights;
    let draw = random() * choices.reduce((sum, id) => sum + weights[id], 0);
    const item = choices.find(id => (draw -= weights[id]) < 0) ?? choices.at(-1);
    const quantity = creditStock(item, gatherCapacity(stage, level));
    record('gathered', quantity);
    record('gatherTaps');
    return { item, quantity };
  }

  function craftable(id) {
    if (!unlocked(id)) return 0;
    let max = Number.MAX_SAFE_INTEGER - state.stock[id];
    for (const [input, count] of Object.entries(recipes[id].inputs)) {
      max = Math.min(max, Math.floor(state.stock[input] / count));
    }
    return max;
  }

  function produce(id, limit) {
    const quantity = Math.min(limit, craftable(id));
    if (!quantity) return 0;
    for (const [input, count] of Object.entries(recipes[id].inputs)) state.stock[input] -= count * quantity;
    creditStock(id, quantity);
    record('crafted', quantity);
    return quantity;
  }

  function craft(id) {
    const quantity = produce(id, manualCraftLimit(id));
    if (quantity) {
      start();
      record('craftTaps');
    }
    return quantity;
  }

  function deliver(id) {
    const order = state.orders.find(entry => entry.id === id);
    if (!order || state.stock[order.item] < order.quantity) return null;
    start();
    state.stock[order.item] -= order.quantity;
    state.money = clamp(state.money + order.reward);
    record('gold', order.reward);
    record('orders');
    state.orders[order.region] = newOrder(order.region);
    return order;
  }

  function replace(id) {
    if (state.now < state.replaceAt) return false;
    const order = state.orders.find(entry => entry.id === id);
    if (!order) return false;
    start();
    state.orders[order.region] = newOrder(order.region, order.item);
    state.replaceAt = state.now + balance.order.cooldown;
    return true;
  }

  function unlockArea(target) {
    const next = areas[target];
    if (!next || target !== state.stage + 1 || state.money < next.price) return false;
    start();
    state.money -= next.price;
    state.stage = target;
    state.orders.push(newOrder(target));
    return true;
  }

  function buyFinalRecipe() {
    if (state.stage !== areas.length - 1 || state.finalRecipe || state.money < goal.price) return false;
    start();
    state.money -= goal.price;
    state.finalRecipe = true;
    return true;
  }

  function deliverFinal() {
    if (state.clear || !unlocked(goal.item) || state.stock[goal.item] < goal.quantity) return false;
    start();
    state.stock[goal.item] -= goal.quantity;
    record('orders');
    state.clear = Object.freeze({ elapsed: state.now - state.startedAt, title: goal.title, ...state.stats });
    return true;
  }

  function buySlot() {
    const index = state.slots.length;
    const price = balance.slotPrices[index];
    if (index >= areas[state.stage].slots || state.money < price) return false;
    start();
    state.money -= price;
    state.slots.push({ level: 1, item: null, enabled: false, fraction: 0, actual: 0, shortage: [] });
    return true;
  }

  function configureSlot(index, item, enabled) {
    const slot = state.slots[index];
    if (!Number.isInteger(index) || !slot || (item !== null && !unlocked(item)) || typeof enabled !== 'boolean') return false;
    start();
    if (slot.item !== item || slot.enabled !== enabled) {
      slot.fraction = 0;
      slot.actual = 0;
      slot.shortage = [];
    }
    slot.item = item;
    slot.enabled = Boolean(item && enabled);
    return true;
  }

  function advance(now) {
    if (!Number.isFinite(now) || now <= state.now) return;
    const elapsed = Math.min(now - state.now, balance.maxElapsed);
    state.now = now;
    if (state.startedAt === null) return;

    for (const id of materialIds) {
      if (!state.levels.collect[id]) continue;
      const total = fractions[id] + (elapsed / 1000) * collectRate(id, state.levels.collect[id]);
      // 境界付近の浮動小数点誤差だけを吸収し、その差も次回へ持ち越す。
      const whole = Math.max(0, Math.floor(total + Math.min(0.0001, 8 * Number.EPSILON * Math.abs(total))));
      fractions[id] = total - whole;
      record('gathered', creditStock(id, whole));
    }
    for (const slot of state.slots) {
      if (!slot.enabled) continue;
      const rate = slotRate(slot.level);
      const total = slot.fraction + elapsed * rate;
      const demand = Math.floor(total / 1000);
      slot.fraction = total - 1000 * demand;
      if (!demand) continue;
      const quantity = produce(slot.item, demand);
      slot.actual = quantity / (demand / rate);
      slot.shortage = quantity < demand ? Object.entries(recipes[slot.item].inputs)
        .filter(([id, count]) => state.stock[id] < count).map(([id]) => id) : [];
    }
  }

  return {
    state, start, advance, unlocked, gatherCapacity, manualCraftLimit, upgradeQuote, upgrade, gather, craftable, craft,
    deliver, replace, unlockArea, buyFinalRecipe, deliverFinal, buySlot, configureSlot,
    title: () => state.clear?.title ?? areas[state.stage].title,
    elapsed: () => state.startedAt === null ? 0 : state.now - state.startedAt,
    ready: () => state.orders.filter(order => state.stock[order.item] >= order.quantity).length
      + Number(!state.clear && unlocked(goal.item) && state.stock[goal.item] >= goal.quantity),
  };
}
