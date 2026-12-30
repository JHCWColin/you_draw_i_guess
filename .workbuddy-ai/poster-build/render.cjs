'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

app.commandLine.appendSwitch('force-color-profile', 'srgb');

app.whenReady().then(async () => {
  const root = path.resolve(__dirname, '../..');
  const pngPath = path.join(root, '高三三班2027元旦联欢晚会节目单.png');
  const pdfPath = path.join(root, '高三三班2027元旦联欢晚会节目单.pdf');
  const win = new BrowserWindow({
    width: 1588,
    height: 2246,
    show: false,
    backgroundColor: '#090f29',
    webPreferences: { offscreen: true, sandbox: false }
  });
  try {
    await win.loadFile(path.join(__dirname, 'poster.html'));
    await win.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
    await new Promise(resolve => setTimeout(resolve, 450));
    await win.webContents.setZoomFactor(2);
    await new Promise(resolve => setTimeout(resolve, 150));
    const image = await win.webContents.capturePage({ x: 0, y: 0, width: 1588, height: 2246 });
    await fs.writeFile(pngPath, image.toPNG());
    await win.webContents.setZoomFactor(1);
    await new Promise(resolve => setTimeout(resolve, 150));
    const audit = await win.webContents.executeJavaScript(`(() => {
      const page = document.querySelector('.page').getBoundingClientRect();
      const rows = [...document.querySelectorAll('.row')].map((el, index) => {
        const r = el.getBoundingClientRect();
        const item = el.querySelector('.item');
        return { index: index + 1, left: r.left, right: r.right, top: r.top, bottom: r.bottom,
          itemOverflow: item.scrollWidth > item.clientWidth + 1 };
      });
      const footer = document.querySelector('footer').getBoundingClientRect();
      return { page: { width: page.width, height: page.height }, rowCount: rows.length,
        rows, itemOverflow: rows.some(row => row.itemOverflow),
        outsidePage: rows.some(row => row.left < page.left || row.right > page.right || row.bottom > page.bottom),
        footerOverlap: rows.some(row => row.bottom > footer.top) };
    })()`);
    const pdf = await win.webContents.printToPDF({
      preferCSSPageSize: true,
      printBackground: true,
      marginsType: 1,
      pageSize: 'A4',
      landscape: false
    });
    await fs.writeFile(pdfPath, pdf);
    const pngSize = image.getSize();
    console.log(JSON.stringify({ pngPath, pdfPath, pngSize, pdfBytes: pdf.length, audit }, null, 2));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    win.destroy();
    app.quit();
  }
});
