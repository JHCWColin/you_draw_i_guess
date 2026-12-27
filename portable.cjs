'use strict';
const fs = require('node:fs');
const path = require('node:path');

if (process.platform !== 'win32') throw new Error('请在 Windows 上生成便携版');
const runtime = path.dirname(require('electron'));
const installer = process.argv.includes('--installer');
const compiler = process.env.ISCC || [
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs'),
  process.env['ProgramFiles(x86)'], process.env.ProgramFiles
].filter(Boolean).map(base => path.join(base, 'Inno Setup 6', 'ISCC.exe')).find(file => fs.existsSync(file));
if (installer && !compiler) throw new Error('请安装 Inno Setup 6.7.3，或将 ISCC 环境变量设为 ISCC.exe 的路径');
// A clone without Git LFS contains tiny text pointers instead of playable assets.
for (const folder of ['gala', 'programs', 'music', 'photos', 'puzzle/assets', 'ambient']) {
  for (const entry of fs.readdirSync(path.join(__dirname, folder), {withFileTypes: true})) {
    if (!entry.isFile()) continue;
    const file = path.join(__dirname, folder, entry.name);
    if (fs.statSync(file).size < 1024 && fs.readFileSync(file, 'utf8').startsWith('version https://git-lfs.github.com/spec/')) {
      throw new Error('请先运行 git lfs pull 下载素材：' + file);
    }
  }
}
const dist = path.join(__dirname, 'dist');
fs.mkdirSync(dist, {recursive: true});
const out = installer ? fs.mkdtempSync(path.join(dist, 'setup-stage-')) : path.join(dist, '元旦联欢');
const app = path.join(out, 'resources', 'app');
const copy = (from, to) => {
  if (!fs.statSync(from).isDirectory()) {
    fs.mkdirSync(path.dirname(to), {recursive: true});
    fs.copyFileSync(from, to);
    return;
  }
  fs.mkdirSync(to, {recursive: true});
  for (const entry of fs.readdirSync(from)) copy(path.join(from, entry), path.join(to, entry));
};
if (!installer && fs.existsSync(out)) throw new Error('请先将已有的 dist/元旦联欢 文件夹改名，保留其中的素材和框选记录。');
for (const file of fs.readdirSync(runtime)) {
  if (file === 'resources') continue;
  copy(path.join(runtime, file), path.join(out, file === 'electron.exe' ? '元旦联欢.exe' : file));
}
for (const name of fs.readdirSync(__dirname)) {
  if (name === 'portable.cjs') continue;
  if (/\.(?:c?js|html|css|svg)$/.test(name) || ['package.json','puzzle','gala'].includes(name)) {
    copy(path.join(__dirname, name), path.join(app, name));
  }
}
for (const name of ['music','programs','ambient','题库.json','使用说明.md']) copy(path.join(__dirname, name), path.join(out, name));
const api = 'node_modules/@vladmandic/face-api';
for (const name of ['node-id3', 'iconv-lite', 'safer-buffer']) {
  copy(path.join(__dirname, 'node_modules', name), path.join(app, 'node_modules', name));
}
for (const name of ['LICENSE','dist/face-api.js']) copy(path.join(__dirname, api, name), path.join(app, api, name));
for (const name of fs.readdirSync(path.join(__dirname, api, 'model'))) {
  if (/^(tiny_face_detector|ssd_mobilenetv1|face_landmark_68)_model[.-]/.test(name)) {
    copy(path.join(__dirname, api, 'model', name), path.join(app, api, 'model', name));
  }
}
async function copyPhotos() {
  const folder = path.join(__dirname, 'photos');
  const target = path.join(out, 'photos');
  const {files, fixed} = await require('./photos.cjs')(folder).list();
  fs.mkdirSync(target);
  const allowed = new Set(files.map(f => f.name));
  for (const name of [fixed ? 'questions.json' : 'clips.json', '不投屏.txt']) {
    if (fs.existsSync(path.join(folder, name))) allowed.add(name);
  }
  for (const name of allowed) copy(path.join(folder, name), path.join(target, name));
}
copyPhotos().then(() => {
  if (!installer) return console.log('便携版已生成', out);
  const {execFileSync} = require('node:child_process');
  const version = require('./package.json').version;
  execFileSync(compiler, ['/Q', '/DPayload=' + out, '/DAppVersion=' + version,
    path.join(__dirname, 'installer', 'setup.iss')], {stdio: 'inherit', windowsHide: true});
  const exe = path.join(dist, 'installer', '元旦联欢-' + version + '-Windows-x64.exe');
  console.log('安装包已生成', exe, fs.statSync(exe).size, 'bytes');
  if (path.dirname(fs.realpathSync(out)) === fs.realpathSync(dist) && path.basename(out).startsWith('setup-stage-')) {
    fs.rmSync(out, {recursive: true, maxRetries: 3});
  }
}).catch(error => {
  console.error('构建失败', error);
  process.exitCode = 1;
});
