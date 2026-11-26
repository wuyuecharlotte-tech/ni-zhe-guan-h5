// 白屏专项测试：node tools/blank-test.js
// 1 语法：内联脚本能按 ES2017 解析（旧内核不认识 ?. 和 ??），兜底脚本和补丁按 ES5 解析
// 2 不执行任何脚本时，首屏内容也在页面里
// 3 模拟旧内核（去掉 at / flat / fromEntries / hasOwn / replaceChildren）能完整打到结局
// 4 脚本启动失败时，首屏仍在，并出现「重新加载」入口
const fs = require('fs'); const path = require('path');
const acorn = require('acorn'); const {chromium} = require('playwright');
const file = path.resolve(__dirname, '../h5/index.html'); const URL_ = 'file://' + file;
(async () => {
  const ok = []; const check = (n, c) => ok.push([n, !!c]);
  const html = fs.readFileSync(file, 'utf8');
  const blocks = [...html.matchAll(/<script>\n([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const parses = (code, v) => { try { acorn.parse(code, {ecmaVersion: v}); return true; } catch (e) { console.log('  解析失败：', e.message); return false; } };
  check('主脚本是 ES2017 语法', blocks.length === 2 && parses(blocks[0], 2017));
  check('兜底脚本是 ES5 语法', parses(blocks[1], 5));
  check('补丁脚本是 ES5 语法', parses(fs.readFileSync(path.resolve(__dirname, '../src/polyfill.js'), 'utf8'), 5));
  check('页面只有一个文件要加载（没有外部脚本和样式表）', !/<script[^>]+src=|<link[^>]+stylesheet/.test(html));
  check('保留修复标记', /id="shaper-repair"[\s\S]*repair_task_92d2359051d43183a55876c47b3660c2/.test(html));

  const b = await chromium.launch();
  // 2 不执行脚本
  let ctx = await b.newContext({javaScriptEnabled: false, viewport: {width: 390, height: 844}});
  let pg = await ctx.newPage(); await pg.goto(URL_);
  check('不执行脚本也有首屏标题和按钮', (await pg.textContent('#app h1')).includes('这次你要活成谁') && await pg.$('#app .primary'));
  check('不执行脚本时首屏有高度', (await pg.$eval('#app .hero', e => e.getBoundingClientRect().height)) > 200);
  await ctx.close();
  // 3 模拟旧内核
  ctx = await b.newContext({viewport: {width: 390, height: 844}}); pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.addInitScript(() => {
    delete Array.prototype.at; delete Array.prototype.flat; delete Object.fromEntries; delete Object.hasOwn;
    delete Element.prototype.replaceChildren; delete Document.prototype.replaceChildren; delete DocumentFragment.prototype.replaceChildren;
  });
  await pg.goto(URL_);
  const james = await pg.evaluate(() => window.GAME.nodes.map(n => n.james));
  await pg.click('[data-act=start]');
  for (const p of james) { await pg.click(`[data-pick="${p}"]`); await pg.click('[data-act=next]'); }
  check('模拟旧内核能打到结局', (await pg.textContent('h1')) === '詹姆斯 100%');
  await pg.click('[data-act=poster]'); await pg.waitForSelector('.posterModal img');
  check('模拟旧内核能生成海报', true);
  check('模拟旧内核无报错', errs.length === 0);
  if (errs.length) console.log(errs);
  await ctx.close();
  // 4 启动失败
  ctx = await b.newContext({viewport: {width: 390, height: 844}}); pg = await ctx.newPage();
  await pg.addInitScript(() => { Object.defineProperty(window, 'GAME', {set() { throw new Error('模拟脚本出错'); }, get() { return undefined; }}); });
  await pg.goto(URL_);
  check('启动失败时首屏标题仍在', (await pg.textContent('#app h1')).includes('这次你要活成谁'));
  check('启动失败时出现重新加载入口', await pg.$('.bootFail button'));
  await ctx.close();
  await b.close();
  for (const [n, v] of ok) console.log((v ? '通过 ' : '失败 ') + n);
  process.exit(ok.every(([, v]) => v) ? 0 : 1);
})();
