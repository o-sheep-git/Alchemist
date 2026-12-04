import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { simulate, policies } from './simulate.mjs';
import { duration } from '../js/ui.mjs';
import { materialArea } from '../js/data.mjs';

const baseURL = process.env.ALCHEMIST_URL ?? 'http://127.0.0.1:8765/';
const debugURL = process.env.ALCHEMIST_CHROME ?? 'http://127.0.0.1:9223';
const targets = await (await fetch(debugURL + '/json/list')).json();
const target = targets.find(page => page.type === 'page');
assert.ok(target, 'Chrome のデバッグ用タブが必要です');
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true });
  socket.addEventListener('error', reject, { once: true });
});

let sequence = 0;
const requests = new Map();
const errors = [];
socket.addEventListener('message', event => {
  const message = JSON.parse(event.data);
  if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
  const request = requests.get(message.id);
  if (!request) return;
  requests.delete(message.id);
  if (message.error) request.reject(new Error(message.error.message));
  else request.resolve(message.result);
});

function command(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    requests.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const response = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
  return response.result.value;
}

async function load() {
  await command('Page.navigate', { url: baseURL });
  for (let attempt = 0; attempt < 50; attempt++) {
    if (await evaluate('Boolean(document.querySelector("#gather-view [data-action=gather]"))').catch(() => false)) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('ゲームを読み込めませんでした');
}

async function viewport(width, height, mobile = true) {
  await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  await command('Emulation.setTouchEmulationEnabled', { enabled: mobile });
}

async function screenshot(name) {
  const directory = process.env.ALCHEMIST_SCREENSHOTS;
  if (!directory) return;
  const image = await command('Page.captureScreenshot', { format: 'png' });
  await writeFile(directory + '/' + name + '.png', Buffer.from(image.data, 'base64'));
}

function touch(type, point) {
  return command('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

try {
  await command('Page.enable');
  await command('Runtime.enable');
  await viewport(390, 844);
  const firstOrder = await command('Page.addScriptToEvaluateOnNewDocument', { source: `
    const originalRandom = Math.random;
    let initialOrderDraws = 3;
    Math.random = () => initialOrderDraws-- > 0 || window.repeatFirstOrder ? 0 : originalRandom();
  ` });
  await load();
  await command('Page.removeScriptToEvaluateOnNewDocument', firstOrder);
  await evaluate(`document.querySelector('[data-action=dismiss-note]').click();`);
  assert.equal(await evaluate('document.querySelector("#start-note").hidden'), true);
  await screenshot('mobile-start');
  const gatherAboveDock = () => evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
    const rect = document.querySelector('#gather-view [data-action=gather]').getBoundingClientRect();
    resolve(window.scrollY === 0 && rect.bottom <= document.querySelector('#workshop-dock').getBoundingClientRect().top);
  })))`);
  const imageHeight = () => evaluate('document.querySelector(".field-art").getBoundingClientRect().height');
  assert.equal(await gatherAboveDock(), true, '390×844で案内を閉じると、スクロールせずに採集できる');
  assert.equal(await imageHeight(), 150);
  await viewport(390, 700);
  assert.equal(await gatherAboveDock(), true, '390×700でも案内を閉じると、スクロールせずに採集できる');
  assert.equal(await imageHeight(), 150);
  await screenshot('mobile-start-short');
  const position = await evaluate(`(() => {
    const rect = document.querySelector('[data-action=gather]').getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  })()`);
  const total = () => evaluate(`Array.from(document.querySelectorAll('#gather-view [data-stock]')).reduce((sum, value) => sum + Number(value.textContent), 0)`);
  await touch('touchStart', position);
  await touch('touchEnd');
  assert.equal(await total(), 1, '単発タップで1個採集する');
  await touch('touchStart', position);
  await wait(520);
  const held = await total();
  assert.ok(held >= 3, '長押しで複数回採集する');
  await touch('touchEnd');
  await wait(380);
  assert.equal(await total(), held, '指を離すと採集が止まり、クリックが二重実行されない');
  await touch('touchStart', position);
  await wait(385);
  await touch('touchCancel');
  const cancelled = await total();
  await wait(325);
  assert.equal(await total(), cancelled, 'タッチの中断で採集が止まる');
  await evaluate(`(() => {
    const gather = document.querySelector('[data-action=gather]');
    for (let i = 0; i < 300; i++) {
      if (Number(document.querySelector('[data-stock=herb]').textContent) >= 40
        && Number(document.querySelector('[data-stock=spring_water]').textContent) >= 16) break;
      gather.click();
    }
    document.querySelector('[data-tab=craft]').click();
    document.querySelector('[data-action=craft][data-value=healing_potion]').scrollIntoView({ block: 'center' });
  })()`);
  const potionButton = await evaluate(`(() => {
    const rect = document.querySelector('[data-action=craft][data-value=healing_potion]').getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  })()`);
  const potions = () => evaluate('Number(document.querySelector("[data-action=select-recipe][data-value=healing_potion] [data-stock]").textContent)');
  await touch('touchStart', potionButton);
  await wait(520);
  const crafted = await potions();
  assert.equal(crafted, 8, '長押しで複数回錬金する');
  await touch('touchEnd');
  await wait(325);
  assert.equal(await potions(), crafted, '指を離すと錬金が止まる');
  console.log('Chrome のタッチ入力で採集と錬金の長押し・解放、採集の単発・中断を確認');

  await screenshot('mobile-craft');
  for (const [width, height] of [[320, 568], [360, 640], [360, 780], [390, 844], [430, 900], [1280, 950]]) {
    await viewport(width, height, width < 500);
    for (const tab of ['craft', 'gather']) {
      const bounds = await evaluate(`(() => {
        document.querySelector('[data-tab="${tab}"]').click();
        return [document.documentElement.clientWidth, document.documentElement.scrollWidth];
      })()`);
      assert.equal(bounds[1], bounds[0], width + 'px ' + tab + ' に横スクロールがない');
      const dock = await evaluate(`(() => {
        const rows = Array.from(document.querySelectorAll('#order-list > .order:not([hidden])'));
        const panel = document.querySelector('.orders-scroll').getBoundingClientRect();
        return [rows.length, panel.height, rows.every(row => row.getBoundingClientRect().bottom <= panel.bottom + 1)];
      })()`);
      assert.deepEqual(dock, [1, 108, true], '通常依頼が1件のときもパネルを2枠分に固定する');
      if (tab === 'gather' && height >= 700) assert.equal(await gatherAboveDock(), true, width + 'px幅の初期画面でスクロールせず採集できる');
      if (width === 1280) await screenshot('desktop-' + tab);
    }
  }
  console.log('320・360・390・430・1280pxで横スクロールなし、390×700と390×844で案内を閉じた直後に採集可能');
  const delivery = await evaluate(`(() => {
    document.querySelector('[data-tab=gather]').click();
    window.repeatFirstOrder = true;
    const button = document.querySelector('[data-action=deliver]');
    const firstId = button.dataset.value;
    const rect = button.getBoundingClientRect();
    button.click();
    const nextId = button.dataset.value;
    const next = button.getBoundingClientRect();
    const firstPayout = Number(document.querySelector('#money').title);
    const ready = !button.disabled;
    button.click();
    const total = Number(document.querySelector('#money').title);
    window.repeatFirstOrder = false;
    return { firstId, nextId, secondId: button.dataset.value, firstPayout, total, ready,
      tab: document.querySelector('[aria-current=page]').dataset.tab,
      stable: rect.x === next.x && rect.y === next.y && rect.width === next.width && rect.height === next.height,
      sameButton: document.querySelector('[data-action=deliver]') === button,
      reward: document.querySelector('#feedback').dataset.tone,
      animating: button.getAnimations().length > 0,
    };
  })()`);
  assert.ok(delivery.firstPayout > 0);
  assert.equal(delivery.total, delivery.firstPayout * 2, 'アニメーション中も続けて納品できる');
  assert.notEqual(delivery.firstId, delivery.nextId);
  assert.notEqual(delivery.nextId, delivery.secondId);
  assert.equal(delivery.tab, 'gather');
  assert.ok(delivery.ready && delivery.stable && delivery.sameButton);
  assert.equal(delivery.reward, 'reward');
  assert.equal(delivery.animating, true);
  await wait(350);
  assert.equal(await evaluate('Number(document.querySelector("#money").textContent)'), delivery.total);

  await viewport(320, 568);
  assert.equal(await evaluate(`(() => {
    const toggle = document.querySelector('#order-toggle');
    const dock = document.querySelector('#workshop-dock');
    const before = dock.offsetHeight;
    toggle.click();
    return toggle.getAttribute('aria-expanded') === 'false'
      && document.querySelector('#order-panel-body').hidden && dock.offsetHeight < before;
  })()`), true, '固定パネルをたたむと表示領域が広がる');
  await evaluate(`document.querySelector('#order-toggle').click();`);
  assert.equal(await evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
    const button = Array.from(document.querySelectorAll('#gather-view .upgrade-button')).at(-1);
    button.scrollIntoView({ block: 'end' });
    const rect = button.getBoundingClientRect();
    resolve(rect.top >= document.querySelector('.masthead').getBoundingClientRect().bottom
      && rect.bottom <= document.querySelector('#workshop-dock').getBoundingClientRect().top);
  })))`), true, 'パネルを開いた状態でも画面末尾の設備ボタンまでスクロールできる');

  await viewport(360, 780);
  assert.equal(await evaluate(`(() => {
    const link = document.querySelector('.order-link');
    const id = link.dataset.value;
    link.click();
    return document.activeElement?.id === 'recipe-detail'
      && document.querySelector('[data-recipe]')?.dataset.recipe === id;
  })()`), true, '依頼品から1件のレシピ詳細へ移動できる');
  const selectedLocked = await evaluate(`(() => {
    const choice = document.querySelector('.recipe-choice.locked');
    choice.scrollIntoView({ block: 'nearest' });
    const before = scrollY;
    choice.click();
    const shift = Math.abs(scrollY - before);
    return {
      visible: document.querySelectorAll('.recipe-choice').length,
      locked: document.querySelectorAll('.recipe-choice.locked').length,
      singleDetail: document.querySelectorAll('#recipe-detail article').length === 1,
      selected: choice.getAttribute('aria-pressed') === 'true',
      areaLink: Boolean(document.querySelector('[data-action=view-area]')),
      canReplace: document.querySelector('[data-action=replace]').getBoundingClientRect().height > 0,
      shift,
    };
  })()`);
  const { shift, ...selection } = selectedLocked;
  assert.deepEqual(selection, { visible: 6, locked: 3, singleDetail: true, selected: true, areaLink: true, canReplace: true });
  assert.ok(shift < 44, 'レシピ再選択時のスクロール移動量: ' + shift + 'px');


  const trace = [];
  const result = simulate(42, policies.fastest, trace);
  assert.ok(result.minutes);
  const setup = await command('Page.addScriptToEvaluateOnNewDocument', { source: `
    let seed = 42;
    Math.random = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    let virtualNow = 0;
    let paint;
    let intervalStarts = 0;
    Date.now = () => virtualNow;
    window.setInterval = callback => { paint = callback; return ++intervalStarts; };
    window.clock = now => { virtualNow = now; paint(); };
    window.timerCount = () => intervalStarts;
  ` });
  await viewport(360, 780);
  await command('Page.reload', { ignoreCache: true });
  for (let attempt = 0; attempt < 50; attempt++) {
    if (await evaluate('typeof clock === "function" && timerCount() === 1').catch(() => false)) break;
    await wait(100);
  }
  assert.equal(await total(), 0, '再読み込みで在庫が初期化される');

  // 時計と乱数だけを再現し、状態の変更はゲーム画面のコントロールを通す。
  await evaluate(`window.replay = actions => {
    const button = selector => {
      const el = document.querySelector(selector);
      if (!el || el.disabled) throw new Error('操作できません: ' + selector);
      el.click();
    };
    const navigate = tab => {
      if (document.querySelector('[data-tab="' + tab + '"]').getAttribute('aria-current') !== 'page') {
        button('[data-tab="' + tab + '"]');
      }
    };
    const area = index => {
      navigate('gather');
      const selector = '[data-action=area][data-value="' + index + '"]';
      if (document.querySelector(selector)?.getAttribute('aria-pressed') !== 'true') button(selector);
    };
    const click = (name, value) => button('[data-action="' + name + '"]' + (value === undefined ? '' : '[data-value="' + value + '"]'));
    function recipe(id) {
      navigate('craft');
      const choice = '[data-action=select-recipe][data-value="' + id + '"]';
      if (document.querySelector(choice)?.getAttribute('aria-pressed') !== 'true') button(choice);
    }
    function automation() {
      navigate('craft');
      document.querySelector('details.automation').open = true;
    }
    for (const [name, a, b, c] of actions) {
      switch (name) {
        case 'advance': clock(a); break;
        case 'gather': area(a); click('gather', a); break;
        case 'craft': recipe(a); click('craft', a); break;
        case 'upgrade': {
          if (a === 'slot') automation();
          if (a === 'gather') area(b);
          if (a === 'collect') {
            const materialAreas = ${JSON.stringify(materialArea)};
            area(materialAreas[b]);
          }
          button('#' + (a === 'slot' ? 'craft' : 'gather') + '-view [data-action=upgrade][data-kind="' + a + '"][data-target="' + (b ?? '') + '"]');
          break;
        }
        case 'deliver': click('deliver', a); break;
        case 'replace': click('replace', a); break;
        case 'unlockArea':
          area(a); click('unlock', a);
          const regionLabels = Array.from(document.querySelectorAll('#order-list > .order:not([hidden]) .order-region'), node => node.textContent);
          if (regionLabels.join(',') !== ['草原', '森', '鉱洞', '丘'].slice(0, a + 1).join(',')) throw new Error('依頼枠がエリア順に増えていません');
          const panel = document.querySelector('#order-panel-body');
          const rows = Array.from(document.querySelectorAll('#order-list > .order:not([hidden])'));
          panel.scrollTop = 0;
          const boundary = panel.getBoundingClientRect().bottom;
          if (panel.clientHeight !== 108 || rows[1].getBoundingClientRect().bottom !== boundary) {
            throw new Error('パネルが2枠分に収まっていません');
          }
          if (a >= 2) {
            const total = a === 3 ? '全5件' : '全3件';
            if (document.querySelector('#orders-more').textContent !== total) throw new Error('一覧の依頼件数が一致しません');
            if (rows[2].getBoundingClientRect().top < boundary) throw new Error('3枠目が初期表示に見えています');
            panel.scrollTop = rows[2].offsetTop - rows[0].offsetTop;
            if (rows[2].getBoundingClientRect().bottom > boundary || panel.scrollTop <= 0) {
              throw new Error('依頼一覧をスクロールして3枠目を表示できません');
            }
            panel.scrollTop = 0;
          }
          if (a === 3) {
            if (document.querySelector('#final-order').hidden) throw new Error('最終依頼が表示されていません');
            click('ingredient', 'golden_elixir');
            if (!document.querySelector('#recipe-detail .locked-recipe')) throw new Error('未購入のレシピが表示されていません');
          }
          break;
        case 'buyFinalRecipe': recipe('golden_elixir'); click('buy-recipe'); break;
        case 'deliverFinal':
          if (document.querySelector('#clear-dialog').open) throw new Error('作成だけでクリアした');
          click('deliver-final'); break;
        case 'buySlot': automation(); click('buy-slot'); break;
        case 'configureSlot': {
          automation();
          const select = document.querySelector('[data-slot-select="' + a + '"]');
          select.value = b ?? '';
          select.dispatchEvent(new Event('change', { bubbles: true }));
          const toggle = document.querySelector('[data-action=toggle-slot][data-value="' + a + '"]');
          if (b && (toggle.getAttribute('aria-pressed') === 'true') !== c) click('toggle-slot', a);
          break;
        }
      }
    }
  }`);
  for (let i = 0; i < trace.length; i += 100) {
    await evaluate('replay(' + JSON.stringify(trace.slice(i, i + 100)) + ')');
  }
  assert.equal(await evaluate('document.querySelector("#clear-dialog").open'), true);
  assert.equal(await evaluate('document.querySelector("#title").textContent'), '一人前の錬金術師');
  assert.equal(await evaluate('document.documentElement.clientWidth === document.documentElement.scrollWidth'), true);
  const record = await evaluate('Array.from(document.querySelectorAll("#record dd"), node => node.textContent)');
  assert.equal(record[0], duration(result.minutes * 60000));
  assert.equal(Number(record[1].replaceAll(',', '')), result.stats.orders);
  assert.equal(Number(record[3].replaceAll(',', '')), result.stats.gathered);
  assert.equal(Number(record[4].replaceAll(',', '')), result.stats.crafted);
  await screenshot('mobile-clear');
  await evaluate(`document.querySelector('#continue').click();
    document.querySelector('[data-tab=gather]').click();
    document.querySelector('#gather-view [data-action=gather]').click();
    window.scrollTo(0, 0);`);
  await viewport(320, 568);
  assert.equal(await evaluate(`(() => {
    const button = document.querySelector('#gather-view [data-action=gather]');
    button.scrollIntoView({ block: 'center' });
    const rect = button.getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= document.querySelector('#workshop-dock').getBoundingClientRect().top;
  })()`), true, '320×568ではスクロールして採集ボタン全体を表示できる');
  assert.equal(await imageHeight(), 150);
  await viewport(390, 844);
  await evaluate('window.scrollTo(0, 0)');
  assert.equal(await gatherAboveDock(), true);
  assert.equal(await imageHeight(), 150);
  await screenshot('mobile-late');
  await evaluate(`document.querySelector('#next-goal').click();`);
  assert.deepEqual(await evaluate('Array.from(document.querySelectorAll("#record dd"), node => node.textContent)'), record);
  await evaluate(`document.querySelector('#clear-restart').click(); document.querySelector('#cancel-reset').click();`);
  assert.equal(await evaluate('document.querySelector("#clear-dialog").open'), true);
  await evaluate(`document.querySelector('#clear-restart').click(); document.querySelector('#confirm-reset').click();`);
  assert.equal(await evaluate('document.querySelector("#title").textContent'), '駆け出しの錬金術師');
  assert.equal(await evaluate('document.querySelector("#money").textContent'), '0');
  assert.equal(await total(), 0);
  assert.equal(await evaluate('timerCount()'), 1, 'リスタートで生産タイマーが増えない');
  await command('Page.removeScriptToEvaluateOnNewDocument', setup);
  assert.deepEqual(errors, []);
  console.log('360px で初期状態から黄金の霊薬を納品し、クリア記録・続行・リスタートを確認');
} finally {
  socket.close();
}
