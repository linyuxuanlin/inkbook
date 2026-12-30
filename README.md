# Inkbook / Reflow

Inkbook turns text PDFs into reflowable EPUB 3 books for small e-ink readers. It infers paragraphs, chapter navigation, columns, code blocks and simple tables. [Web converter](https://inkbook.wiki-power.com/) · [Guide](https://inkbook.wiki-power.com/guide) · [Quality notes](https://inkbook.wiki-power.com/quality) · [Tool description](https://inkbook.wiki-power.com/ai-tool.json)

## Install the local tools

The CLI and stdio MCP server come in one package. Use **Node.js 22.13 or newer**, npm and a POSIX shell. Inkbook converts authorized files offline with no telemetry, uploads, account, API key or paid service. Installation needs cached dependencies or access to the npm registry.

**From [GitHub Releases](https://github.com/linyuxuanlin/inkbook/releases)**, look for `inkbook-reflow-0.2.1.tgz` and `SHA256SUMS` under v0.2.1. When available, save both in a new private directory. From there, run `shasum -a 256 -c SHA256SUMS` (or `sha256sum -c SHA256SUMS` on Linux). Continue only if the archive reports `OK`.

**From source**, including when the assets are unavailable, clone the [repository](https://github.com/linyuxuanlin/inkbook) and run `npm pack` at the checkout root to create the tarball.

From the directory containing the tarball, install both commands and check the CLI.

```sh
npm install --include=optional --ignore-scripts --no-audit --no-fund --prefix ./inkbook-tools ./inkbook-reflow-0.2.1.tgz
export PATH="$PWD/inkbook-tools/node_modules/.bin:$PATH"
inkbook --help
```

Keep the optional native PDF.js dependency `@napi-rs/canvas` installed; `--help` alone does not prove conversion works. Download the [original synthetic sample PDF](https://inkbook.wiki-power.com/sample.pdf) into your private directory and run `inkbook sample.pdf inkbook-smoke.epub --lang en --columns auto` using a new output name. Open the EPUB and check the report before processing real files.

Keep `inkbook-tools` in place. The PATH setting applies to this shell. Run `inkbook mcp-config` for [MCP setup](#local-stdio-mcp).

## Convert one PDF

```sh
inkbook paper.pdf paper.epub --title "Field Notes" --lang en --columns auto
```

Each PDF can be up to **100 MB (104857600 bytes) and 800 pages**. CLI and MCP need extractable text. If a page has no body text after repeated headers and footers are removed, CLI and MCP check its PDF drawing instructions. An empty instruction list gets a placeholder and warning in a mixed book. Image pages and pages that cannot be confirmed blank fail the job with `NO_TEXT` and one-based page numbers. A document with no readable text also fails. No EPUB is published for a failed conversion.

The browser can preserve sparse pages as fixed images. These checks cannot detect missing text within otherwise readable pages. Compare the result with the PDF. For adjustable text, you can try offline OCR with OCRmyPDF and the appropriate Tesseract language pack. The example below skips pages with existing text, even a footer. Check every affected page before retrying.

```sh
ocrmypdf --skip-text -l eng scan.pdf searchable.pdf
inkbook searchable.pdf readable.epub
```

## Local path safety

Use only explicitly authorized paths. A single leading `./` is allowed on relative paths. Parent traversal, interior dot components, repeated separators and links are rejected. On macOS only the standard root-owned `/tmp` and `/var` aliases are recognized. MCP requires absolute paths.

Local output requires a private, stable POSIX directory with hard links. Keep all ancestors and file names under trusted control throughout conversion. Avoid shared, synced or adversarial directories. The publisher checks the directory identity against an open handle, uses a separate process with that directory as its working directory, and verifies the staged and published file identities. It fails on detected substitutions and attempts to remove only its own entries. Node cannot atomically check an inode and unlink its name. Concurrent tampering between checks or a crash can still cause loss or leave files behind. Windows local publication is unsupported.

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

### Prepare a GitHub release

Start with a clean commit, Git, tar, installed development dependencies and a warm npm cache. Keep the version in the package, lockfile, tool descriptor and install examples in sync. Run `npm test` and `npm run build`, then prepare the assets locally.

```sh
npm run release:prepare -- v0.2.1
(cd release/v0.2.1 && shasum -a 256 -c SHA256SUMS)
npm run test:pack -- release/v0.2.1/inkbook-reflow-0.2.1.tgz
```

Preparation packs only approved files from HEAD, checks archive contents against source and tests an offline install with synthetic PDFs. The last command repeats the package checks on that same file. Move any existing output aside before rebuilding. After review, tag the printed commit as `v0.2.1` and attach just the tarball and `SHA256SUMS` to its GitHub release. The script does no tagging, uploading or publishing.

## Limitations

Check reading order, text accuracy, tables and code before use. Complex formulas, merged cells, vertical scripts and mixed layouts may transfer poorly. Inkbook omits illustrations on ordinary text pages and does no equation OCR. [Review the limitations](https://inkbook.wiki-power.com/quality).

MIT licensed.
