import { chromium } from 'file:///C:/Users/sac53/.openclaw/services/openclaw-research/node_modules/playwright/index.mjs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const target = process.env.SMOKE_URL || 'http://127.0.0.1:4173';
const pdf = await PDFDocument.create();
const page = pdf.addPage([612, 792]);
const font = await pdf.embedFont(StandardFonts.Helvetica);
page.drawText('SimplePDF functional smoke test', { x: 72, y: 700, size: 18, font });
const fixture = resolve('smoke-fixture.pdf');
const downloads = resolve('smoke-downloads');
await writeFile(fixture, await pdf.save());
await mkdir(downloads, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ acceptDownloads: true });
const tab = await context.newPage();
await tab.goto(target, { waitUntil: 'networkidle' });
await tab.locator('input[type=file]').setInputFiles(fixture);
await tab.locator('select').first().selectOption('markdown');
const downloadPromise = tab.waitForEvent('download');
await tab.getByRole('button', { name: /Convert now/i }).click();
const download = await downloadPromise;
const output = resolve(downloads, download.suggestedFilename());
await download.saveAs(output);
console.log(JSON.stringify({ target, input: 'PDF', output: download.suggestedFilename(), status: 'passed' }));
await browser.close();
