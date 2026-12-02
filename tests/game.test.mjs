import assert from 'node:assert/strict';
import test from 'node:test';
import { areas, balance, goal, materials, recipes } from '../js/data.mjs';
import { createGame, expandRecipe } from '../js/game.mjs';
import { compact, duration } from '../js/ui.mjs';

function funded(stage = 0) {
  const game = createGame({ random: () => 0 });
  game.state.money = Number.MAX_SAFE_INTEGER;
  for (let i = 1; i <= stage; i++) assert.equal(game.unlockArea(i), true);
  return game;
}

test('採集は解放済みの採集地で、1回に同じ量の素材を1種類だけ得る', () => {
  const game = createGame({ now: 500, random: () => 0 });
  assert.equal(game.gather(1), null);
  assert.equal(game.gather(-1), null);
  assert.equal(game.gather('0'), null);
  assert.equal(game.state.startedAt, null);
  assert.deepEqual(game.gather(0), { item: 'herb', quantity: 1 });
  assert.equal(Object.values(game.state.stock).filter(Boolean).length, 1);
  game.state.money = 100;
  game.upgrade('gather', 0);
  assert.deepEqual(game.gather(0), { item: 'herb', quantity: 2 });
  assert.equal(game.state.stock.herb, 3);
  assert.equal(game.state.stats.gatherTaps, 2);
  assert.equal(game.state.startedAt, 500);

  const second = createGame({ random: () => 0.52 });
  const third = createGame({ random: () => 0.99 });
  assert.equal(second.gather(0).item, 'spring_water');
  assert.equal(third.gather(0).item, 'small_feather');
});

test('自動収集は実時間と端数を使い、長時間の遅延をまとめて処理する', () => {
  const game = createGame({ now: 1200, random: () => 0 });
  game.advance(2000);
  assert.equal(game.elapsed(), 0);
  game.state.money = 1000;
  assert.equal(game.upgrade('collect', 'blue_crystal'), null);
  game.upgrade('collect', 'herb');
  for (let n = 1; n <= 10; n++) game.advance(2000 + n * 100);
  assert.equal(game.state.stock.herb, 1);
  game.advance(6100);
  assert.equal(game.state.stock.herb, 4);
  game.advance(7000);
  assert.equal(game.state.stock.herb, 5);
  game.advance(7000 + balance.maxElapsed * 2);
  assert.equal(game.state.stock.herb, 5 + balance.maxElapsed / 1000);
  game.advance(20);
  game.advance(Infinity);
  assert.equal(game.state.stock.herb, 5 + balance.maxElapsed / 1000);
  assert.equal(game.elapsed(), 5000 + balance.maxElapsed * 2);
});

test('手動錬金は全材料を確認し、作成可能な数だけ一括で消費する', () => {
  const game = funded();
  const { stock, stats } = game.state;
  stock.herb = 43;
  stock.spring_water = 1;
  assert.equal(game.craft('healing_potion'), 0);
  assert.equal(stock.herb, 43);
  assert.equal(stock.spring_water, 1);
  stock.spring_water = 11;
  game.upgrade('craft', undefined, 'max');
  assert.equal(game.craftable('healing_potion'), 5);
  assert.equal(game.craft('healing_potion'), 5);
  assert.equal(stock.herb, 18);
  assert.equal(stock.spring_water, 1);
  assert.equal(stock.healing_potion, 5);
  stock.blue_crystal = 5000;
  stock.magic_extract = 2000;
  assert.equal(game.craft('mana_crystal'), 0);
  assert.equal(game.craft('missing'), 0);
  assert.equal(stock.blue_crystal, 5000);
  assert.equal(stats.craftTaps, 1);
  assert.equal(stats.crafted, 5);
});

test('全素材と下位錬金品が最終レシピに関わり、累計数と循環の有無が仕様と一致する', () => {
  const raw = expandRecipe(goal.item);
  assert.deepEqual(raw, {
    herb: 1010000, spring_water: 460000, small_feather: 10000,
    oak_leaf: 6000, glowcap: 201000, sweet_sap: 104000,
    hard_stone: 50000, blue_crystal: 50000, cinnabar: 15000,
    moon_drop: 1000, star_sand: 1000,
  });
  assert.equal(Object.values(raw).reduce((a, b) => a + b), 1908000);
  const visited = new Set();
  function walk(id) {
    visited.add(id);
    for (const input of Object.keys(recipes[id]?.inputs ?? {})) walk(input);
  }
  walk(goal.item);
  assert.deepEqual(visited, new Set([...Object.keys(materials), ...Object.keys(recipes)]));
});

