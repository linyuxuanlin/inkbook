export function converter(t, icon, zh) {
  const language = (code, name) => `<option value="${code}"${code === t('en', 'zh-CN') ? ' selected' : ''}>${name}</option>`;
  return `<section class="studio" id="drop" aria-labelledby="convert">
    <div class="controls">
      <h1 id="convert">PDF <em>${t('to', '转')}</em> EPUB</h1>
      <p class="lede">${t('Turn a text-based PDF into a book that fits your e-reader. Lines wrap to the screen, even at larger type sizes.', '把有文字层的 PDF 重排成适合墨水屏的电子书。在阅读器上放大字号，文字也会随屏幕宽度自动换行。')}</p>
      <div class="tray">
        <input id="file" type="file" accept=".pdf,application/pdf" hidden>
        <div id="start">
          <div class="pick">
            <button id="choose" class="primary" aria-describedby="limits">${icon('folder')}${t('Choose PDF','选择 PDF')}</button>
            <button id="sample" class="secondary" aria-describedby="sample-hint">${t('Try technical sample','试用技术文档示例')}${icon('arrow')}</button>
          </div>
          <p id="limits"><span>${t('Or drop a PDF here','也可将 PDF 拖到这里')} · </span>${t('Up to 100 MB and 800 pages','最大 100 MB，最多 800 页')}</p>
          <p id="sample-hint">${t('Sample PDF · 2 pages with code and a table', '示例 PDF 共两页，含代码、表格和双栏正文。')}</p>
        </div>
        <div id="chosen" hidden>
          ${icon('file')}<div><strong id="filename"></strong><small id="filesize"></small></div>
          <button class="quiet" id="replace">${t('Change','更换')}</button>
          <button class="tool" id="remove" aria-label="${t('Remove PDF','移除 PDF')}">${icon('close')}</button>
        </div>
        <details id="settings">
          <summary>${icon('sliders')}${t('Book settings','电子书设置')}<span id="setting-note"></span>${icon('down')}</summary>
          <fieldset id="options">
            <legend class="sr">${t('Book settings','电子书设置')}</legend>
            <label>${t('Book title','书名')}<input id="title" placeholder="${t('Use file name','使用文件名')}"></label>
            <label>${t('Book language','正文语言')}<select id="lang">
              ${language('en','English')}${language('zh-CN','简体中文')}${language('zh-TW','繁體中文')}
              ${language('ja','日本語')}${language('vi','Tiếng Việt')}${language('de','Deutsch')}
            </select></label>
            <label>${t('Reading order','阅读顺序')}<select id="columns">
              <option value="auto">${t('Auto-detect','自动识别')}</option>
              <option value="one">${t('One column','单栏')}</option>
              <option value="two">${t('Two columns','双栏')}</option>
            </select></label>
            <label>${t('EPUB font size','EPUB 字号')}<select id="size">
              <option value=".9">${t('Compact','小号')}</option>
              <option value="1" selected>${t('Standard','标准')}</option>
              <option value="1.15">${t('Large','大号')}</option>
            </select></label>
            <label class="check"><input type="checkbox" id="headers" checked>${t('Remove repeated headers and footers','移除重复的页眉和页脚')}</label>
            <label class="check"><input type="checkbox" id="fallback" checked>${t('Keep scanned pages as images','将扫描页保留为图片')}</label>
          </fieldset>
        </details>
        <div class="actions" hidden>
          <button class="primary" id="go" disabled>${t('Convert to EPUB','转换为 EPUB')}${icon('arrow')}</button>
          <button id="cancel" class="secondary" hidden>${t('Cancel','取消')}</button>
          <a id="download" class="primary" hidden>${icon('download')}${t('Download EPUB','下载 EPUB')}</a>
          <button class="quiet" id="reset" hidden>${t('New PDF','换一本')}</button>
        </div>
        <progress id="progress" value="0" max="1" aria-label="${t('Conversion','转换进度')}" hidden></progress>
        <p id="status" role="status" aria-live="polite"></p>
      </div>
      <p class="privacy">${icon('lock')}${t('Converted in your browser. No file uploads.', '转换在浏览器内完成，文件无需上传。')}</p>
    </div>
    <section class="reader" aria-label="${t('Reading preview','阅读预览')}">
      <div class="bar">
        <span id="demo-label">${icon('book')}${t('Layout demo','排版示意')}</span>
        <div id="formats" role="group" aria-label="${t('Example format','示例格式')}">
          <button id="pdf-view" aria-pressed="false">PDF</button>
          <button id="epub-view" aria-pressed="true">EPUB</button>
        </div>
        <strong id="preview-label" hidden>${t('Book preview','电子书预览')}</strong>
        <div class="zoom">
          <button class="tool" id="smaller" aria-label="${t('Smaller preview text','缩小预览文字')}">${icon('minus')}</button>
          <span aria-hidden="true">Aa</span>
          <button class="tool" id="larger" aria-label="${t('Larger preview text','放大预览文字')}">${icon('plus')}</button>
        </div>
      </div>
      <div id="results" hidden>
        <div id="stats"></div>
        <details id="report"><summary><span id="report-title"></span>${icon('down')}</summary><ul id="warnings"></ul></details>
      </div>
      <div id="viewport" tabindex="0" role="region" aria-label="${t('Page contents','页面内容')}">
        ${example(t)}
        <article id="preview" hidden></article>
      </div>
      <div class="page-nav">
        <button class="tool" id="prev" aria-label="${t('Previous section','上一节')}" disabled>${icon('next')}</button>
        <span id="location" aria-live="polite">${t('Section 1 of 2','第 1 节，共 2 节')}</span>
        <button class="tool" id="next" aria-label="${t('Next section','下一节')}">${icon('next')}</button>
      </div>
    </section>
  </section>`;
}

