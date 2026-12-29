import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { extractPdf, compose, makeEpub, MAX_PDF_BYTES, MAX_PAGES } from './core.mjs';

const $ = id => document.getElementById(id);
const zh = document.documentElement.lang === 'zh-CN';
const t = (en, cn) => zh ? cn : en;
const studio = $('drop');
const actions = studio.querySelector('.actions');
const examples = [...$('demo').querySelectorAll('section')];
let file, controller, downloadURL, book;
let section = 0;
let zoom = 0;
let loadingSample = false;

function status(message = '', error = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', error);
}

function summary() {
  $('setting-note').textContent = [$('columns'), $('size')].map(el => el.selectedOptions[0].text).join(' · ');
}

function setBusy(busy) {
  for (const id of ['choose', 'sample', 'replace', 'remove', 'options', 'file']) $(id).disabled = busy;
  $('go').disabled = busy || !file;
  $('cancel').hidden = $('progress').hidden = !controller;
  $('go').hidden = !!(book || controller);
  $('download').hidden = $('reset').hidden = !book;
  actions.hidden = !file;
}

function clearOutput() {
  if (downloadURL) URL.revokeObjectURL(downloadURL);
  book = downloadURL = null;
  $('download').removeAttribute('href');
  $('preview').replaceChildren();
  $('warnings').replaceChildren();
  $('results').hidden = $('preview-label').hidden = $('preview').hidden = true;
  $('demo-label').hidden = $('formats').hidden = $('demo').hidden = false;
  setFormat(false);
  showSection(0);
}

function select(candidate) {
  if (!candidate || controller || loadingSample) return;
  if (!/\.pdf$/i.test(candidate.name) && candidate.type !== 'application/pdf') {
    status(t('Choose a PDF file to continue.', '请选择 PDF 文件。'), true);
    return;
  }
  if (candidate.size > MAX_PDF_BYTES) {
    status(t('This file exceeds 100 MB. Split it into smaller PDFs first.', '文件超过 100 MB，请先拆分为较小的 PDF。'), true);
    return;
  }
  if (file || !$('title').value.trim()) $('title').value = candidate.name.replace(/\.pdf$/i, '');
  file = candidate;
  $('filename').textContent = file.name;
  $('filesize').textContent = file.size < 1048576
    ? Math.ceil(file.size / 1024) + ' KB' : (file.size / 1048576).toFixed(1) + ' MB';
  studio.classList.add('selected');
  $('start').hidden = true;
  $('chosen').hidden = false;
  $('settings').open = true;
  clearOutput();
  setBusy(false);
  status();
  $('settings').querySelector('summary').focus({ preventScroll: true });
}

function reset() {
  file = null;
  studio.classList.remove('selected');
  $('title').value = $('filename').textContent = '';
  $('start').hidden = false;
  $('chosen').hidden = true;
  $('settings').open = false;
  clearOutput();
  setBusy(false);
  status();
  $('choose').focus();
}

$('remove').onclick = $('reset').onclick = reset;
$('choose').onclick = $('replace').onclick = () => $('file').click();
$('file').onchange = event => {
  select(event.target.files[0]);
  event.target.value = '';
};
$('start').onclick = event => {
  if (!event.target.closest('button')) $('file').click();
};

$('sample').onclick = async () => {
  loadingSample = true;
  setBusy(true);
  status(t('Opening the sample…', '正在打开示例…'));
  try {
    const response = await fetch('/sample.pdf');
    if (!response.ok) throw new Error();
    const sample = new File([await response.blob()], 'Inkbook sample.pdf', { type: 'application/pdf' });
    loadingSample = false;
    select(sample);
  } catch {
    status(t('Could not load the sample. Try again or choose a local PDF.', '示例加载失败，请重试或选择本地 PDF。'), true);
  } finally {
    loadingSample = false;
    setBusy(false);
  }
};

studio.ondragover = event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  if (!controller && !loadingSample) studio.classList.add('drag');
};
studio.ondragleave = event => {
  if (!studio.contains(event.relatedTarget)) studio.classList.remove('drag');
};
studio.ondrop = event => {
  event.preventDefault();
  studio.classList.remove('drag');
  select(event.dataTransfer.files[0]);
};

