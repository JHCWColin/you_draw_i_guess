'use strict';

// Only the offline preparation page loads the detector and landmark weights.
let models;
async function loadModels() {
  await faceapi.tf.setBackend('cpu');
  const dir = new URL('node_modules/@vladmandic/face-api/model/', location.href).href;
  await Promise.all([faceapi.nets.tinyFaceDetector.loadFromUri(dir), faceapi.nets.faceLandmark68Net.loadFromUri(dir)]);
}

async function suggestions(image) {
  await (models ??= loadModels());
  const scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight));
  const w = Math.round(image.naturalWidth * scale);
  const h = Math.round(image.naturalHeight * scale);
  const input = document.createElement('canvas');
  const ctx = input.getContext('2d');
  const boxes = [];
  input.width = w;
  input.height = h;
  ctx.drawImage(image, 0, 0, w, h);
  const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: .25 });
  let faces = await faceapi.detectAllFaces(input, options).withFaceLandmarks();
  if (!faces.length) {
    const dir = new URL('node_modules/@vladmandic/face-api/model/', location.href).href;
    if (!faceapi.nets.ssdMobilenetv1.isLoaded) await faceapi.nets.ssdMobilenetv1.loadFromUri(dir);
    faces = await faceapi.detectAllFaces(input, new faceapi.SsdMobilenetv1Options({ minConfidence: .35 })).withFaceLandmarks();
  }
  faces.sort((a, b) => b.detection.box.width - a.detection.box.width);
  for (const face of faces.slice(0, 4)) {
    if (face.detection.box.width < faces[0].detection.box.width * .42) continue;
    const close = face.detection.box.height > h * .59 || face.detection.box.width > w * .62;
    const landmarks = close ? await faceapi.nets.faceLandmark68Net.detectLandmarks(input) : face.landmarks;
    const points = landmarks.positions;
    const center = (...ids) => ({
      x: ids.reduce((n, id) => n + points[id].x, 0) / ids.length,
      y: ids.reduce((n, id) => n + points[id].y, 0) / ids.length,
    });
    const left = center(36, 37, 38, 39, 40, 41);
    const right = center(42, 43, 44, 45, 46, 47);
    const unit = Math.hypot(left.x - right.x, left.y - right.y);
    if (unit < 15) continue;
    function add(label, point, width, height) {
      const x = Math.max(0, point.x - unit * width / 2), y = Math.max(0, point.y - unit * height / 2);
      const cw = Math.min(w, point.x + unit * width / 2) - x;
      const ch = Math.min(h, point.y + unit * height / 2) - y;
      if (cw * ch < unit * unit * width * height * .48 || cw <= 0 || ch <= 0) return;
      boxes.push({ label, x: x / w, y: y / h, w: cw / w, h: ch / h });
    }
    const offset = (x,y) => ({ x: (left.x + right.x)/2 + x*unit, y: (left.y + right.y)/2 + y*unit });
    add('眉眼', left, 1.02, .8);
    add('眉眼', right, 1.02, .8);
    add('鼻子', center(30, 33), 1.04, .83);
    add('嘴巴', center(62, 66), 1.32, .83);
    add('头型', offset(0, -1.02), 2.92, 1.55);
    add('发型', offset(-.42, -1.03), 1.52, 1.17);
    add('双眼', center(36, 45), 2.08, .86);
    add('脸颊', center(2, 31), 1.1, 1.05);
    add('下巴', center(8, 57), 1.53, .87);
    if (!close) {
      add('衣领', offset(0, 2.08), 2.4, 1.5);
      add('左肩', offset(-1.73, 2.02), 1.91, 1.65);
      add('右肩', offset(1.73, 2.02), 1.91, 1.65);
      add('衣着', offset(0, 3.52), 2.52, 2.02);
      add('手臂', offset(-2.18, 3.8), 1.86, 2.31);
      add('手臂', offset(2.18, 3.8), 1.86, 2.31);
    }
  }
  return boxes;
}
