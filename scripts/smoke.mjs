import { chromium } from 'file:///C:/Users/sac53/.openclaw/services/openclaw-research/node_modules/playwright/index.mjs';

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const errors = [];
const target = process.env.SMOKE_URL || 'http://127.0.0.1:4173';
page.on('pageerror', (error) => errors.push(error.message));
await page.goto(target, { waitUntil: 'networkidle' });
await page.getByRole('heading', { name: /Documents in/i }).waitFor();
await page.screenshot({ path: 'simplepdf-smoke.png', fullPage: true });
await page.setViewportSize({ width: 390, height: 844 });
await page.reload({ waitUntil: 'networkidle' });
await page.getByText(/Drop your document here/i).waitFor();
await page.screenshot({ path: 'simplepdf-mobile-smoke.png', fullPage: true });
console.log(JSON.stringify({ target, title: await page.title(), errors, desktop: 'simplepdf-smoke.png', mobile: 'simplepdf-mobile-smoke.png' }));
await browser.close();
