import { areas, balance, goal, items, materialArea, recipes } from './data.mjs';
import { icon, itemIcon, landscape } from './art.mjs';

const fullNumber = new Intl.NumberFormat('ja-JP');
export function compact(value) {
  for (const [threshold, suffix] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) {
    if (value >= threshold) {
      const scaled = value / threshold;
      const decimals = Math.max(0, 2 - Math.floor(Math.log10(scaled)));
      const power = 10 ** decimals;
      return Math.floor(scaled * power) / power + suffix;
    }
  }
  return String(Math.round(value * 100) / 100);
}

export function duration(ms) {
  const seconds = Math.floor(ms / 1000);
  const pad = n => String(n).padStart(2, '0');
  const minutes = pad(Math.floor(seconds / 60) % 60);
  const hours = Math.floor(seconds / 3600);
  return (hours ? hours + ':' : '') + minutes + ':' + pad(seconds % 60);
}

const byId = id => document.getElementById(id);
const text = (el, value) => {
  value = String(value);
  if (el.textContent !== value) el.textContent = value;
};
const attribute = (el, name, value) => {
  value = String(value);
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
};
const numeric = (el, value, suffix = '') => {
  text(el, compact(value) + suffix);
  attribute(el, 'title', fullNumber.format(value) + suffix);
};

const tabs = ['gather', 'craft'];

export function visibleRecipes(game) {
  const stage = game.state.stage;
  return Object.keys(recipes).filter(id => id === goal.item
    ? stage === areas.length - 1 : recipes[id].stage <= stage + 1);
}

function upgradeCard(kind, target, name, unit) {
  return `<div class="upgrade" data-upgrade="${kind}" data-target="${target ?? ''}" data-unit="${unit}">
    <div class="upgrade-copy"><strong>${name}</strong><span data-field="upgrade-current"></span></div>
    <button class="outline upgrade-button" data-action="upgrade" data-kind="${kind}" data-target="${target ?? ''}" aria-label="${name}を強化">
      <strong data-field="upgrade-cost"></strong><span data-field="upgrade-after"></span>
    </button>
  </div>`;
}

function areaPicker(stage, selected) {
  return `<div class="area-picker" role="group" aria-label="採集地">${areas.map((area, index) => `
    <button class="area-tab ${index > stage ? 'locked' : ''}" data-action="area" data-value="${index}" aria-pressed="${index === selected}">
      ${icon(area.id)}<span>${area.name.replace('鉱洞', '<wbr><span class="keep-word">鉱洞</span>')}</span>${index > stage ? `<span class="area-lock">${icon('lock')}<span class="sr-only">未解放</span></span>` : ''}
    </button>`).join('')}</div>`;
}

function gatherTemplate(game, selected) {
  const area = areas[selected];
  const unlocked = selected <= game.state.stage;
  const next = selected === game.state.stage + 1;
  return `${areaPicker(game.state.stage, selected)}
    <div class="gather-layout">
      <div class="panel field">
        <div class="field-art">${landscape(area.id)}
          <h2 class="field-caption">${area.name}</h2>
        </div>
        <div class="field-body">
          <div class="inventory" aria-label="${unlocked ? '在庫' : '採集できる素材'}" style="--materials:${area.materials.length}">${area.materials.map(id => `
            <div class="stock-card">${itemIcon(id)}<span>${items[id].name}</span>${unlocked ? `<strong data-stock="${id}"></strong>` : ''}</div>
          `).join('')}</div>
          ${unlocked ? `<button class="primary gather-button" data-action="gather" data-value="${selected}" data-hold>
            ${icon('gather')}<span>採集する</span><strong data-field="gather-power"></strong>
          </button>` : `<button class="primary gather-button" data-action="unlock" data-value="${selected}" data-price="${area.price}" ${next ? '' : 'disabled'}>
            ${icon('lock')}<span>${next ? '採集地を解放' : '手前の採集地が未解放'}</span><strong>${compact(area.price)} G</strong>
          </button>`}
        </div>
      </div>
      ${unlocked ? `<section class="panel equipment gather-equipment" aria-label="採集設備">
        ${upgradeCard('gather', selected, '手動収集（全エリア共通）', '／タップ')}
        <h3>自動収集</h3>
        ${area.materials.map(id => upgradeCard('collect', id, items[id].name, '／秒')).join('')}
      </section>` : ''}
    </div>`;
}

