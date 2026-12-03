import { areas, balance, goal, items, recipes } from './data.mjs';
import { createGame } from './game.mjs';
import { compact, createUI, ingredientLocation, visibleRecipes } from './ui.mjs';

const ui = createUI();
const byId = id => document.getElementById(id);
let game = createGame({ now: Date.now() });
let tab = 'gather';
let area = 0;
let recipe = Object.keys(recipes)[0];
let hold = null;
let suppressClick = null;
const craftFlashes = new WeakMap();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function flashCraft(button) {
  if (reducedMotion.matches) return;
  craftFlashes.get(button)?.cancel();
  const animation = button.animate([
    { filter: 'brightness(1.32)', boxShadow: '0 0 13px #cfb26f' },
    { filter: 'brightness(1)', boxShadow: '0 0 0 #cfb26f00' },
  ], { duration: 310, easing: 'ease-out' });
  craftFlashes.set(button, animation);
}

function render(animateMoney = false) {
  ui.render(game, tab, area, recipe, animateMoney);
}

function stopHold() {
  if (!hold) return;
  clearTimeout(hold.delay);
  clearInterval(hold.repeat);
  hold = null;
}

function navigate(destination, selected, selectedRecipe) {
  stopHold();
  const changed = destination !== tab || (selected !== undefined && selected !== area);
  tab = destination;
  if (selected !== undefined) area = selected;
  if (selectedRecipe !== undefined && visibleRecipes(game).includes(selectedRecipe)) recipe = selectedRecipe;
  render();
  if (changed) window.scrollTo(0, 0);
  if (selectedRecipe) {
    const detail = byId('recipe-detail');
    detail.focus({ preventScroll: true });
    detail.scrollIntoView({ block: 'nearest' });
  } else if (selected !== undefined) {
    document.querySelector('#gather-view [aria-pressed="true"]').focus({ preventScroll: true });
  }
}

function requestReset() {
  byId('workshop-menu').hidePopover();
  stopHold();
  byId('reset-dialog').showModal();
}

function act(button) {
  game.advance(Date.now());
  const { action, value, kind, target } = button.dataset;
  switch (action) {
    case 'dismiss-note':
      byId('start-note').hidden = true;
      break;
    case 'select-recipe':
      stopHold();
      recipe = value;
      break;
    case 'view-area':
      navigate('gather', Number(value));
      return;
    case 'order-toggle':
      ui.setOrdersExpanded(button.getAttribute('aria-expanded') !== 'true');
      return;
    case 'area':
      stopHold();
      area = Number(value);
      break;
    case 'gather': {
      const result = game.gather(Number(value));
      if (result) ui.announce(items[result.item].name + ' +' + compact(result.quantity));
      break;
    }
    case 'craft': {
      const quantity = game.craft(value);
      if (quantity) {
        flashCraft(button);
        ui.announce(recipes[value].name + ' +' + compact(quantity), 'craft');
      }
      break;
    }
    case 'ingredient': {
      const destination = ingredientLocation(value);
      navigate(destination.tab, destination.area, destination.recipe);
      return;
    }
    case 'upgrade': {
      const id = kind === 'gather' || kind === 'slot' ? Number(target) : target;
      const result = game.upgrade(kind, id);
      if (result) ui.announce(`設備を強化 · Lv.${result.level}`, 'upgrade');
      break;
    }
    case 'unlock': {
      const selected = Number(value);
      if (game.unlockArea(selected)) {
        const region = areas[selected];
        ui.announce(`${region.name}を解放 · ${region.title}を獲得`, 'upgrade');
      }
      break;
    }
    case 'buy-slot':
      if (game.buySlot()) ui.announce('自動錬金枠を購入しました', 'upgrade');
      break;
    case 'toggle-slot': {
      const index = Number(value);
      const slot = game.state.slots[index];
      game.configureSlot(index, slot.item, !slot.enabled);
      break;
    }
    case 'buy-recipe':
      if (game.buyFinalRecipe()) ui.announce('黄金の霊薬のレシピを習得しました', 'upgrade');
      break;
    case 'deliver': {
      const order = game.deliver(Number(value));
      if (order) {
        render(true);
        ui.celebrateDelivery(order.reward, button);
        return;
      }
      break;
    }
    case 'replace':
      if (game.replace(Number(value))) ui.announce('新しい依頼が届きました');
      break;
    case 'deliver-final':
      if (game.deliverFinal()) {
        stopHold();
        ui.showRecord(game.state.clear);
      }
      break;
    case 'record':
      if (game.state.clear) ui.showRecord(game.state.clear);
      break;
  }
  render();
}

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  if (button === suppressClick && event.detail > 0) {
    suppressClick = null;
    return;
  }
  if (button.dataset.tab) {
    navigate(button.dataset.tab);
  } else if (button.dataset.action) {
    act(button);
  }
});

document.addEventListener('change', event => {
  const { slotSelect } = event.target.dataset;
  if (slotSelect === undefined) return;
  game.advance(Date.now());
  const index = Number(slotSelect);
  const item = event.target.value || null;
  game.configureSlot(index, item, game.state.slots[index].enabled);
  render();
});

document.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  suppressClick = null;
  const button = event.target.closest('[data-hold]');
  if (!button || button.disabled) return;
  stopHold();
  button.setPointerCapture(event.pointerId);
  hold = { pointer: event.pointerId, button };
  hold.delay = setTimeout(() => {
    suppressClick = button;
    function repeat() {
      if (button.disabled || !button.isConnected) {
        stopHold();
        return;
      }
      act(button);
    }
    hold.repeat = setInterval(repeat, balance.holdInterval);
    repeat();
  }, balance.holdDelay);
});

for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  document.addEventListener(type, event => {
    if (hold?.pointer === event.pointerId) stopHold();
  });
}
document.addEventListener('contextmenu', event => {
  if (event.target.closest('[data-hold]')) event.preventDefault();
});
window.addEventListener('blur', stopHold);
document.addEventListener('visibilitychange', () => {
  stopHold();
  game.advance(Date.now());
  if (!document.hidden) render();
});

byId('next-goal').addEventListener('click', () => {
  const { stage, clear, finalRecipe } = game.state;
  if (clear) ui.showRecord(clear);
  else if (areas[stage + 1]) navigate('gather', stage + 1);
  else if (finalRecipe) {
    ui.setOrdersExpanded(true);
    const finalOrder = byId('final-order').querySelector('.order-link');
    finalOrder.focus({ preventScroll: true });
    finalOrder.scrollIntoView({ block: 'nearest' });
  } else navigate('craft', undefined, goal.item);
});
byId('open-record').addEventListener('click', () => {
  byId('workshop-menu').hidePopover();
  if (game.state.clear) ui.showRecord(game.state.clear);
});
byId('restart').addEventListener('click', requestReset);
byId('clear-restart').addEventListener('click', requestReset);
byId('continue').addEventListener('click', () => byId('clear-dialog').close());
byId('cancel-reset').addEventListener('click', () => byId('reset-dialog').close());
byId('confirm-reset').addEventListener('click', () => {
  stopHold();
  suppressClick = null;
  byId('reset-dialog').close();
  byId('clear-dialog').close();
  byId('feedback').hidden = true;
  byId('start-note').hidden = false;
  game = createGame({ now: Date.now() });
  recipe = Object.keys(recipes)[0];
  navigate('gather', 0);
  window.scrollTo(0, 0);
  byId('gather-view').querySelector('[data-action="gather"]').focus({ preventScroll: true });
});

setInterval(() => {
  if (document.hidden) return;
  game.advance(Date.now());
  render();
}, 250);
render();