$('options').oninput = () => {
  summary();
  if (book) {
    clearOutput();
    setBusy(false);
    status(t('Settings changed. Convert again to update the book.', '设置已更改，请重新转换。'));
  } else if (file) status();
  updateZoom();
};

function updateZoom() {
  const fixed = $('demo').classList.contains('fixed');
  $('smaller').disabled = fixed || zoom <= -2;
  $('larger').disabled = fixed || zoom >= 4;
  $('viewport').style.setProperty('--scale', (Number($('size').value) * (1.12 ** zoom)).toFixed(3));
}

function setFormat(fixed) {
  $('demo').classList.toggle('fixed', fixed);
  $('pdf-view').setAttribute('aria-pressed', fixed);
  $('epub-view').setAttribute('aria-pressed', !fixed);
  $('viewport').scrollTop = 0;
  updateZoom();
}

$('pdf-view').onclick = () => setFormat(true);
$('epub-view').onclick = () => setFormat(false);
$('smaller').onclick = () => { zoom--; updateZoom(); };
$('larger').onclick = () => { zoom++; updateZoom(); };
$('prev').onclick = () => showSection(section - 1);
$('next').onclick = () => showSection(section + 1);

function showSection(index) {
  section = index;
  const total = book?.chapters.length ?? examples.length;
  if (book) {
    const chapter = book.chapters[index];
    const title = document.createElement('h2');
    title.textContent = chapter.name;
    $('preview').replaceChildren(title, ...chapter.blocks.map(renderBlock));
  } else {
    examples.forEach((el, i) => { el.hidden = i !== index; });
  }
  $('viewport').scrollTop = 0;
  $('location').textContent = t(`Section ${index + 1} of ${total}`, `第 ${index + 1} 节，共 ${total} 节`);
  $('prev').disabled = index === 0;
  $('next').disabled = index === total - 1;
}

function renderBlock(block) {
  if (block.type === 'table') {
    const table = document.createElement('table');
    for (const row of block.rows) {
      const tr = table.insertRow();
      for (const cell of row) tr.insertCell().textContent = cell;
    }
    return table;
  }
  if (block.type === 'image') {
    const image = document.createElement('img');
    image.src = block.data;
    image.loading = 'lazy';
    image.alt = t(`Original page ${block.page}`, `原文第 ${block.page} 页`);
    return image;
  }
  const node = document.createElement(block.type === 'code' ? 'pre' : block.type === 'h' ? 'h3' : 'p');
  node.textContent = block.text;
  return node;
}

function warningText(warning) {
  if (!zh) return warning;
  const page = warning.match(/\d+/)?.[0];
  if (warning.startsWith('Two-column')) return `第 ${page} 页按双栏排列，请核对阅读顺序。`;
  if (warning.startsWith('Original page')) return `第 ${page} 页另附原页图片，供对照。`;
  if (warning.includes('no text layer')) return `第 ${page} 页没有可提取的文字。`;
  return warning;
}

function showResult(doc, bytes) {
  book = doc;
  downloadURL = URL.createObjectURL(new Blob([bytes], { type: 'application/epub+zip' }));
  $('download').href = downloadURL;
  $('download').download = doc.title.replace(/[\\/:*?"<>|]/g, '_') + '.epub';
  $('settings').open = false;
  $('results').hidden = $('preview-label').hidden = $('preview').hidden = false;
  $('demo-label').hidden = $('formats').hidden = $('demo').hidden = true;
  $('preview').lang = doc.language;
  const pages = doc.pageCount;
  const count = doc.chapters.length;
  const chars = doc.textChars.toLocaleString();
  const kb = Math.ceil(bytes.length / 1024);
  $('stats').textContent = t(
    `${pages} page${pages === 1 ? '' : 's'} · ${count} section${count === 1 ? '' : 's'} · ${chars} characters · ${kb} KB`,
    `${pages} 页 · ${count} 节 · ${chars} 字符 · ${kb} KB`
  );
  const notes = doc.warnings.map(warningText);
  if (doc.warnings.some(w => w.includes('no text layer'))) {
    notes.push($('fallback').checked
      ? t('Scanned pages are images. Their text cannot resize.', '扫描页以图片保留，无法调整文字大小。')
      : t('Scanned pages were omitted. Enable image preservation or run OCR first.', '扫描页未保留，请开启图片保留选项或先做文字识别。'));
  }
  $('report-title').textContent = notes.length
    ? t(`Review notes (${notes.length})`, `需要核对（${notes.length}）`)
    : t('No automatic warnings', '未发现自动检测警告');
  $('report').open = false;
  $('warnings').replaceChildren(...(notes.length ? notes : [t('Check the reading order against the PDF.', '请对照原文核对阅读顺序。')]).map(note => {
    const li = document.createElement('li');
    li.textContent = note;
    return li;
  }));
  setFormat(false);
  showSection(0);
  status(t('EPUB ready. Review the preview before downloading.', 'EPUB 已生成，下载前请核对预览。'));
}

async function renderPage(page) {
  const original = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(2, 1000 / original.width, 4096 / original.height) });
  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
  return canvas.toDataURL('image/jpeg', .85);
}

