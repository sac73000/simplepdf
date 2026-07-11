import mammoth from 'mammoth';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PDFDocument, degrees, rgb, StandardFonts } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { createWorker } from 'tesseract.js';
import { Document, Packer, Paragraph, TextRun } from 'docx';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;

export type OutputKind = 'pdf' | 'markdown' | 'docx' | 'xlsx' | 'searchable-pdf';
export type PdfAction = 'merge' | 'split' | 'rotate' | 'delete' | 'watermark' | 'page-numbers';

const cleanName = (name: string) => name.replace(/\.[^.]+$/, '');
const blob = (bytes: BlobPart | Uint8Array<ArrayBufferLike>, type: string) => {
  const part: BlobPart = bytes instanceof Uint8Array ? bytes.slice().buffer as ArrayBuffer : bytes;
  return new Blob([part], { type });
};

function download(data: Blob, filename: string) {
  const url = URL.createObjectURL(data);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function htmlToMarkdown(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach((el) => {
    const level = Number(el.tagName.slice(1));
    el.replaceWith(`${'#'.repeat(level)} ${el.textContent}\n\n`);
  });
  doc.querySelectorAll('li').forEach((el) => el.replaceWith(`- ${el.textContent}\n`));
  doc.querySelectorAll('p').forEach((el) => el.replaceWith(`${el.textContent}\n\n`));
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

async function pptxText(file: File) {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const slides = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
    .sort((a, b) => Number(a.match(/\d+/)?.[0]) - Number(b.match(/\d+/)?.[0]));
  const chunks: string[] = [];
  for (let i = 0; i < slides.length; i++) {
    const xml = await zip.file(slides[i])!.async('text');
    const parsed = new DOMParser().parseFromString(xml, 'text/xml');
    const text = [...parsed.getElementsByTagName('a:t')].map((n) => n.textContent || '').join('\n');
    chunks.push(`# Slide ${i + 1}\n\n${text}`);
  }
  return chunks.join('\n\n---\n\n');
}

async function officeText(file: File) {
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext === 'docx') {
    const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
    return htmlToMarkdown(result.value);
  }
  if (ext === 'xlsx' || ext === 'xls') {
    if (ext === 'xls') throw new Error('Legacy XLS is not supported securely. Save it as XLSX first.');
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await file.arrayBuffer());
    const sections: string[] = [];
    book.eachSheet((sheet) => {
      const rows: string[] = [];
      sheet.eachRow({ includeEmpty: true }, (row) => {
        const values = Array.isArray(row.values) ? row.values.slice(1) : [];
        rows.push(values.map((v) => JSON.stringify(v ?? '')).join(','));
      });
      sections.push(`# ${sheet.name}\n\n\`\`\`csv\n${rows.join('\n')}\n\`\`\``);
    });
    return sections.join('\n\n');
  }
  if (ext === 'pptx') return pptxText(file);
  throw new Error('Unsupported Office file. Use DOCX, XLSX, XLS, or PPTX.');
}

function textToPdf(text: string, title: string) {
  const pdf = new jsPDF({ unit: 'pt', format: 'letter' });
  pdf.setProperties({ title });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  pdf.text(title, 48, 54);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10.5);
  const lines = pdf.splitTextToSize(text.replace(/[#*_`]/g, ''), 516);
  let y = 78;
  for (const line of lines) {
    if (y > 740) { pdf.addPage(); y = 54; }
    pdf.text(line, 48, y);
    y += 14;
  }
  return pdf.output('blob');
}

async function spreadsheetToPdf(file: File) {
  if (file.name.toLowerCase().endsWith('.xls')) throw new Error('Legacy XLS is not supported securely. Save it as XLSX first.');
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await file.arrayBuffer());
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt' });
  book.worksheets.forEach((sheet, index) => {
    if (index) pdf.addPage();
    pdf.setFontSize(16); pdf.text(sheet.name, 36, 36);
    const rows: string[][] = [];
    sheet.eachRow({ includeEmpty: true }, (row) => {
      const values = Array.isArray(row.values) ? row.values.slice(1) : [];
      rows.push(values.map((v) => typeof v === 'object' ? JSON.stringify(v) : String(v ?? '')));
    });
    autoTable(pdf, { startY: 50, body: rows, styles: { fontSize: 8, overflow: 'linebreak' }, theme: 'grid' });
  });
  return pdf.output('blob');
}

async function renderPdfPages(file: File, scale = 1.7) {
  const source = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data: source }).promise;
  const canvases: HTMLCanvasElement[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width; canvas.height = viewport.height;
    await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise;
    canvases.push(canvas);
  }
  return canvases;
}

