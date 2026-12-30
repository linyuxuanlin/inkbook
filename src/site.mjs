// Shared markup is rendered into each HTML file at build time, including localized text.
import pkg from '../package.json' with {type: 'json'};
import { converter } from './workspace.mjs';

const root = 'https://inkbook.wiki-power.com';
const source = 'https://github.com/linyuxuanlin/inkbook';
const pages = {
  index: ['PDF to EPUB for e-readers | Inkbook', 'Convert a text-based PDF to reflowable EPUB 3 for a six-inch e-ink screen. Review chapters, code and tables in your browser. Free, open source, no PDF uploads.'],
  zh: ['PDF 转 EPUB 电子书，适合小屏墨水屏阅读 | Inkbook', '在浏览器本地把有文字层的 PDF 重排为 EPUB 3 电子书。可调整字号、指定双栏阅读顺序，预览章节、代码和简单表格。免费开源，文件无需上传。'],
  guide: ['How to convert PDF to EPUB for e-ink | Inkbook guide', 'Choose settings, check reading order and transfer an EPUB to your reader. Includes local batch conversion, CLI and MCP examples, and offline OCR.'],
  quality: ['PDF reflow tests and limitations | Inkbook quality notes', 'Check how Inkbook handles two-column pages, tables, code, equations and scans. Reproduce the sample conversion and understand the limits of the tests.'],
};

function icon(id) {
  return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><use href="/tools.svg#${id}"/></svg>`;
}

export function renderPage(html, { filename }) {
  const page = filename.split('/').pop().replace('.html', '');
  const zh = page === 'zh';
  const home = page === 'index' || zh;
  const t = (en, cn) => zh ? cn : en;
  const [title, description] = pages[page];
  const url = root + '/' + (page === 'index' ? '' : page);
  const schema = {
    '@context': 'https://schema.org',
    '@type': home ? 'SoftwareApplication' : 'TechArticle',
    name: home ? 'Inkbook' : title, description, url, inLanguage: t('en', 'zh-CN'),
    ...(home ? {
      applicationCategory: 'UtilitiesApplication', operatingSystem: 'Web browser',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      isAccessibleForFree: true, softwareVersion: pkg.version, license: source + '/blob/main/LICENSE',
    } : { headline: title, about: { '@type': 'SoftwareApplication', name: 'Inkbook', url: root + '/' } }),
  };
  const head = `<title>${title}</title>
  <meta name="description" content="${description}">
  <link rel="canonical" href="${url}">
  ${home ? `<link rel="alternate" hreflang="en" href="${root}/">
  <link rel="alternate" hreflang="zh-CN" href="${root}/zh">
  <link rel="alternate" hreflang="x-default" href="${root}/">` : ''}
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:url" content="${url}">
  <meta property="og:type" content="${home ? 'website' : 'article'}">
  <meta property="og:site_name" content="Inkbook">
  <meta name="theme-color" content="#faf8f5">
  <link rel="icon" type="image/svg+xml" href="/icon.svg">
  <link rel="stylesheet" href="/src/style.css">
  <script type="application/ld+json">${JSON.stringify(schema)}</script>`;
  const current = active => active ? ' aria-current="page"' : '';
  const header = `<a class="skip" href="#main">${t('Skip to content','跳到正文')}</a>
  <header class="mast">
    <div class="wrap">
      <a class="brand" href="${t('/', '/zh')}"><img src="/icon.svg" alt="" width="31" height="31">Inkbook</a>
      <nav aria-label="${t('Main','主导航')}">
        <a class="home-link" href="${t('/', '/zh')}"${current(home)}>${t('Converter','转换器')}</a>
        <a href="/guide"${current(page === 'guide')}>${t('Guide','指南')}</a>
        <a href="/quality"${current(page === 'quality')}><span>${t('Quality<span class="nav-extra"> notes</span>','质量说明')}</span></a>
      </nav>
      <div class="utilities">
        <a class="locale" href="${t('/zh','/')}" lang="${t('zh-CN','en')}">${icon('language')}${t('中文','English')}</a>
        <a class="repo" href="${source}">GitHub ${icon('external')}</a>
      </div>
    </div>
  </header>`;
  const footer = `<footer class="foot wrap">
    <span><img src="/icon.svg" width="21" height="21" alt="">Inkbook <span>MIT</span></span>
    <a href="${source}">GitHub</a>
    <a href="${source}/releases">${t('CLI &amp; MCP releases','CLI 与 MCP 发布页')}</a>
    <a href="/llms.txt">llms.txt</a>
    <a href="/ai-tool.json">${t('Tool specification','工具说明')}</a>
  </footer>`;
  return html.replace('<!--head-->', head)
    .replace('<!--header-->', header)
    .replace('<!--workspace-->', () => converter(t, icon, zh))
    .replace('<!--footer-->', footer);
}
