import { mkdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const OUTPUT_DIR = path.resolve("qa-anticlone/screenshots");
const DEFAULT_HTML = path.resolve("public/prototaip-video-anticlone.html");
const TARGET_URL = process.env.TARGET_URL || pathToFileURL(DEFAULT_HTML).href;

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900, expectedFrame: { w: 306, h: 544 } },
  { name: "mobile", width: 375, height: 812, expectedFrame: { w: 288, h: 512 } }
];

const HOOKS = ["A", "B", "C"];
const SHOTS_2_TO_6 = [
  { id: 2, time: 3 },
  { id: 3, time: 9 },
  { id: 4, time: 17 },
  { id: 5, time: 26 },
  { id: 6, time: 35 }
];

async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch {
    console.error(
      "Playwright belum dipasang. Pasang di persekitaran QA berasingan (tanpa mengubah package.json SmartCost):\n" +
      "  npm --prefix /tmp/pw-runner install playwright && /tmp/pw-runner/node_modules/.bin/playwright install chromium\n" +
      "  NODE_PATH=/tmp/pw-runner/node_modules node qa-anticlone/verify-anticlone.mjs"
    );
    process.exit(2);
  }
}

async function assertNoHorizontalOverflow(page, label) {
  const result = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth
  }));
  if (result.scrollWidth > result.innerWidth + 1) {
    throw new Error(
      `[OVERFLOW] ${label}: scrollWidth (${result.scrollWidth}px) > innerWidth (${result.innerWidth}px)`
    );
  }
}

async function assertPhoneFrameRatio(page, vp, label) {
  const box = await page.locator("#frameAfter").boundingBox();
  if (!box) throw new Error(`[FRAME] ${label}: #frameAfter tidak ditemui.`);

  const wDiff = Math.abs(box.width - vp.expectedFrame.w);
  const hDiff = Math.abs(box.height - vp.expectedFrame.h);
  const ratio = box.width / box.height;
  const expectedRatio = 9 / 16;

  if (wDiff > 1.5 || hDiff > 1.5 || Math.abs(ratio - expectedRatio) > 0.01) {
    throw new Error(
      `[FRAME] ${label}: dimensi ${box.width.toFixed(1)}x${box.height.toFixed(1)} ` +
      `(dijangka ${vp.expectedFrame.w}x${vp.expectedFrame.h}, nisbah 9:16 = ${expectedRatio.toFixed(4)})`
    );
  }
}

async function assertSafeZoneGeometry(page, label) {
  const metrics = await page.evaluate(() => {
    const frame = document.getElementById("frameAfter").getBoundingClientRect();
    const safeBox = document.querySelector("#frameAfter .safe-box-outline").getBoundingClientRect();
    const canvas = document.getElementById("sceneAfter");
    return {
      widthPct: (safeBox.width / frame.width) * 100,
      heightPct: (safeBox.height / frame.height) * 100,
      topPct: ((safeBox.top - frame.top) / frame.height) * 100,
      leftPct: ((safeBox.left - frame.left) / frame.width) * 100,
      rightPct: ((frame.right - safeBox.right) / frame.width) * 100,
      bottomPct: ((frame.bottom - safeBox.bottom) / frame.height) * 100,
      canvasOverflowY: canvas.scrollHeight - canvas.clientHeight,
      canvasOverflowX: canvas.scrollWidth - canvas.clientWidth
    };
  });

  const checks = [
    ["widthPct", metrics.widthPct, 77],
    ["heightPct", metrics.heightPct, 62],
    ["topPct", metrics.topPct, 16],
    ["rightPct", metrics.rightPct, 18],
    ["bottomPct", metrics.bottomPct, 22],
    ["leftPct", metrics.leftPct, 5]
  ];

  for (const [name, actual, expected] of checks) {
    if (Math.abs(actual - expected) > 1.2) {
      throw new Error(`[SAFE_ZONE] ${label}: ${name} = ${actual.toFixed(2)}% (dijangka ~${expected}%)`);
    }
  }
  if (metrics.canvasOverflowY > 2 || metrics.canvasOverflowX > 2) {
    throw new Error(
      `[CLIP] ${label}: kandungan #sceneAfter melimpah (X:+${metrics.canvasOverflowX}px, Y:+${metrics.canvasOverflowY}px)`
    );
  }
}