test('自動錬金枠の解放上限、割り当て、強化、停止と再開', () => {
  const game = funded();
  assert.equal(game.buySlot(), true);
  assert.equal(game.buySlot(), false);
  game.upgrade('slot', 0, 1);
  const slot = game.state.slots[0];
  assert.equal(slot.level, 2);
  assert.equal(game.configureSlot(0, 'mana_crystal', true), false);
  assert.equal(game.configureSlot(0, 'healing_potion', true), true);
  game.advance(1000);
  assert.equal(slot.actual, 0);
  assert.deepEqual(slot.shortage, ['herb', 'spring_water']);
  game.state.stock.herb = 15;
  game.state.stock.spring_water = 6;
  game.advance(2000);
  assert.equal(game.state.stock.healing_potion, 1);
  assert.equal(slot.actual, 1);
  assert.deepEqual(slot.shortage, []);
  game.configureSlot(0, 'purified_water', false);
  game.advance(3000);
  assert.equal(game.state.stock.purified_water, 0);
  assert.equal(slot.level, 2);
  game.configureSlot(0, 'purified_water', true);
  game.advance(4000);
  assert.equal(game.state.stock.purified_water, 0);
  game.state.stock.spring_water = 5;
  game.advance(5000);
  assert.equal(game.state.stock.purified_water, 1);
  game.unlockArea(1);
  assert.equal(game.buySlot(), true);
  assert.equal(game.buySlot(), false);
  game.unlockArea(2);
  assert.equal(game.buySlot(), true);
  assert.equal(game.buySlot(), false);
  game.unlockArea(3);
  assert.equal(game.buySlot(), false);
});

test('同じレシピを生産するとき、枠番号順に在庫を使い二重消費しない', () => {
  const game = funded(1);
  game.buySlot();
  game.buySlot();
  game.configureSlot(0, 'healing_potion', true);
  game.configureSlot(1, 'healing_potion', true);
  game.state.stock.herb = 5;
  game.state.stock.spring_water = 4;
  game.advance(1999);
  assert.equal(game.state.stock.healing_potion, 0);
  game.advance(2000);
  assert.equal(game.state.stock.healing_potion, 1);
  assert.equal(game.state.stock.herb, 0);
  assert.equal(game.state.stock.spring_water, 2);
  assert.equal(game.state.slots[0].actual, 0.5);
  assert.equal(game.state.slots[1].actual, 0);
  game.state.stock.herb = 10;
  game.state.stock.spring_water = 4;
  game.advance(4000);
  assert.equal(game.state.stock.healing_potion, 3);
  assert.equal(game.state.slots[1].actual, 0.5);
});

test('通常依頼は3難易度を維持し、納品で在庫消費、報酬、即時更新を行う', () => {
  const game = createGame({ random: () => 0 });
  const { state } = game;
  assert.deepEqual(state.orders.map(o => o.tier), [0, 1, 2]);
  assert.equal(new Set(state.orders.map(o => o.item)).size, 3);
  assert.equal(state.orders.every(o => game.unlocked(o.item)), true);
  const order = state.orders[1];
  assert.equal(game.deliver(order.id), null);
  state.stock[order.item] = order.quantity + 1;
  assert.equal(game.ready(), 1);
  assert.equal(game.deliver(order.id), order);
  assert.equal(state.stock[order.item], 1);
  assert.equal(state.money, order.reward);
  assert.equal(state.stats.orders, 1);
  assert.equal(state.stats.gold, order.reward);
  assert.equal(game.deliver(order.id), null);
  assert.equal(state.orders.length, 3);
  assert.equal(state.orders[1].tier, order.tier);
  assert.notEqual(state.orders[1].id, order.id);
});

test('依頼の入れ替えは全体クールダウンで、終盤も下位錬金品の大口依頼が出る', () => {
  const game = funded(3);
  const { state } = game;
  const initial = [...state.orders];
  assert.equal(game.replace(initial[0].id), true);
  assert.equal(game.replace(initial[1].id), false);
  assert.equal(state.orders[1], initial[1]);
  assert.equal(game.buyFinalRecipe(), true);
  game.upgrade('gather', 0, 'max');
  game.upgrade('craft', undefined, 'max');
  game.advance(balance.order.cooldown - 1);
  assert.equal(game.replace(initial[1].id), false);
  game.advance(balance.order.cooldown);
  assert.equal(game.replace(state.orders[0].id), true);
  assert.equal(recipes[state.orders[0].item].stage, 0);
  assert.ok(state.orders[0].quantity > 1000);
  for (let i = 1; i < 20; i++) {
    game.advance((i + 1) * balance.order.cooldown);
    assert.equal(game.replace(state.orders[i % 3].id), true);
    assert.ok(state.orders.every(o => o.item !== goal.item && game.unlocked(o.item)));
  }
});