function recipeCard(id) {
  const recipe = recipes[id];
  return `<article class="panel recipe" data-recipe="${id}">
    <div class="item-heading">${itemIcon(id)}<h3>${recipe.name}</h3></div>
    <div class="ingredient-label"><span>材料</span><span>在庫／必要数</span></div>
    <ul class="ingredients">${Object.entries(recipe.inputs).map(([input, qty]) => `
      <li data-input="${input}" data-needed="${qty}">
        <button class="ingredient-link" data-action="ingredient" data-value="${input}">${icon(input)}<span>${items[input].name}</span></button>
        <span class="ingredient-qty"><span class="missing-label" hidden>不足</span><span data-stock="${input}"></span><span title="必要数 ${fullNumber.format(qty)}"> / ${compact(qty)}</span></span>
      </li>`).join('')}</ul>
    <div class="craft-control"><span data-field="craftable"></span>
      <button class="primary" data-action="craft" data-value="${id}" data-hold aria-label="${recipe.name}を錬金"><span>錬金する</span><b data-field="craft-amount"></b></button>
    </div>
  </article>`;
}

function slotCard(index, recipeIds) {
  return `<div class="slot" data-slot="${index}">
    <div class="slot-heading"><strong>第${index + 1}枠</strong><span data-field="slot-status"></span></div>
    <div class="slot-controls"><select data-slot-select="${index}" aria-label="第${index + 1}枠の錬金品">
      <option value="">錬金品を選択</option>${recipeIds.map(id => `<option value="${id}">${recipes[id].name}</option>`).join('')}
    </select><button class="outline" data-action="toggle-slot" data-value="${index}" aria-label="第${index + 1}枠の稼働・停止"></button></div>
    <div class="actual" data-field="slot-actual"></div>
    ${upgradeCard('slot', index, '生産能力', '／秒')}
  </div>`;
}

function craftTemplate(game, automationOpen) {
  const { stage, slots } = game.state;
  const recipeIds = Object.keys(recipes).filter(game.unlocked);
  return `<div class="craft-layout">
    <div class="recipes">
      <div class="recipe-grid" role="group" aria-label="錬金品">${visibleRecipes(game).map(id => `
        <button class="recipe-choice ${game.unlocked(id) ? '' : 'locked'}" data-action="select-recipe" data-value="${id}" aria-pressed="false" aria-controls="recipe-detail">
          ${itemIcon(id)}<strong>${items[id].name}</strong>
          ${game.unlocked(id) ? `<span data-stock="${id}"></span>` : `<span class="recipe-lock">${icon('lock')}<span class="sr-only">未解放</span></span>`}
        </button>`).join('')}</div>
      <section id="recipe-detail" aria-label="レシピ詳細" tabindex="-1"></section>
    </div>
    <details class="panel equipment automation" ${automationOpen ? 'open' : ''}>
      <summary><h3>自動錬金</h3><span>${slots.length} / ${areas[stage].slots} 枠</span></summary>
      <div class="automation-body">
        ${slots.map((_, index) => slotCard(index, recipeIds)).join('')}
        ${slots.length < areas[stage].slots ? `<button class="outline buy-slot" data-action="buy-slot" data-price="${balance.slotPrices[slots.length]}">
          <span>自動錬金枠を購入</span><strong>${compact(balance.slotPrices[slots.length])} G</strong></button>`
          : slots.length < balance.slotPrices.length ? '<p class="slot-note">次の採集地を解放すると枠が増えます。</p>' : ''}
      </div>
    </details>
  </div>`;
}

