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

const headings = { gather: '素材収集', craft: '錬金工房', orders: '依頼掲示板' };
const tiers = ['低難易度', '中難易度', '高難易度'];

function heading(tab, showUnits = false) {
  return `<div class="section-heading"><h2 id="${tab}-heading">${headings[tab]}</h2>${showUnits ? unitsPicker() : ''}</div>`;
}

function unitsPicker() {
  return `<div class="buy-units" role="group" aria-label="設備の購入単位">
    ${[[1, '×1'], [10, '×10'], ['max', 'MAX']].map(([value, label]) =>
      `<button data-action="units" data-value="${value}" aria-pressed="false">${label}</button>`).join('')}
    </div>`;
}

function upgradeCard(kind, target, name, unit, appearance = '') {
  return `<div class="upgrade ${appearance}" data-upgrade="${kind}" data-target="${target ?? ''}" data-unit="${unit}">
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
  return `${heading('gather', unlocked)}${areaPicker(game.state.stage, selected)}
    <div class="gather-layout">
      <div class="panel field">
        <div class="field-art">${landscape(area.id)}
          <div class="field-caption"><span class="place-state">${unlocked ? '解放済み' : '未解放'}</span><h3>${area.name}</h3><p>${area.landscape}</p></div>
        </div>
        <div class="field-body">
          ${unlocked ? `<button class="primary gather-button" data-action="gather" data-value="${selected}" data-hold>
            ${icon('gather')}<span>採集する</span><strong data-field="gather-power"></strong>
          </button>` : `<button class="primary gather-button" data-action="unlock" data-value="${selected}" data-price="${area.price}" ${next ? '' : 'disabled'}>
            ${icon('lock')}<span>${next ? '採集地を解放' : '手前の採集地が未解放'}</span><strong>${compact(area.price)} G</strong>
          </button>`}
          <div class="inventory-heading"><h4>${unlocked ? '素材の在庫' : '採集できる素材'}</h4>${unlocked ? '<span>長押しで連続採集</span>' : ''}</div>
          <div class="inventory" style="--materials:${area.materials.length}">${area.materials.map(id => `
            <div class="stock-card">${itemIcon(id)}<span>${items[id].name}</span>${unlocked ? `<strong data-stock="${id}"></strong>` : ''}</div>
          `).join('')}</div>
          ${next ? `<p class="unlock-reward">解放すると、${Object.values(recipes).filter(recipe => recipe.stage === selected && recipe.order).map(recipe => recipe.name).join('・')}を錬金できます。</p>` : ''}
        </div>
      </div>
      ${unlocked ? `<section class="panel equipment"><div class="panel-heading"><span class="section-icon">${icon('gather')}</span><h3>採集設備</h3></div>
        ${upgradeCard('gather', selected, '手動収集', '／タップ')}
        <h4>自動収集</h4>
        ${area.materials.map(id => upgradeCard('collect', id, items[id].name, '／秒')).join('')}
      </section>` : ''}
    </div>`;
}

function recipeCard(id) {
  const recipe = recipes[id];
  return `<article class="panel recipe" id="recipe-${id}" data-recipe="${id}">
    <div class="item-heading">${itemIcon(id)}<h4>${recipe.name}</h4><span class="item-stock"><small>在庫</small><strong data-stock="${id}"></strong></span></div>
    <div class="ingredient-label"><span>材料</span><span>在庫／必要数</span></div>
    <ul class="ingredients">${Object.entries(recipe.inputs).map(([input, qty]) => `
      <li data-input="${input}" data-needed="${qty}">
        <button class="ingredient-link" data-action="ingredient" data-value="${input}">${icon(input)}<span>${items[input].name}</span></button>
        <span class="ingredient-qty"><span data-stock="${input}"></span><span title="必要数 ${fullNumber.format(qty)}"> / ${compact(qty)}</span></span>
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
  const { stage, slots, finalRecipe } = game.state;
  const recipeIds = Object.keys(recipes).filter(game.unlocked);
  const groups = areas.slice(0, stage + 1).map((area, index) => `
    <section class="recipe-group"><h3>${icon(area.id)}${area.name}</h3><div class="recipe-grid">
    ${recipeIds.filter(id => recipes[id].stage === index && id !== goal.item).map(recipeCard).join('')}
    </div></section>`).join('');
  return `${heading('craft', true)}
    <div class="craft-layout">
      <aside class="craft-equipment">
        <section class="panel equipment manual-craft">
          <div class="panel-heading"><span class="section-icon">${icon('craft')}</span><h3>錬金設備</h3></div>
          ${upgradeCard('craft', undefined, '手動錬金', '／タップ')}
        </section>
        <details class="panel equipment automation" ${automationOpen ? 'open' : ''}>
          <summary><h3>自動錬金</h3><span>${slots.length} / ${areas[stage].slots} 枠</span></summary>
          <div class="automation-body">
            ${slots.map((_, index) => slotCard(index, recipeIds)).join('')}
            ${slots.length < areas[stage].slots ? `<button class="outline buy-slot" data-action="buy-slot" data-price="${balance.slotPrices[slots.length]}">
              <span>自動錬金枠を購入</span><strong>${compact(balance.slotPrices[slots.length])} G</strong></button>`
              : slots.length < balance.slotPrices.length ? '<p class="slot-note">次の採集地を解放すると枠が増えます。</p>' : ''}
          </div>
        </details>
      </aside>
      <div class="recipes">
        ${stage === areas.length - 1 && !finalRecipe ? `<section class="panel final-banner" id="recipe-${goal.item}">
          ${itemIcon(goal.item)}<div><h3>${recipes[goal.item].name}</h3><p>ギルドの認定試験に必要なレシピです。</p></div>
          <button class="primary" data-action="buy-recipe" data-price="${goal.price}">レシピ購入 <strong>${compact(goal.price)} G</strong></button>
        </section>` : ''}
        ${finalRecipe ? `<section class="recipe-group final-recipe"><h3>${icon('medal')}認定試験の錬金品</h3>${recipeCard(goal.item)}</section>` : ''}
        ${groups}
      </div>
    </div>`;
}

function orderCard(order, final = false) {
  const { item, quantity, reward, tier, id } = order;
  return `<article class="panel order ${final ? 'final-order' : ''}" data-order="${id}" data-item="${item}" data-quantity="${quantity}">
    <span class="order-tier">${final ? icon('medal') + '最終依頼' : tiers[tier]}</span>
    <h3>${final ? goal.order : recipes[item].order}</h3>
    <div class="order-item"><button class="order-link" data-action="ingredient" data-value="${item}" aria-label="${items[item].name}のレシピを開く">${itemIcon(item)}<strong>${items[item].name}</strong></button><span class="order-quantity"><b data-field="order-stock"></b><span title="必要数 ${fullNumber.format(quantity)}"> / ${compact(quantity)}</span></span></div>
    <div class="order-progress" aria-hidden="true"><i></i></div>
    <div class="order-reward"><span>報酬</span><strong ${final ? '' : `title="${fullNumber.format(reward)} G"`}>${final ? goal.title : compact(reward) + ' G'}</strong></div>
    <div class="order-actions"><button class="primary" data-action="${final ? 'deliver-final' : 'deliver'}" data-value="${id}">納品する</button>
    ${final ? `<button class="outline" data-action="record" ${order.complete ? '' : 'hidden'}>クリア記録</button>` : `<button class="outline" data-action="replace" data-value="${id}">入れ替え</button>`}</div>
  </article>`;
}

function ordersTemplate(game) {
  return `${heading('orders')}
    ${game.state.stage === areas.length - 1 ? orderCard({ ...goal, id: 'final', complete: game.state.clear }, true) : ''}
    <div class="order-grid">${game.state.orders.map(order => `<div data-tier-row="${order.tier}">${orderCard(order)}</div>`).join('')}</div>
    <p class="order-note">依頼の入れ替えは、全体で${balance.order.cooldown / 1000}秒に1回できます。</p>`;
}

function paintOrder(card, game) {
  const { state } = game;
  const final = card.dataset.order === 'final';
  const quantity = Number(card.dataset.quantity);
  const stock = state.stock[card.dataset.item];
  const ready = stock >= quantity && !(final && state.clear);
  card.classList.toggle('ready', ready);
  numeric(card.querySelector('[data-field="order-stock"]'), stock);
  const fill = card.querySelector('.order-progress i');
  const percentage = Math.min(1, final && state.clear ? 1 : stock / quantity) * 100 + '%';
  if (fill.style.width !== percentage) fill.style.width = percentage;
  const deliver = card.querySelector('.primary');
  deliver.disabled = !ready;
  text(deliver, final && state.clear ? '納品済み' : ready ? '納品する' : '在庫不足');
  if (final) {
    card.querySelector('[data-action="record"]').hidden = !state.clear;
  } else {
    const replace = card.querySelector('[data-action="replace"]');
    const wait = Math.max(0, Math.ceil((state.replaceAt - state.now) / 1000));
    replace.disabled = wait > 0;
    text(replace, wait ? '入れ替えまで ' + wait + '秒' : '入れ替え');
  }
}

function paintEquipment(root, game, units) {
  for (const equipment of root.querySelectorAll('[data-upgrade]')) {
    const { upgrade: kind, target, unit } = equipment.dataset;
    const id = kind === 'gather' || kind === 'slot' ? Number(target) : target;
    const quote = game.upgradeQuote(kind, id, units);
    const button = equipment.querySelector('button');
    const current = quote.level ? `Lv.${quote.level} · ${compact(quote.capacity)}${unit}` : '未購入';
    text(equipment.querySelector('[data-field="upgrade-current"]'), current);
    button.disabled = quote.count === 0;
    const cost = quote.capped ? '上限到達' : `${quote.count > 1 ? '+' + quote.count + ' Lv · ' : ''}${compact(quote.cost)} G`;
    text(equipment.querySelector('[data-field="upgrade-cost"]'), cost);
    text(equipment.querySelector('[data-field="upgrade-after"]'), quote.capped ? '' : `${compact(quote.nextCapacity)}${unit}`);
    attribute(button, 'title', quote.capped ? '上限到達' : `${fullNumber.format(quote.cost)} Gで ${fullNumber.format(quote.nextCapacity)}${unit}`);
  }
}

export function createUI() {
  let structure = '';
  let lastGame;
  const craftView = byId('craft-view');
  let automationOpen = false;
  craftView.addEventListener('toggle', event => {
    if (event.target.matches('details.automation')) automationOpen = event.target.open;
  }, true);
  byId('brand-mark').innerHTML = icon('craft');
  byId('goal-icon').innerHTML = icon('compass');
  byId('clear-mark').innerHTML = icon('medal');
  for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML = icon(el.dataset.icon);

  function render(game, tab, selected, units) {
    const { state } = game;
    const next = areas[state.stage + 1];
    const newStructure = `${tab}:${state.stage}:${tab === 'gather' ? selected : state.slots.length}:${state.finalRecipe}`;
    const root = byId(tab + '-view');
    if (game !== lastGame || structure !== newStructure) {
      if (game !== lastGame || !structure.startsWith(tab + ':')) {
        for (const name of Object.keys(headings)) {
          byId(name + '-view').hidden = name !== tab;
          const button = document.querySelector(`[data-tab="${name}"]`);
          if (name === tab) button.setAttribute('aria-current', 'page');
          else button.removeAttribute('aria-current');
        }
      }
      if (game !== lastGame) automationOpen = false;
      const activeArea = root.contains(document.activeElement) && document.activeElement.matches('[data-action="area"]');
      root.innerHTML = tab === 'gather' ? gatherTemplate(game, selected)
        : tab === 'craft' ? craftTemplate(game, automationOpen) : ordersTemplate(game);
      if (activeArea) root.querySelector('[data-action="area"][aria-pressed="true"]')?.focus({ preventScroll: true });
      structure = newStructure;
      lastGame = game;
    }

    text(byId('title'), game.title());
    numeric(byId('money'), state.money);
    text(byId('time'), duration(game.elapsed()));
    byId('open-record').hidden = !state.clear;
    const ready = game.ready();
    const readyCount = byId('ready-count');
    readyCount.hidden = !ready;
    text(readyCount, ready);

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

    for (const button of root.querySelectorAll('[data-action="units"]')) {
      attribute(button, 'aria-pressed', button.dataset.value === String(units));
    }
    for (const display of root.querySelectorAll('[data-stock]')) numeric(display, state.stock[display.dataset.stock]);
    for (const button of root.querySelectorAll('[data-price]')) {
      const disabled = state.money < Number(button.dataset.price)
        || (button.dataset.action === 'unlock' && Number(button.dataset.value) !== state.stage + 1);
      button.disabled = disabled;
      attribute(button, 'title', (disabled ? '必要額 ' : '') + fullNumber.format(Number(button.dataset.price)) + ' G');
    }
    if (tab === 'gather') {
      const power = root.querySelector('[data-field="gather-power"]');
      if (power) numeric(power, game.capacity('gather', state.levels.gather[selected]), '／タップ');
      paintEquipment(root, game, units);
    } else if (tab === 'craft') {
      paintEquipment(root, game, units);
      const capacity = game.capacity('craft', state.levels.craft);
      for (const card of root.querySelectorAll('[data-recipe]')) {
        const available = game.craftable(card.dataset.recipe);
        const count = Math.min(available, capacity);
        const button = card.querySelector('[data-action="craft"]');
        button.disabled = !count;
        text(card.querySelector('[data-field="craftable"]'), available ? '作成可能 ' + compact(available) : '材料不足');
        text(card.querySelector('[data-field="craft-amount"]'), '×' + compact(count || capacity));
        for (const ingredient of card.querySelectorAll('[data-input]')) {
          const short = state.stock[ingredient.dataset.input] < Number(ingredient.dataset.needed);
          ingredient.classList.toggle('short', short);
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
    } else {
      for (const order of state.orders) {
        const row = root.querySelector(`[data-tier-row="${order.tier}"]`);
        if (row.firstElementChild.dataset.order !== String(order.id)) {
          const focusedAction = row.contains(document.activeElement) ? document.activeElement.dataset.action : null;
          row.innerHTML = orderCard(order);
          if (focusedAction) {
            row.firstElementChild.tabIndex = -1;
            row.firstElementChild.focus({ preventScroll: true });
          }
        }
        paintOrder(row.firstElementChild, game);
      }
      const final = root.querySelector('.final-order');
      if (final) paintOrder(final, game);
    }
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
    clearTimeout(feedbackTimer);
    const feedback = byId('feedback');
    feedback.dataset.tone = tone;
    text(feedback, message);
    feedback.hidden = false;
    feedbackTimer = setTimeout(() => { feedback.hidden = true; }, 1650);
  }

  return { render, showRecord, announce };
}

export function ingredientLocation(id) {
  return Object.hasOwn(materialArea, id) ? { tab: 'gather', area: materialArea[id] }
    : { tab: 'craft', anchor: 'recipe-' + id };
}
