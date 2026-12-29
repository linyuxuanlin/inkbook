# Inkbook / Reflow

An open-source, local-first converter that turns text-based PDFs into reflowable EPUB 3 for small e-ink readers, particularly technical documents. [Open the web converter](https://inkbook.wiki-power.com/) · [Guide](https://inkbook.wiki-power.com/guide.html) · [Quality notes](https://inkbook.wiki-power.com/quality.html)

## Features

- Embedded PDF text extraction in browser or local Node CLI; no document upload.
- Heuristic paragraph reflow, detected chapters and EPUB navigation.
- Automatic or explicit column order, monospace/programming patterns, aligned simple tables.
- Image-only page preservation (web), optional offline OCR preprocessing.
- Local MCP tool for agents; no hosted conversion or credentials.

## Quick start

Node.js 22 or newer:

```sh
npm install -g github:linyuxuanlin/inkbook
inkbook original.pdf readable.epub --lang en --columns auto
```

The CLI refuses to overwrite outputs and emits a conversion report. For scanned documents, separately install OCRmyPDF and Tesseract language packs:

```sh
ocrmypdf --skip-text -l eng scan.pdf searchable.pdf
inkbook searchable.pdf readable.epub --lang en
```

## Agent integration

Clone and install dependencies; run `node bin/mcp.mjs` as a local stdio MCP server. Tool `convert_pdf_to_epub` accepts absolute local `input` and `output`; optional `title`, `lang`, `columns` (auto/one/two). Only invoke on user-authorized files, return warnings and verify the generated EPUB.

## Development

```sh
npm ci
npm test
npm run dev
npm run build
```

Static output: `dist/`. The sample PDF is original synthetic content made for this project. No commercial book or private documents are included.

## Limitations and privacy

PDFs do not encode logical reading order reliably. Inspect output before use. Complex formulas, wide or merged-cell tables, vertical scripts, mixed layouts and illustrations may not transfer accurately; no equation OCR. Scanned images themselves are not reflowable. Text-page illustrations are not retained. Browser only processes selected files locally; no analytics or remote document endpoint. Read [quality notes](https://inkbook.wiki-power.com/quality.html).

MIT licensed. Please only convert documents you have permission to use.
