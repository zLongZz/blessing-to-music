import http from 'node:http';
import { readdir, readFile, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, relative } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { exit, stdin, stdout } from 'node:process';

const audio = /\.(wav|mp3|m4a|aif|aiff|flac|aac|ogg|opus|mp4|webm)$/i;
async function scan(root, folder = root) {
  const files = [];
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) files.push(...await scan(root, path));
    else if (entry.isFile() && audio.test(entry.name)) files.push(relative(root, path));
  }
  return files.sort();
}
const cli = createInterface({ input: stdin, output: stdout });
let files = null;
let path = process.argv[2];
try {
  if (path === undefined) path = await cli.question('音源文件夹路径（直接回车使用内置样例） ');
  path = path.trim().replace(/^(['"])(.*)\1$/, '$2');
  if (path && path !== '--sample') {
    files = await scan(resolve(path));
    console.log('已扫描到 %d 个音频文件', files.length);
    for (const file of files) console.log('  %s', file);
  }
} catch (error) {
  const tip = {
    ENOENT: '找不到此文件夹，请检查路径',
    ENOTDIR: '请选择文件夹',
    EACCES: '无法读取此文件夹，请检查读取权限',
    EPERM: '无法读取此文件夹，请检查读取权限',
  }[error.code];
  if (!tip) throw error;
  console.error('%s：%s', tip, error.path ?? path);
  cli.close();
  exit(1);
} finally {
  cli.close();
}
const page = await readFile(new URL('./index.html', import.meta.url));
const server = http.createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (req.method === 'GET' && path === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page);
  } else if (req.method === 'GET' && path === '/session') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify({ files, scene: 'graduation' }));
  } else if (req.method === 'POST' && path === '/event' && req.headers.origin === 'http://' + req.headers.host) {
    let message = '';
    for await (const chunk of req) {
      message += chunk;
      if (message.length > 500) { res.writeHead(413).end(); return; }
    }
    console.log('[%s] %s', new Date().toLocaleTimeString('zh-CN'), message.replace(/[\x00-\x1f\x7f]/g, ' '));
    res.writeHead(204).end();
  } else res.writeHead(404).end();
});
server.on('error', async error => {
  if (!['EPERM', 'EACCES'].includes(error.code)) throw error;
  const directory = await mkdtemp(join(tmpdir(), 'btm-demo-'));
  const target = join(directory, 'BtM.html');
  const data = JSON.stringify(files).replaceAll('<', '\\u003c');
  await writeFile(target, page.toString().replace('const initialInventory = null;', () => 'const initialInventory = '+data+';'));
  console.log('本机未开放预览端口。双击以下页面使用离线演示，进度记录显示在页面右侧。\n%s', target);
});
server.listen(0, '127.0.0.1', () => console.log('浏览器打开 http://127.0.0.1:%d/?session　按 Ctrl+C 退出。', server.address().port));
