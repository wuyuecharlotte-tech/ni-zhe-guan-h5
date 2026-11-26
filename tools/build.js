// 构建：node tools/build.js
// 把 src/ 里的样式和脚本合并进一个 h5/index.html（一次请求就能拿到全部内容），
// 脚本语法降到 ES2017，兼容旧版手机内核。h5/ 是上传用的成品，不要手改。
const fs = require('fs'); const path = require('path');
const esbuild = require('esbuild');
const src = path.resolve(__dirname, '../src'); const out = path.resolve(__dirname, '../h5/index.html');
const read = f => fs.readFileSync(path.join(src, f), 'utf8');
// 顺序即执行顺序
const scripts = ['polyfill.js', 'platform.js', 'dom.js', 'data.js', 'forum.js', 'poster.js', 'game.js'];
const js = scripts.map(f => {
  const code = esbuild.transformSync(read(f), {loader: 'js', target: 'es2017', charset: 'utf8', minify: false, legalComments: 'inline'}).code;
  if (/<\/script/i.test(code)) throw new Error(f + ' 里出现了 </script，不能内联');
  return '/* ---- ' + f + ' ---- */\n' + code.trimEnd();
}).join('\n\n');
const css = read('style.css').trim();
let html = read('index.html');
// 保留成品里已有的「技能使用」数据块（由平台扫描脚本维护）
if (fs.existsSync(out)) {
  const m = fs.readFileSync(out, 'utf8').match(/<script type="application\/json" id="colorbox-skill-usage">[\s\S]*?<\/script>/);
  if (m) html = html.replace(/<script type="application\/json" id="colorbox-skill-usage">[\s\S]*?<\/script>/, () => m[0]);
}
html = html.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);
fs.writeFileSync(out, html);
console.log('h5/index.html', (Buffer.byteLength(html) / 1024).toFixed(1) + ' KB');