async function extractPdfText(file: File, ocr: boolean, progress: (n: number, s: string) => void) {
  const source = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data: source }).promise;
  let text = '';
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items.map((item) => ('str' in item ? item.str : '')).join(' ').trim();
    text += `\n\n## Page ${i}\n\n${pageText}`;
  }
  if (ocr && text.replace(/[#\s\d]/g, '').length < 80) {
    progress(10, 'Loading OCR engine locally…');
    const worker = await createWorker('eng', 1, { logger: (m) => m.progress && progress(10 + m.progress * 80, `OCR: ${m.status}`) });
    const canvases = await renderPdfPages(file, 2);
    text = '';
    for (let i = 0; i < canvases.length; i++) {
      const result = await worker.recognize(canvases[i]);
      text += `\n\n## Page ${i + 1}\n\n${result.data.text.trim()}`;
    }
    await worker.terminate();
  }
  return text.trim();
}

export async function convertOffice(file: File, output: 'pdf' | 'markdown') {
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (output === 'pdf' && (ext === 'xlsx' || ext === 'xls')) {
    download(await spreadsheetToPdf(file), `${cleanName(file.name)}.pdf`);
    return;
  }
  const text = await officeText(file);
  if (output === 'markdown') download(blob(text, 'text/markdown;charset=utf-8'), `${cleanName(file.name)}.md`);
  else download(textToPdf(text, cleanName(file.name)), `${cleanName(file.name)}.pdf`);
}

export async function convertPdf(file: File, output: Exclude<OutputKind, 'pdf'>, ocr: boolean, progress: (n: number, s: string) => void) {
  const text = await extractPdfText(file, ocr, progress);
  progress(92, 'Building your download…');
  if (output === 'markdown') download(blob(text, 'text/markdown;charset=utf-8'), `${cleanName(file.name)}.md`);
  if (output === 'docx') {
    const paragraphs = text.split('\n').filter(Boolean).map((line) => new Paragraph({ children: [new TextRun({ text: line.replace(/^#+\s*/, ''), bold: line.startsWith('#') })] }));
    download(await Packer.toBlob(new Document({ sections: [{ children: paragraphs }] })), `${cleanName(file.name)}.docx`);
  }
  if (output === 'xlsx') {
    const rows = text.split('\n').filter(Boolean).map((line) => [line]);
    const book = new ExcelJS.Workbook(); const sheet = book.addWorksheet('Extracted'); rows.forEach((row) => sheet.addRow(row));
    download(blob(await book.xlsx.writeBuffer(), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), `${cleanName(file.name)}.xlsx`);
  }
  if (output === 'searchable-pdf') download(textToPdf(text, `${cleanName(file.name)} — searchable`), `${cleanName(file.name)}-searchable.pdf`);
}

export async function editPdf(files: File[], action: PdfAction, value?: string) {
  if (action === 'merge') {
    const out = await PDFDocument.create();
    for (const file of files) {
      const src = await PDFDocument.load(await file.arrayBuffer());
      const pages = await out.copyPages(src, src.getPageIndices()); pages.forEach((p) => out.addPage(p));
    }
    download(blob(await out.save(), 'application/pdf'), 'simplepdf-merged.pdf'); return;
  }
  const source = await PDFDocument.load(await files[0].arrayBuffer());
  if (action === 'split') {
    for (let i = 0; i < source.getPageCount(); i++) {
      const out = await PDFDocument.create(); const [page] = await out.copyPages(source, [i]); out.addPage(page);
      download(blob(await out.save(), 'application/pdf'), `${cleanName(files[0].name)}-page-${i + 1}.pdf`);
    }
    return;
  }
  const pages = source.getPages();
  if (action === 'rotate') pages.forEach((p) => p.setRotation(degrees((p.getRotation().angle + 90) % 360)));
  if (action === 'delete') {
    const indexes = new Set((value || '').split(',').map((n) => Number(n.trim()) - 1).filter((n) => n >= 0));
    [...indexes].sort((a, b) => b - a).forEach((i) => i < source.getPageCount() && source.removePage(i));
  }
  if (action === 'watermark' || action === 'page-numbers') {
    const font = await source.embedFont(StandardFonts.Helvetica);
    pages.forEach((page, i) => {
      const { width } = page.getSize(); const label = action === 'watermark' ? (value || 'CONFIDENTIAL') : `${i + 1} / ${pages.length}`;
      page.drawText(label, { x: action === 'watermark' ? width / 2 - 60 : width / 2 - 15, y: action === 'watermark' ? 30 : 18, size: action === 'watermark' ? 13 : 9, font, color: rgb(.34, .28, .88), opacity: .7 });
    });
  }
  download(blob(await source.save(), 'application/pdf'), `${cleanName(files[0].name)}-edited.pdf`);
}