function recipeDetail(game, id) {
  if (game.unlocked(id)) return recipeCard(id);
  const recipe = recipes[id];
  return `<article class="panel recipe locked-recipe">
    <div class="item-heading">${itemIcon(id)}<h3>${recipe.name}</h3>${icon('lock')}</div>
    ${id === goal.item ? `<button class="primary" data-action="buy-recipe" data-price="${goal.price}">
      レシピ購入 <strong>${compact(goal.price)} G</strong></button>`
      : `<button class="outline" data-action="view-area" data-value="${recipe.stage}">${areas[recipe.stage].name}の解放で習得</button>`}
  </article>`;
}

function orderCard(final = false) {
  return `<article class="order${final ? ' final-order' : ''}">
    <button class="order-link" data-action="ingredient">
      <span class="order-icon"></span>
      <span class="order-item"><strong></strong>
        <span class="order-meta"><span class="order-quantity"><b data-field="order-stock"></b><span data-field="order-target"></span></span><span class="order-region"></span></span>
      </span>
    </button>
    <strong class="order-reward"></strong>
    <button class="primary order-deliver" data-action="${final ? 'deliver-final' : 'deliver'}">納品</button>
    ${final ? '<button class="outline order-side" data-action="record" hidden>記録</button>'
      : '<button class="outline order-side" data-action="replace">入替</button>'}
  </article>`;
}

function paintOrder(card, order, game) {
  const { state } = game;
  const { id, item, quantity, reward, region } = order;
  const final = id === 'final';
  const stock = state.stock[item];
  const ready = stock >= quantity && !(final && state.clear);
  const deliver = card.querySelector('.order-deliver');
  if (card.dataset.order !== String(id)) {
    card.dataset.order = id;
    const link = card.querySelector('.order-link');
    link.dataset.value = item;
    attribute(link, 'aria-label', items[item].name + 'のレシピを開く');
    attribute(link, 'title', final ? goal.order : recipes[item].order);
    link.querySelector('.order-icon').innerHTML = itemIcon(item);
    text(link.querySelector('strong'), items[item].name);
    text(link.querySelector('.order-region'), final ? '' : areas[region].shortName);
    const target = card.querySelector('[data-field="order-target"]');
    attribute(target, 'title', '必要数 ' + fullNumber.format(quantity));
    text(target, ' / ' + compact(quantity));
    const payout = card.querySelector('.order-reward');
    attribute(payout, 'title', final ? goal.title : fullNumber.format(reward) + ' G');
    text(payout, final ? '最終依頼' : compact(reward) + ' G');
    deliver.dataset.value = id;
  }
  card.classList.toggle('ready', ready);
  numeric(card.querySelector('[data-field="order-stock"]'), stock);
  deliver.disabled = !ready;
  text(deliver, final && state.clear ? '済み' : '納品');
  attribute(deliver, 'aria-label', final && state.clear ? '最終依頼は納品済み'
    : items[item].name + (ready ? 'を納品' : 'は在庫不足'));
  const side = card.querySelector('.order-side');
  if (final) {
    side.hidden = !state.clear;
  } else {
    side.dataset.value = id;
    const wait = Math.max(0, Math.ceil((state.replaceAt - state.now) / 1000));
    side.disabled = wait > 0;
    text(side, wait ? wait + '秒' : '入替');
    attribute(side, 'aria-label', wait ? '入れ替えまで' + wait + '秒' : '依頼を入れ替える');
  }
}

