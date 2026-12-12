// 简易 CDP 取值器：node cdp-eval.mjs <wsUrl> <expression>
const [wsUrl, expression] = process.argv.slice(2);
if (!wsUrl || !expression) {
  console.error('用法: node cdp-eval.mjs <wsUrl> <expression>');
  process.exit(2);
}
const ws = new WebSocket(wsUrl);
let id = 0;
const pending = new Map();
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const mid = ++id;
    pending.set(mid, resolve);
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
console.log(JSON.stringify(result.result?.result?.value ?? result, null, 2));
ws.close();
process.exit(0);