test('設備のまとめ買いは資金と上限で制限され、見積額と請求額が一致する', () => {
  const game = createGame();
  assert.equal(game.upgrade('gather', 0, 1), null);
  assert.equal(game.buySlot(), false);
  assert.equal(game.upgradeQuote('craft', undefined, 3), null);
  game.state.money = 293;
  assert.deepEqual(game.upgradeQuote('gather', 0, 10),
    { level: 1, count: 2, capped: false, cost: 293, capacity: 1, nextCapacity: 4 });
  assert.equal(game.upgrade('gather', 0, 10).level, 3);
  assert.equal(game.state.money, 0);
  game.state.money = 1e12;
  const quote = game.upgradeQuote('gather', 0, 'max');
  const actual = game.upgrade('gather', 0, 'max');
  assert.equal(actual.cost, quote.cost);
  assert.equal(game.state.money, 1e12 - quote.cost);
  assert.equal(actual.level, areas[0].cap);
  assert.equal(game.upgrade('gather', 0, 'max'), null);
  game.unlockArea(1);
  assert.equal(game.upgrade('gather', 0, 'max').level, areas[1].cap);
  assert.equal(game.upgradeQuote('slot', 0), null);
});

test('採集地は順番と資金が必要で、最終レシピは丘を解放して購入する', () => {
  const game = createGame({ random: () => 0 });
  assert.equal(game.title(), areas[0].title);
  assert.equal(game.unlockArea(1), false);
  game.state.money = goal.price + 30000000;
  assert.equal(game.unlockArea(2), false);
  assert.equal(game.buyFinalRecipe(), false);
  for (let i = 1; i < areas.length; i++) {
    assert.equal(game.unlockArea(i), true);
    assert.equal(game.title(), areas[i].title);
    assert.equal(game.unlockArea(i), false);
    assert.ok(areas[i].materials.includes(game.gather(i).item));
  }
  const money = game.state.money;
  assert.equal(game.unlocked(goal.item), false);
  assert.equal(game.buyFinalRecipe(), true);
  assert.equal(game.state.money, money - goal.price);
  assert.equal(game.unlocked(goal.item), true);
  assert.equal(game.buyFinalRecipe(), false);
});

test('最終納品でのみクリアし、記録は以降の操作で変わらず、初期化でリセットされる', () => {
  const game = funded(3);
  game.buyFinalRecipe();
  game.advance(10000);
  assert.equal(game.deliverFinal(), false);
  game.state.stock.moon_staff = 20;
  game.state.stock.star_necklace = 20;
  assert.equal(game.craft(goal.item), 1);
  assert.equal(game.state.clear, null);
  game.advance(75000);
  assert.equal(game.deliverFinal(), true);
  assert.equal(game.state.stock[goal.item], 0);
  assert.equal(game.title(), goal.title);
  const saved = { ...game.state.clear };
  assert.equal(saved.elapsed, 75000);
  assert.equal(saved.orders, 1);
  assert.equal(saved.crafted, 1);
  assert.equal(saved.craftTaps, 1);
  game.advance(80000);
  assert.ok(game.gather(0));
  assert.equal(game.craft(goal.item), 1);
  assert.equal(game.deliverFinal(), false);
  assert.deepEqual(game.state.clear, saved);
  const reset = createGame({ now: 80000 });
  assert.equal(reset.title(), areas[0].title);
  assert.equal(reset.state.money, 0);
  assert.equal(reset.state.clear, null);
  assert.equal(reset.state.startedAt, null);
  assert.equal(reset.state.slots.length, 0);
  assert.equal(reset.state.orders.length, 3);
  assert.equal(Object.values(reset.state.stock).some(Boolean), false);
});

test('安全な整数の上限に達した場合も在庫と所持金は破損しない', () => {
  const game = funded();
  const limit = Number.MAX_SAFE_INTEGER;
  game.state.stock.herb = limit - 1;
  game.upgrade('gather', 0, 10);
  assert.equal(game.gather(0).quantity, 1);
  assert.equal(game.gather(0).quantity, 0);
  game.state.stock.healing_potion = limit;
  game.state.stock.spring_water = 100;
  assert.equal(game.craft('healing_potion'), 0);
  assert.equal(game.state.stock.herb, limit);
  assert.equal(game.state.stock.spring_water, 100);
  const order = game.state.orders[0];
  game.state.stock[order.item] = limit;
  game.state.money = limit;
  assert.ok(game.deliver(order.id));
  assert.equal(game.state.money, limit);
});

test('省略数値・時間表示は境界で単位が切り替わる', () => {
  assert.equal(compact(999), '999');
  assert.equal(compact(1000), '1K');
  assert.equal(compact(999999), '999K');
  assert.equal(compact(1010000), '1.01M');
  assert.equal(compact(2450000000), '2.45B');
  assert.equal(compact(2000000000000), '2T');
  assert.equal(duration(65000), '01:05');
  assert.equal(duration(3661000), '1:01:01');
});
