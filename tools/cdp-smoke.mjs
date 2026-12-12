// Release 版 UI 冒烟（通过 WebView2 CDP）
// 用法：node test-results/performance/cdp-smoke.mjs ws://127.0.0.1:9333/devtools/page/xxx
// 只做只读交互：打开命令面板、输入查询、关闭；打开任务中心、关闭。

const wsUrl = process.argv[2];
if (!wsUrl) {
  console.error('缺少 WebSocket 调试地址');
  process.exit(2);
}

const ws = new WebSocket(wsUrl);
let nextId = 0;
const pending = new Map();
const exceptions = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
    return;
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    exceptions.push(msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text);
  }
});

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}

async function pressCtrlK() {
  const base = { code: 'KeyK', key: 'k', windowsVirtualKeyCode: 75, nativeVirtualKeyCode: 75, modifiers: 2 };
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

async function pressEscape() {
  const base = { code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 };
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

async function pressEnter() {
  const base = { code: 'Enter', key: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  → ' + detail : ''}`);
}

await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});

await send('Runtime.enable');
await send('Page.enable');

// 1) 页面已渲染
const ready = await evaluate(`document.readyState === 'complete' && !!document.body`);
check('页面加载完成', ready === true);

// 2) Ctrl+K 打开命令面板
await pressCtrlK();
await sleep(350);
let paletteOpen = await evaluate(`!!document.querySelector('[aria-label="命令面板"]')`);
if (!paletteOpen) {
  // 兜底：部分环境对 rawKeyDown 不触发全局快捷键，改用合成事件
  await evaluate(
    `document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',code:'KeyK',ctrlKey:true,bubbles:true}))`,
  );
  await sleep(350);
  paletteOpen = await evaluate(`!!document.querySelector('[aria-label="命令面板"]')`);
}
check('Ctrl+K 打开命令面板', paletteOpen === true);

if (paletteOpen) {
  // 3) 拼音首字母查询命中「打开设置」
  await evaluate(`(() => {
    const input = document.querySelector('[aria-label="命令面板"] input');
    if (!input) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, 'dksz');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
    return true;
  })()`);
  await sleep(500);
  const text = await evaluate(`document.querySelector('[aria-label="命令面板"]')?.innerText ?? ''`);
  check('拼音 dksz 命中「打开设置」', text.includes('打开设置'), text.slice(0, 160).replace(/\s+/g, ' '));

  // 4) 空查询时展示「最近使用」分组（首次可能为空，属于正常）
  await evaluate(`(() => {
    const input = document.querySelector('[aria-label="命令面板"] input');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, '');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await sleep(300);
  const emptyText = await evaluate(`document.querySelector('[aria-label="命令面板"]')?.innerText ?? ''`);
  check('空查询时命令列表非空', emptyText.length > 0, emptyText.slice(0, 120).replace(/\s+/g, ' '));

  // 5) 打开任务中心（查询 + 回车）
  await evaluate(`(() => {
    const input = document.querySelector('[aria-label="命令面板"] input');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, '任务中心');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
    return true;
  })()`);
  await sleep(400);
  await pressEnter();
  await sleep(500);
  const tasksOpen = await evaluate(`!!document.querySelector('[aria-label="任务中心"]')`);
  check('命令面板可打开任务中心', tasksOpen === true);
  if (tasksOpen) {
    const tasksText = await evaluate(`document.querySelector('[aria-label="任务中心"]')?.innerText ?? ''`);
    check('任务中心渲染标题与统计', tasksText.includes('任务中心') && tasksText.length > 10, tasksText.slice(0, 120).replace(/\s+/g, ' '));
    await pressEscape();
    await sleep(300);
    const closed = await evaluate(`!document.querySelector('[aria-label="任务中心"]')`);
    check('Esc 关闭任务中心', closed === true);
  }
}

// 6) 命令面板关键命令可检索（导出 / 重开 / 保存）
async function paletteTextFor(query) {
  await pressCtrlK();
  await sleep(300);
  const opened = await evaluate(`!!document.querySelector('[aria-label="命令面板"]')`);
  if (!opened) return '';
  await evaluate(`(() => {
    const input = document.querySelector('[aria-label="命令面板"] input');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, ${JSON.stringify(query)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
    return true;
  })()`);
  await sleep(400);
  const text = await evaluate(`document.querySelector('[aria-label="命令面板"]')?.innerText ?? ''`);
  await pressEscape();
  await sleep(200);
  return text;
}

const exportText = await paletteTextFor('导出');
check('命令面板含导出命令', exportText.includes('导出当前文档'), exportText.slice(0, 100).replace(/\s+/g, ' '));
const reopenText = await paletteTextFor('重开');
check('命令面板含重开标签命令', reopenText.includes('重开最近关闭'), reopenText.slice(0, 100).replace(/\s+/g, ' '));
const saveText = await paletteTextFor('保存');
check('命令面板含保存命令（带快捷键提示）', saveText.includes('保存当前文档') && saveText.includes('Ctrl+S'), saveText.slice(0, 100).replace(/\s+/g, ' '));

// 7) 欢迎页说明（无打开文档时状态栏不渲染，属预期；文档相关项见人工清单）
const welcomeText = await evaluate(`document.body.innerText.slice(0, 200)`);
check('欢迎页已渲染', welcomeText.length > 0, welcomeText.replace(/\s+/g, ' ').slice(0, 100));

// 8) F1 打开快捷键速查（数据来自运行时注册表）
async function pressF1() {
  const base = { code: 'F1', key: 'F1', windowsVirtualKeyCode: 112, nativeVirtualKeyCode: 112 };
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}
await pressF1();
await sleep(400);
let cheatOpen = await evaluate(`!!document.querySelector('[aria-label="快捷键速查"]')`);
if (!cheatOpen) {
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'F1',code:'F1',bubbles:true}))`);
  await sleep(400);
  cheatOpen = await evaluate(`!!document.querySelector('[aria-label="快捷键速查"]')`);
}
check('F1 打开快捷键速查', cheatOpen === true);
if (cheatOpen) {
  const cheatText = await evaluate(`document.querySelector('[aria-label="快捷键速查"]')?.innerText ?? ''`);
  check('速查浮层列出分组与按键', cheatText.includes('全局') && cheatText.length > 20, cheatText.slice(0, 100).replace(/\s+/g, ' '));
  await pressEscape();
  await sleep(300);
  check('Esc 关闭速查浮层', (await evaluate(`!document.querySelector('[aria-label="快捷键速查"]')`)) === true);
}

// 9) 新增命令可检索（文档属性）
const propsText = await paletteTextFor('属性');
check('命令面板含「文档属性」', propsText.includes('文档属性'), propsText.slice(0, 100).replace(/\s+/g, ' '));

check('运行期无未捕获异常', exceptions.length === 0, exceptions.slice(0, 2).join(' | '));

const failed = results.filter((r) => !r.ok);
console.log(`\n结果：${results.length - failed.length}/${results.length} 通过`);
ws.close();
process.exit(failed.length === 0 ? 0 : 1);