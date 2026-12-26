'use strict';
const fs = require('node:fs');
const path = require('node:path');

if (process.platform !== 'win32') throw new Error('请在 Windows 上生成便携版');
const runtime = path.dirname(require('electron'));
const out = path.join(__dirname, 'dist', '元旦联欢');
const app = path.join(out, 'resources', 'app');
const copy = (from, to) => fs.cpSync(from, to, { recursive: true });
if (fs.existsSync(out)) throw new Error('请先将已有的 dist/元旦联欢 文件夹改名，保留其中的素材和框选记录。');
for (const file of fs.readdirSync(runtime)) {
  if (file === 'resources') continue;
  copy(path.join(runtime, file), path.join(out, file === 'electron.exe' ? '元旦联欢.exe' : file));
}
for (const name of fs.readdirSync(__dirname)) {
  if (name === 'portable.cjs') continue;
  if (/\.(?:c?js|html|css|svg)$/.test(name) || ['package.json','puzzle'].includes(name)) {
    copy(path.join(__dirname, name), path.join(app, name));
  }
}
for (const name of ['photos','music','使用说明.md']) copy(path.join(__dirname, name), path.join(out, name));
const api = 'node_modules/@vladmandic/face-api';
for (const name of ['LICENSE','dist/face-api.js']) copy(path.join(__dirname, api, name), path.join(app, api, name));
for (const name of fs.readdirSync(path.join(__dirname, api, 'model'))) {
  if (/^(tiny_face_detector|ssd_mobilenetv1|face_landmark_68)_model[.-]/.test(name)) {
    copy(path.join(__dirname, api, 'model', name), path.join(app, api, 'model', name));
  }
}
console.log('便携版已生成', out);
