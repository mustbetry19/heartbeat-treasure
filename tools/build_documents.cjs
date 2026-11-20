// Optional documentation build: npm install --no-save playwright; npx playwright install chromium
const { chromium } = require('playwright');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '../docs');
(async () => {
  const browser = await chromium.launch({headless:true, args:['--no-sandbox']});
  for (const [source, output] of [
    ['game-guide.html', '遊戲說明書.pdf'],
    ['experiment-integration.html', '實驗二與實驗三整合說明.pdf'],
  ]) {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(path.join(root, source)).href, {waitUntil:'networkidle'});
    await page.emulateMedia({media:'print'});
    await page.evaluate(() => document.fonts.ready);
    await page.pdf({path:path.join(root, output), format:'A4', printBackground:true, preferCSSPageSize:true});
    await page.close();
    console.log('Generated', output);
  }
  await browser.close();
})().catch(error => {console.error(error); process.exit(1);});
