# Inkbook / Reflow

Inkbook turns text PDFs into reflowable EPUB 3 books for small e-ink readers. It infers paragraphs, chapter navigation, columns, code blocks and simple tables. [Web converter](https://inkbook.wiki-power.com/) · [Guide](https://inkbook.wiki-power.com/guide) · [Quality notes](https://inkbook.wiki-power.com/quality) · [Tool description](https://inkbook.wiki-power.com/ai-tool.json)

## Install the local tools

Use Node.js 22.13 or newer with npm. From the root of the [source checkout](https://github.com/linyuxuanlin/inkbook), run these commands in a POSIX shell. Keep the installed directory in place. The PATH setting applies to this shell.

```sh
npm pack
npm install --prefix ./inkbook-tools ./inkbook-reflow-0.2.0.tgz
export PATH="$PWD/inkbook-tools/node_modules/.bin:$PATH"
inkbook --help
```

Installation needs the dependencies in your npm cache or access to their registry. Conversion runs offline without an account, API key, telemetry or upload. Use only local files you have permission to convert.

## Convert one PDF

```sh
inkbook paper.pdf paper.epub --title "Field Notes" --lang en --columns auto
```

Each PDF can be up to **100 MB (104857600 bytes) and 800 pages**. CLI and MCP need extractable text. A document with no readable text fails without producing a book. In mixed PDFs, pages without text get placeholders and warnings. Only the browser can keep scanned pages as fixed images. For adjustable text, install OCRmyPDF separately with the appropriate Tesseract language pack and run offline OCR first.

```sh
ocrmypdf --skip-text -l eng scan.pdf searchable.pdf
inkbook searchable.pdf readable.epub
```

## Convert a batch

Save this UTF-8 JSON as `jobs.json` beside the authorized PDFs. Each job requires `input` and `output`. Optional fields are `title` (defaults to the input stem), `lang` (defaults to `en`) and `columns` (`auto`, `one` or `two`).

```json
{
  "jobs": [
    {"input": "paper.pdf", "output": "field.epub", "columns": "two"},
    {"input": "notes.pdf", "output": "notes.epub", "lang": "zh-CN"}
  ]
}
```

```sh
inkbook batch jobs.json
```

- List 1 to 25 jobs in at most 256 KiB. Relative paths start at the manifest directory. Inkbook never searches folders. Use regular local files, existing directories and new, distinct .epub names. Avoid links, network paths and wildcards.
- Jobs run in order, one at a time, with a 120-second conversion limit per PDF. Inkbook stages the book privately in its destination directory and uses a hard link to publish it without overwriting. Choose a local filesystem that supports hard links.
- Stdout contains one JSON object. Exit **0** means all succeeded. Exit **1** means at least one job failed. Read `total`, `succeeded`, `failed` and the ordered `results`. Exit **2** means a manifest or argument error with a top-level `error` and no jobs started.
- Results include a zero-based `index`, `input`, `output` and `status`. A `success` gives the absolute output path, `pages`, `chapters`, `textChars`, `warnings`, `inputSha256` and `outputSha256`. An `error` gives the requested paths and an error code and message. All jobs sharing an output name, including case variants, fail. Fix and resubmit just the failed jobs. Earlier successes remain intact.

## Local stdio MCP

Run `inkbook mcp-config` to print a client configuration with absolute paths for this installation. Paste it into a client that supports `mcpServers`. If the client inherits the PATH above, this portable configuration also works.

```json
{"mcpServers":{"inkbook":{"command":"inkbook-mcp","args":[]}}}
```

Call `convert_pdf_to_epub` with a single job or `convert_pdf_to_epub_batch` with the following arguments. Replace the example paths with authorized absolute paths. Use only the listed fields.

```json
{
  "jobs": [
    {"input": "/books/paper.pdf", "output": "/books/field.epub", "columns": "two"},
    {"input": "/books/notes.pdf", "output": "/books/notes.epub", "lang": "zh-CN"}
  ]
}
```

Both tools return JSON as text and structured content. On any failed job, `isError` is true. Read all results before retrying. Keep paths, hashes and reports private. Check what your client shares with its model provider. No hosted conversion endpoint is provided.

## Development

```sh
npm ci
npm test
npm run test:pack
npm run build
npm run dev
```

The pack test uses the npm cache offline to install a temporary tarball and exercise both executables. Static output goes to `dist/`. The included sample PDF is synthetic.

## Limitations

Check reading order, text accuracy, tables and code before use. Complex formulas, merged cells, vertical scripts and mixed layouts may transfer poorly. Inkbook omits illustrations on ordinary text pages and does no equation OCR. [Review the limitations](https://inkbook.wiki-power.com/quality).

MIT licensed.