function paintEquipment(root, game) {
  for (const equipment of root.querySelectorAll('[data-upgrade]')) {
    const { upgrade: kind, target, unit } = equipment.dataset;
    const id = kind === 'gather' || kind === 'slot' ? Number(target) : target;
    const quote = game.upgradeQuote(kind, id);
    const button = equipment.querySelector('button');
    const current = quote.level ? `Lv.${quote.level} · ${compact(quote.capacity)}${unit}` : '未購入';
    text(equipment.querySelector('[data-field="upgrade-current"]'), current);
    button.disabled = !quote.affordable;
    const cost = quote.capped ? '上限到達' : `${compact(quote.cost)} G`;
    text(equipment.querySelector('[data-field="upgrade-cost"]'), cost);
    text(equipment.querySelector('[data-field="upgrade-after"]'), quote.capped ? '' : `${compact(quote.nextCapacity)}${unit}`);
    attribute(button, 'title', quote.capped ? '上限到達' : `${fullNumber.format(quote.cost)} Gで ${fullNumber.format(quote.nextCapacity)}${unit}`);
  }
}

export function createUI() {
  let lastGame;
  let activeTab;
  let gatherKey;
  let craftKey;
  let lastRecipe;
  const final = byId('final-order');
  const list = byId('order-list');
  final.insertAdjacentHTML('beforebegin', areas.map(() => orderCard()).join(''));
  const normalCards = Array.from(list.querySelectorAll('.order'));
  final.innerHTML = orderCard(true);
  const orderToggle = byId('order-toggle');
  const orderPanel = byId('order-panel-body');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const money = byId('money');
  let moneyTarget;
  let visibleMoney = 0;
  let moneyFrame = 0;
  let rewardGlow;
  let payoutMotion;
  const dock = byId('workshop-dock');
  const header = document.querySelector('.masthead');
  const measure = new ResizeObserver(() => {
    document.documentElement.style.setProperty('--dock-height', dock.offsetHeight + 'px');
    document.documentElement.style.setProperty('--header-height', header.offsetHeight + 'px');
  });
  measure.observe(dock);
  measure.observe(header);
  byId('brand-mark').innerHTML = icon('craft');
  byId('goal-icon').innerHTML = icon('compass');
  byId('clear-mark').innerHTML = icon('medal');
  for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML = icon(el.dataset.icon);

  function setOrdersExpanded(open) {
    attribute(orderToggle, 'aria-expanded', open);
    text(orderToggle, open ? 'たたむ' : '開く');
    orderPanel.hidden = !open;
  }

  function paintMoney(value, animate) {
    if (moneyTarget === value) return;
    moneyTarget = value;
    cancelAnimationFrame(moneyFrame);
    attribute(money, 'title', fullNumber.format(value));
    if (!animate || reducedMotion.matches || visibleMoney >= value) {
      visibleMoney = value;
      text(money, compact(value));
      return;
    }
    const from = visibleMoney;
    const started = performance.now();
    function frame(now) {
      const progress = Math.min(1, Math.max(0, (now - started) / 280));
      visibleMoney = Math.round(from + (value - from) * (1 - (1 - progress) ** 3));
      text(money, compact(visibleMoney));
      if (progress < 1) moneyFrame = requestAnimationFrame(frame);
    }
    moneyFrame = requestAnimationFrame(frame);
  }

  function render(game, tab, selectedArea, selectedRecipe, animateMoney = false) {
    const { state } = game;
    const next = areas[state.stage + 1];
    const root = byId(tab + '-view');
    if (game !== lastGame) {
      gatherKey = craftKey = lastRecipe = null;
      byId('craft-view').replaceChildren();
      for (const card of normalCards) delete card.dataset.order;
      setOrdersExpanded(true);
      rewardGlow?.cancel();
      payoutMotion?.cancel();
      lastGame = game;
    }
    if (activeTab !== tab) {
      for (const name of tabs) {
        byId(name + '-view').hidden = name !== tab;
        const button = document.querySelector(`[data-tab="${name}"]`);
        if (name === tab) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
      }
      activeTab = tab;
    }
    if (tab === 'gather') {
      const key = `${state.stage}:${selectedArea}`;
      if (gatherKey !== key) {
        const activeArea = root.contains(document.activeElement) && document.activeElement.matches('[data-action="area"]');
        root.innerHTML = gatherTemplate(game, selectedArea);
        if (activeArea) root.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
        gatherKey = key;
      }
    } else {
      const key = `${state.stage}:${state.slots.length}:${state.finalRecipe}`;
      if (craftKey !== key) {
        const automationOpen = root.querySelector('details.automation')?.open;
        root.innerHTML = craftTemplate(game, automationOpen);
        craftKey = key;
        lastRecipe = null;
      }
      if (lastRecipe !== selectedRecipe) {
        byId('recipe-detail').innerHTML = recipeDetail(game, selectedRecipe);
        for (const button of root.querySelectorAll('[data-action="select-recipe"]')) {
          attribute(button, 'aria-pressed', button.dataset.value === selectedRecipe);
        }
        lastRecipe = selectedRecipe;
      }
    }

    text(byId('title'), game.title());
    paintMoney(state.money, animateMoney);
    text(byId('time'), duration(game.elapsed()));
    byId('open-record').hidden = !state.clear;
    const ready = game.ready();
    const readyCount = byId('ready-count');
    readyCount.hidden = !ready;
    text(readyCount, ready);
    const orderCount = state.orders.length + Number(!next);
    const ordersMore = byId('orders-more');
    ordersMore.hidden = orderCount <= 2;
    text(ordersMore, `全${orderCount}件`);

    const price = next?.price ?? (!state.finalRecipe ? goal.price : 0);
    const label = state.clear ? '一人前の錬金術師' : next ? next.name + 'を解放'
      : state.finalRecipe ? '黄金の霊薬を納品' : '黄金の霊薬のレシピを購入';
    text(byId('goal-caption'), state.clear ? '認定試験達成' : '次の目標');
    text(byId('goal-name'), label);
    const target = byId('goal-value');
    text(target, price ? `${compact(Math.min(price, state.money))} / ${compact(price)} G`
      : state.clear ? '記録を見る' : '認定試験');
    target.classList.toggle('funded', Boolean(price && state.money >= price));
    attribute(byId('next-goal'), 'title', price ? `必要額 ${fullNumber.format(price)} G` : label);
    const progress = byId('goal-progress');
    const fraction = price ? Math.min(1, state.money / price) : Number(state.clear || state.stock[goal.item] >= goal.quantity);
    const width = fraction * 100 + '%';
    if (progress.firstElementChild.style.width !== width) progress.firstElementChild.style.width = width;

    for (const display of root.querySelectorAll('[data-stock]')) numeric(display, state.stock[display.dataset.stock]);
    for (const button of root.querySelectorAll('[data-price]')) {
      const disabled = state.money < Number(button.dataset.price)
        || (button.dataset.action === 'unlock' && Number(button.dataset.value) !== state.stage + 1);
      button.disabled = disabled;
      attribute(button, 'title', (disabled ? '必要額 ' : '') + fullNumber.format(Number(button.dataset.price)) + ' G');
    }
    if (tab === 'gather') {
      const power = root.querySelector('[data-field="gather-power"]');
      if (power) numeric(power, game.gatherCapacity(selectedArea), '／タップ');
      paintEquipment(root, game);
    } else if (tab === 'craft') {
      paintEquipment(root, game);
      for (const card of root.querySelectorAll('[data-recipe]')) {
        const capacity = game.manualCraftLimit(card.dataset.recipe);
        const available = game.craftable(card.dataset.recipe);
        const count = Math.min(available, capacity);
        const button = card.querySelector('[data-action="craft"]');
        button.disabled = !count;
        text(card.querySelector('[data-field="craftable"]'), available ? '作成可能 ' + compact(available) : '材料不足');
        text(card.querySelector('[data-field="craft-amount"]'), '×' + compact(count || capacity));
        for (const ingredient of card.querySelectorAll('[data-input]')) {
          const short = state.stock[ingredient.dataset.input] < Number(ingredient.dataset.needed);
          ingredient.classList.toggle('short', short);
          ingredient.querySelector('.missing-label').hidden = !short;
          attribute(ingredient, 'title', short ? '材料不足' : '必要数あり');
        }
      }
      for (const element of root.querySelectorAll('[data-slot]')) {
        const slot = state.slots[Number(element.dataset.slot)];
        const select = element.querySelector('select');
        if (select.value !== (slot.item ?? '')) select.value = slot.item ?? '';
        const toggle = element.querySelector('[data-action="toggle-slot"]');
        toggle.disabled = !slot.item;
        attribute(toggle, 'aria-pressed', slot.enabled);
        text(toggle, slot.enabled ? '停止する' : '稼働する');
        const shortage = slot.enabled && slot.shortage.length;
        text(element.querySelector('[data-field="slot-status"]'), shortage ? '素材不足' : slot.enabled ? '稼働中' : '停止中');
        const line = '実績 ' + compact(slot.actual) + '／秒';
        text(element.querySelector('[data-field="slot-actual"]'),
          shortage ? line + ' · 不足 ' + slot.shortage.map(id => items[id].name).join('・') : line);
      }
    }

    for (const [index, card] of normalCards.entries()) {
      const order = state.orders[index];
      card.hidden = !order;
      if (order) paintOrder(card, order, game);
    }
    final.hidden = Boolean(next);
    if (!next) paintOrder(final.firstElementChild, { ...goal, id: 'final' }, game);
  }

  function celebrateDelivery(reward, button) {
    announce('納品完了 · +' + compact(reward) + ' G', 'reward');
    if (reducedMotion.matches) return;
    rewardGlow?.cancel();
    rewardGlow = button.animate([
      { boxShadow: '0 0 12px 3px #dfa941', filter: 'brightness(1.35)' },
      { boxShadow: '0 0 0 0 #dfa90000', filter: 'brightness(1)' },
    ], { duration: 350, easing: 'ease-out' });

    payoutMotion?.cancel();
    payoutMotion = byId('feedback').animate([
      { opacity: 0.35, transform: 'translate(-50%, 9px)' },
      { opacity: 1, transform: 'translate(-50%, -2px)', offset: 0.65 },
      { opacity: 1, transform: 'translate(-50%, 0)' },
    ], { duration: 280, easing: 'ease-out' });
  }

  function showRecord(record) {
    clearTimeout(feedbackTimer);
    byId('feedback').hidden = true;
    const entries = [
      ['クリアタイム', duration(record.elapsed)], ['達成した依頼数', record.orders],
      ['累計獲得金額', fullNumber.format(record.gold) + ' G'], ['累計素材収集数', record.gathered],
      ['累計錬金品作成数', record.crafted], ['手動収集回数', record.gatherTaps], ['手動錬金回数', record.craftTaps],
    ];
    byId('record').innerHTML = entries.map(([label, value]) =>
      `<div><dt>${label}</dt><dd>${typeof value === 'number' ? fullNumber.format(value) : value}</dd></div>`).join('');
    byId('clear-dialog').showModal();
  }

  let feedbackTimer;
  function announce(message, tone = 'gain') {
    payoutMotion?.cancel();
    clearTimeout(feedbackTimer);
    const feedback = byId('feedback');
    feedback.dataset.tone = tone;
    text(feedback, message);
    feedback.hidden = false;
    feedbackTimer = setTimeout(() => { feedback.hidden = true; }, 1650);
  }

  return { render, showRecord, announce, setOrdersExpanded, celebrateDelivery };
}

export function ingredientLocation(id) {
  return Object.hasOwn(materialArea, id) ? { tab: 'gather', area: materialArea[id] }
    : { tab: 'craft', recipe: id };
}
