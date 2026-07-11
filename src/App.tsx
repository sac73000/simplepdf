import { useCallback, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronDown, FileCheck2, FileSpreadsheet, FileText, FileType2, GitBranch, Layers3, LockKeyhole, Moon, PenLine, ScanText, ShieldCheck, Sparkles, Sun, UploadCloud, WandSparkles, X } from 'lucide-react';
import { convertOffice, convertPdf, editPdf, type OutputKind, type PdfAction } from './lib/documents';
import './App.css';

type Mode = 'convert' | 'pdf-tools';
const officeExt = ['docx', 'xlsx', 'pptx'];
const formatBytes = (n: number) => n < 1e6 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1e6).toFixed(1)} MB`;

export default function App() {
  const [dark, setDark] = useState(true);
  const [mode, setMode] = useState<Mode>('convert');
  const [files, setFiles] = useState<File[]>([]);
  const [output, setOutput] = useState<OutputKind>('pdf');
  const [ocr, setOcr] = useState(true);
  const [action, setAction] = useState<PdfAction>('merge');
  const [editValue, setEditValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('Ready on your device');
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const primary = files[0];
  const isPdf = primary?.name.toLowerCase().endsWith('.pdf');
  const allowedOutputs = useMemo<OutputKind[]>(() => isPdf ? ['docx', 'xlsx', 'markdown', 'searchable-pdf'] : ['pdf', 'markdown'], [isPdf]);
  const addFiles = useCallback((incoming: FileList | File[]) => {
    const list = [...incoming].filter((f) => /\.(pdf|docx|xlsx|pptx)$/i.test(f.name));
    if (!list.length) { setError('Choose PDF, DOCX, XLSX, or PPTX files.'); return; }
    setError(''); setFiles(mode === 'pdf-tools' ? list.filter((f) => f.name.toLowerCase().endsWith('.pdf')) : [list[0]]);
    const pdf = list[0].name.toLowerCase().endsWith('.pdf'); setOutput(pdf ? 'docx' : 'pdf');
  }, [mode]);

  async function run() {
    if (!files.length) return;
    setBusy(true); setError(''); setProgress(3); setStatus('Opening file locally…');
    try {
      if (mode === 'pdf-tools') await editPdf(files, action, editValue);
      else if (isPdf) await convertPdf(primary, output as Exclude<OutputKind, 'pdf'>, ocr, (n, s) => { setProgress(n); setStatus(s); });
      else if (officeExt.includes(primary.name.split('.').pop()?.toLowerCase() || '')) await convertOffice(primary, output as 'pdf' | 'markdown');
      setProgress(100); setStatus('Done — download created locally');
    } catch (e) { setError(e instanceof Error ? e.message : 'Conversion failed.'); setStatus('Could not complete this file'); }
    finally { setBusy(false); }
  }

  return <div className={dark ? 'app dark' : 'app'}>
    <header>
      <a className="brand" href="#"><span className="brand-mark"><FileText size={22}/></span><span>simple<span>PDF</span></span></a>
      <nav><a href="#workspace">Tools</a><a href="#privacy">Privacy</a><a href="#features">Features</a></nav>
      <div className="header-actions"><button className="icon-button" onClick={() => setDark(!dark)} aria-label="Toggle theme">{dark ? <Sun/> : <Moon/>}</button><a className="github" href="https://github.com/sac73000" target="_blank"><GitBranch size={17}/> GitHub</a></div>
    </header>

    <main>
      <section className="hero">
        <div className="eyebrow"><ShieldCheck size={15}/> Private by design · 100% browser-based</div>
        <h1>Documents in.<br/><span>Exactly what you need</span> out.</h1>
        <p>Convert, OCR, and edit Office and PDF files without uploading a single byte. Fast, polished, and completely private.</p>
        <div className="hero-pills"><span><Check/> No uploads</span><span><Check/> No account</span><span><Check/> Works offline</span></div>
      </section>

      <section className="workspace" id="workspace">
        <div className="mode-tabs">
          <button className={mode === 'convert' ? 'active' : ''} onClick={() => { setMode('convert'); setFiles([]); }}><WandSparkles/> Convert & OCR</button>
          <button className={mode === 'pdf-tools' ? 'active' : ''} onClick={() => { setMode('pdf-tools'); setFiles([]); }}><PenLine/> PDF tools</button>
        </div>
        <div className="tool-card">
          <div className="drop-zone" onClick={() => input.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}>
            <input ref={input} type="file" hidden multiple={mode === 'pdf-tools'} accept={mode === 'pdf-tools' ? '.pdf' : '.pdf,.docx,.xlsx,.pptx'} onChange={(e) => e.target.files && addFiles(e.target.files)}/>
            {!files.length ? <>
              <div className="upload-orbit"><UploadCloud size={32}/><i/><i/></div>
              <h2>Drop your {mode === 'pdf-tools' ? 'PDF files' : 'document'} here</h2>
              <p>or click to browse from your computer</p>
              <div className="file-types"><span><FileText/> PDF</span>{mode === 'convert' && <><span><FileType2/> DOCX</span><span><FileSpreadsheet/> XLSX</span><span><Layers3/> PPTX</span></>}</div>
            </> : <div className="selected-files">
              {files.map((file) => <div className="file-row" key={`${file.name}-${file.size}`}><span className="file-icon"><FileCheck2/></span><div><strong>{file.name}</strong><small>{formatBytes(file.size)} · stays on this device</small></div><button onClick={(e) => { e.stopPropagation(); setFiles(files.filter((f) => f !== file)); }}><X/></button></div>)}
              <span className="add-more">Click or drop to {mode === 'pdf-tools' ? 'add more PDFs' : 'replace file'}</span>
            </div>}
          </div>

          {files.length > 0 && <div className="controls">
            {mode === 'convert' ? <>
              <label><span>Convert to</span><div className="select-wrap"><select value={output} onChange={(e) => setOutput(e.target.value as OutputKind)}>{allowedOutputs.map((x) => <option value={x} key={x}>{x === 'searchable-pdf' ? 'Searchable PDF' : x.toUpperCase()}</option>)}</select><ChevronDown/></div></label>
              {isPdf && <label className="toggle-row"><div><ScanText/><span><strong>Smart OCR</strong><small>Use OCR when text is scanned</small></span></div><input type="checkbox" checked={ocr} onChange={(e) => setOcr(e.target.checked)}/><i/></label>}
            </> : <>
              <label><span>PDF action</span><div className="select-wrap"><select value={action} onChange={(e) => setAction(e.target.value as PdfAction)}><option value="merge">Merge files</option><option value="split">Split every page</option><option value="rotate">Rotate pages 90°</option><option value="delete">Delete pages</option><option value="watermark">Add watermark</option><option value="page-numbers">Add page numbers</option></select><ChevronDown/></div></label>
              {(action === 'delete' || action === 'watermark') && <label><span>{action === 'delete' ? 'Pages (example: 2,4,5)' : 'Watermark text'}</span><input className="text-input" value={editValue} onChange={(e) => setEditValue(e.target.value)} placeholder={action === 'delete' ? '2,4,5' : 'CONFIDENTIAL'}/></label>}
            </>}
            <button className="run-button" disabled={busy} onClick={run}>{busy ? <><span className="spinner"/> Working locally…</> : <>{mode === 'convert' ? 'Convert now' : 'Apply PDF tool'} <ArrowRight/></>}</button>
            {(busy || progress === 100) && <div className="progress"><div style={{ width: `${progress}%` }}/><span>{status}</span></div>}
            {error && <div className="error">{error}</div>}
          </div>}
        </div>
        <div className="local-note"><LockKeyhole/><div><strong>Your file never leaves this browser.</strong><span>Processing happens locally using WebAssembly and JavaScript. Closing this tab clears the working memory.</span></div></div>
      </section>

      <section className="features" id="features">
        <div><span className="feature-icon violet"><WandSparkles/></span><h3>Convert anything</h3><p>Office to PDF or Markdown. PDF to editable Word, Excel, or clean Markdown.</p></div>
        <div><span className="feature-icon blue"><ScanText/></span><h3>OCR built in</h3><p>Turn scanned documents into searchable, editable content without an upload.</p></div>
        <div><span className="feature-icon green"><Layers3/></span><h3>Powerful PDF tools</h3><p>Merge, split, rotate, remove pages, watermark, and number PDFs in seconds.</p></div>
      </section>

      <section className="privacy" id="privacy"><div><Sparkles/><span>Privacy isn't a setting.</span> It's the architecture.</div><p>SimplePDF has no document server and no file database. The app code is delivered to your browser; your documents stay with you.</p></section>
    </main>
    <footer><a className="brand" href="#"><span className="brand-mark"><FileText size={18}/></span><span>simple<span>PDF</span></span></a><p>Built for useful work, not data collection.</p><span>Local-first · Open source</span></footer>
  </div>;
}