function example(t) {
  return `<article id="demo" aria-label="${t('Illustrative layout preview, separate from the technical sample PDF','排版效果示意，与技术文档示例 PDF 内容不同')}">
    <div class="running">Inkbook &nbsp; / &nbsp; ${t('Field notes','山野笔记')}<span>Vol. 01</span></div>
    <section>
      <small>${t('Chapter one','第一章')}</small>
      <h2>${t('The Shape of Light','光的形状')}</h2>
      <img src="/plate.svg" width="480" height="124" alt="">
      <div class="prose">
        <p>${t('From the shore, the first sign of morning was a thin line of silver on the ridge. The lake was still in shadow, its surface as dark and smooth as slate.', '站在岸边，最先映入眼帘的是山脊上的一线银光。湖面依然笼罩在阴影里，像一整块深色的石板，光滑而安静。')}</p>
        <p>${t('I opened my notebook and drew the line. By the time I looked up, the light had reached the pines.', '我翻开笔记本，照着那道光画了一条线。再抬起头时，阳光已经落在了松树梢上。')}</p>
        <p>${t('A pair of swallows skimmed the water. For an instant each bird had a perfect double, flying just beneath its wings.', '两只燕子掠过水面。有那么一瞬，每只燕子的翅膀下面，都有另一只一模一样的燕子在飞。')}</p>
      </div>
    </section>
    <section hidden>
      <small>${t('Chapter two','第二章')}</small>
      <h2>${t('Across the Water','湖的那一边')}</h2>
      <div class="prose">
        <p>${t('At seven we untied the boat. A light wind had come down the pass, and by the middle of the lake the reflection of the mountains had broken into scales.', '七点钟，我们解开了缆绳。一阵微风顺着山口吹下来。船到湖心，群山的倒影已经碎成了鱼鳞。')}</p>
        <p>${t('We took turns at the oars. With my back to the far shore I could see the little path we had followed down to the water, a pale thread through the trees.', '我们轮流划桨。我背对彼岸，回望清晨下山时走过的小径。隔着湖水看去，它像一根浅色的线，穿过树林。')}</p>
        <p>${t('The notebook lay open on the seat. A drop from the blade had softened the pencil mark until it looked almost like the ridge itself.', '笔记本摊在座位上。桨叶落下的一滴水洇开了铅笔的痕迹，那道线看上去倒更像远处的山脊了。')}</p>
      </div>
    </section>
  </article>`;
}