async function setCalculatorValues(page, { currency, cacheRate }) {
  await page.click('.nav-tab[data-tab="calculator"]');
  await page.selectOption("#calcCurrency", currency);
  await page.fill("#calcCacheRate", String(cacheRate));
  await page.dispatchEvent("#calcCacheRate", "input");
  await page.click('.nav-tab[data-tab="simulator"]');
}

async function jumpToTime(page, timeSec) {
  await page.fill("#timelineSlider", String(timeSec));
  await page.dispatchEvent("#timelineSlider", "input");
}

async function main() {
  const { chromium } = await loadPlaywright();
  await mkdir(OUTPUT_DIR, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const errors = [];
  let shotsCaptured = 0;

  try {
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await context.newPage();

      await page.goto(TARGET_URL, { waitUntil: "load" });
      await page.waitForSelector("#frameAfter");

      // Pastikan togol Safe Zone aktif
      const safeChecked = await page.isChecked("#toggleSafeZone");
      if (!safeChecked) await page.check("#toggleSafeZone");

      // Semak overflow awal (mod split lalai)
      await assertNoHorizontalOverflow(page, `${vp.name}-split-init`);

      // Pada mudah alih, beralih ke 'Selepas Sahaja' selepas semakan split untuk tangkapan skrin jelas
      if (vp.name === "mobile") {
        await page.click('[data-compare="after"]');
        await assertNoHorizontalOverflow(page, `${vp.name}-after`);
      }

      // 1) Hook A/B/C dalam USD (0% cache)
      await setCalculatorValues(page, { currency: "USD", cacheRate: 0 });
      await jumpToTime(page, 0);
      for (const hook of HOOKS) {
        const label = `${vp.name}-hook-${hook}-usd-0cache`;
        try {
          await page.click(`[data-hook="${hook}"]`);
          await assertNoHorizontalOverflow(page, label);
          await assertPhoneFrameRatio(page, vp, label);
          await assertSafeZoneGeometry(page, label);
          await page.locator("#frameAfter").screenshot({
            path: path.join(OUTPUT_DIR, `${label}.png`)
          });
          shotsCaptured++;
        } catch (err) {
          errors.push(err.message);
        }
      }

      // 2) Hook A/B/C dalam MYR (60% cache)
      await setCalculatorValues(page, { currency: "MYR", cacheRate: 60 });
      await jumpToTime(page, 0);
      for (const hook of HOOKS) {
        const label = `${vp.name}-hook-${hook}-myr-60cache`;
        try {
          await page.click(`[data-hook="${hook}"]`);
          await assertNoHorizontalOverflow(page, label);
          await assertPhoneFrameRatio(page, vp, label);
          await assertSafeZoneGeometry(page, label);
          await page.locator("#frameAfter").screenshot({
            path: path.join(OUTPUT_DIR, `${label}.png`)
          });
          shotsCaptured++;
        } catch (err) {
          errors.push(err.message);
        }
      }

      // 3) Babak 2–6 (kembali ke USD 0% cache, Hook A)
      await setCalculatorValues(page, { currency: "USD", cacheRate: 0 });
      await page.click('[data-hook="A"]');
      for (const shot of SHOTS_2_TO_6) {
        const label = `${vp.name}-babak-${shot.id}-usd`;
        try {
          await jumpToTime(page, shot.time);
          await assertNoHorizontalOverflow(page, label);
          await assertPhoneFrameRatio(page, vp, label);
          await assertSafeZoneGeometry(page, label);
          await page.locator("#frameAfter").screenshot({
            path: path.join(OUTPUT_DIR, `${label}.png`)
          });
          shotsCaptured++;
        } catch (err) {
          errors.push(err.message);
        }
      }

      // Tangkapan skrin halaman penuh untuk semakan bar alat & responsif
      await jumpToTime(page, 0);
      await page.screenshot({
        path: path.join(OUTPUT_DIR, `${vp.name}-page-full.png`),
        fullPage: true
      });
      shotsCaptured++;

      await context.close();
    }
  } finally {
    await browser.close();
  }

  console.log(`Tangkapan skrin disimpan di ${OUTPUT_DIR}: ${shotsCaptured} fail.`);
  if (errors.length > 0) {
    console.error("RALAT QA DITEMUI:\n- " + errors.join("\n- "));
    process.exit(1);
  }
  console.log("SEMUA SEMAKAN PLAYWRIGHT LULUS (tiada overflow, nisbah 9:16 tepat, Safe Zone 77%x62%).");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
