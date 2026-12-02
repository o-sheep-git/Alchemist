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

export function createGame({ now = 0, random = Math.random } = {}) {
  const state = {
    money: 0, stage: 0, finalRecipe: false, stock: emptyInventory(Object.keys(items)),
    levels: { gather: areas.map(() => 1), collect: emptyInventory(materialIds), craft: 1 },
    slots: [], orders: [], nextOrderId: 1, replaceAt: now, now, startedAt: null, clear: null,
    stats: { orders: 0, gold: 0, gathered: 0, crafted: 0, gatherTaps: 0, craftTaps: 0 },
  };
  const fractions = emptyInventory(materialIds);
  for (const tier of balance.order.sizes.keys()) state.orders.push(newOrder(tier));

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

  function newOrder(tier, previous) {
    const config = balance.order;
    const eligible = Object.keys(recipes).filter(id => id !== goal.item && unlocked(id));
    const unlisted = eligible.filter(id => id !== previous?.item && !state.orders.some(o => o.item === id));
    const pool = unlisted.length ? unlisted : eligible.filter(id => id !== previous?.item);
    const preferredStage = tier === 0 ? 0 : state.stage;
    const preferred = pool.filter(id => recipes[id].stage === preferredStage);
    const selection = preferred.length && random() < config.preferredChance[tier] ? preferred : pool;
    const item = selection[Math.floor(random() * selection.length)];
    const recipe = recipes[item];
    const variation = 1 + (2 * random() - 1) * config.quantitySpread;
    const materialLevels = Object.keys(recipeMaterials[item]).map(id =>
      Math.max(state.levels.gather[materialArea[id]], state.levels.collect[id]));
    const bottleneck = Math.min(state.levels.craft + 2, ...materialLevels);
    const growthIndex = Math.max(0, Math.min(config.lotGrowth.length - 1, bottleneck - config.lotGrowthStarts[state.stage]));
    const quantity = Math.max(1, Math.round(recipe.lot[state.stage] * config.lotGrowth[growthIndex] * config.sizes[tier] * variation));
    const reward = Math.ceil(orderValues[item] * quantity * config.payouts[state.stage]
      * config.recipeBonus[recipe.stage] * config.bonuses[tier]);
    return { id: state.nextOrderId++, tier, item, quantity, reward };
  }

  function capacity(kind, level) {
    const config = balance.equipment[kind];
    if (!level) return 0;
    return config.initial * config.growth ** (level - 1);
  }

  function levelOf(kind, target) {
    switch (kind) {
      case 'gather': return Number.isInteger(target) && target >= 0 && target <= state.stage ? state.levels.gather[target] : undefined;
      case 'collect': return Object.hasOwn(materialArea, target) && materialArea[target] <= state.stage ? state.levels.collect[target] : undefined;
      case 'craft': return state.levels.craft;
      case 'slot': return Number.isInteger(target) && target >= 0 ? state.slots[target]?.level : undefined;
    }
  }

  function upgradeQuote(kind, target, units = 1) {
    const level = levelOf(kind, target);
    if (level === undefined || ![1, 10, 'max'].includes(units)) return null;
    const config = balance.equipment[kind];
    const limit = areas[state.stage].cap;
    let count = 0;
    let cost = 0;
    const capped = level >= limit;
    const nextCost = capped ? 0 : Math.ceil(config.price * config.inflation ** (level - config.firstLevel));
    while (level + count < limit && (units === 'max' || count < units)) {
      const price = Math.ceil(config.price * config.inflation ** (level + count - config.firstLevel));
      if (cost + price > state.money) break;
      cost += price;
      count++;
    }
    return {
      level, count, capped, cost: count ? cost : nextCost,
      capacity: capacity(kind, level),
      nextCapacity: capacity(kind, Math.min(level + Math.max(1, count), limit)),
    };
  }

  function upgrade(kind, target, units) {
    const quote = upgradeQuote(kind, target, units);
    if (!quote?.count) return null;
    start();
    state.money -= quote.cost;
    const level = quote.level + quote.count;
    switch (kind) {
      case 'gather': state.levels.gather[target] = level; break;
      case 'collect': state.levels.collect[target] = level; break;
      case 'craft': state.levels.craft = level; break;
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
    const quantity = creditStock(item, capacity('gather', level));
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
    const quantity = produce(id, capacity('craft', state.levels.craft));
    if (quantity) {
      start();
      record('craftTaps');
    }
    return quantity;
  }

  function deliver(id) {
    const index = state.orders.findIndex(order => order.id === id);
    if (index < 0) return null;
    const order = state.orders[index];
    if (state.stock[order.item] < order.quantity) return null;
    start();
    state.stock[order.item] -= order.quantity;
    state.money = clamp(state.money + order.reward);
    record('gold', order.reward);
    record('orders');
    state.orders[index] = newOrder(order.tier, order);
    return order;
  }

  function replace(id) {
    const index = state.orders.findIndex(order => order.id === id);
    if (index < 0 || state.now < state.replaceAt) return false;
    start();
    state.orders[index] = newOrder(state.orders[index].tier, state.orders[index]);
    state.replaceAt = state.now + balance.order.cooldown;
    return true;
  }

  function unlockArea(target) {
    const next = areas[target];
    if (!next || target !== state.stage + 1 || state.money < next.price) return false;
    start();
    state.money -= next.price;
    state.stage = target;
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
      const total = fractions[id] + elapsed * capacity('collect', state.levels.collect[id]);
      const whole = Math.floor(total / 1000);
      fractions[id] = total - 1000 * whole;
      record('gathered', creditStock(id, whole));
    }
    for (const slot of state.slots) {
      if (!slot.enabled) continue;
      const rate = capacity('slot', slot.level);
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
    state, start, advance, unlocked, capacity, upgradeQuote, upgrade, gather, craftable, craft,
    deliver, replace, unlockArea, buyFinalRecipe, deliverFinal, buySlot, configureSlot,
    title: () => state.clear?.title ?? areas[state.stage].title,
    elapsed: () => state.startedAt === null ? 0 : state.now - state.startedAt,
    ready: () => state.orders.filter(o => state.stock[o.item] >= o.quantity).length
      + Number(!state.clear && unlocked(goal.item) && state.stock[goal.item] >= goal.quantity),
  };
}