$('cancel').onclick = () => controller?.abort();
$('go').onclick = async () => {
  if (!file || controller) return;
  controller = new AbortController();
  const { signal } = controller;
  setBusy(true);
  $('cancel').focus({ preventScroll: true });
  $('progress').removeAttribute('value');
  status(t('Reading PDF…', '正在读取 PDF…'));
  let task;
  try {
    const [pdfjs, buffer] = await Promise.all([import('pdfjs-dist'), file.arrayBuffer()]);
    signal.throwIfAborted();
    pdfjs.GlobalWorkerOptions.workerSrc = worker;
    const data = new Uint8Array(buffer);
    task = pdfjs.getDocument({
      data, isEvalSupported: false, cMapUrl: '/pdf-resources/cmaps/', cMapPacked: true,
      standardFontDataUrl: '/pdf-resources/standard_fonts/', wasmUrl: '/pdf-resources/wasm/',
    });
    const pdf = await task.promise;
    if (pdf.numPages > MAX_PAGES) {
      status(t('More than 800 pages. Split the PDF before converting.', '超过 800 页，请拆分 PDF 后再转换。'), true);
      return;
    }
    const pages = await extractPdf(pdf, {
      columns: $('columns').value, imageFallback: $('fallback').checked, signal, renderPage,
      progress(n, total) {
        $('progress').max = total;
        $('progress').value = n;
        status(t(`Reading page ${n} of ${total}…`, `正在读取第 ${n} 页，共 ${total} 页…`));
      },
    });
    signal.throwIfAborted();
    const doc = compose(pages, {
      title: $('title').value.trim() || file.name.replace(/\.pdf$/i, '') || t('Untitled','未命名'),
      language: $('lang').value, stripHeaders: $('headers').checked,
    });
    if (!doc.textChars && !pages.some(p => p.image)) {
      status(t('No text found. Keep scanned pages as images or run offline OCR first.', '未找到文字。请保留扫描页图片，或先在本地进行文字识别。'), true);
      return;
    }
    status(t('Building EPUB…', '正在生成 EPUB…'));
    const bytes = await makeEpub(doc, { fontSize: Number($('size').value) });
    signal.throwIfAborted();
    showResult(doc, bytes);
  } catch (error) {
    if (signal.aborted) status(t('Conversion cancelled. You can try again.', '转换已取消，可以重新开始。'));
    else if (error.name === 'PasswordException') status(t('This PDF requires a password. Choose an unlocked copy.', '文件受密码保护，请选择已解锁的副本。'), true);
    else if (error.name === 'InvalidPDFException') status(t('This PDF could not be read. Check the file and try another copy.', '无法读取此 PDF，请检查文件或更换副本。'), true);
    else status(t('Conversion failed. Try a smaller PDF or another copy.', '转换失败，请尝试较小的 PDF 或其他副本。'), true);
  } finally {
    controller = null;
    setBusy(false);
    $(book ? 'download' : 'go').focus({ preventScroll: true });
    await task?.destroy();
  }
};

summary();
updateZoom();
