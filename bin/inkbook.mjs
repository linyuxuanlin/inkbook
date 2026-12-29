#!/usr/bin/env node
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {convertLocal, convertManifest} from './local.mjs';
import {LocalError, publicError, MAX_JOBS} from './jobs.mjs';

const help = [
  'inkbook input.pdf output.epub [--title TITLE] [--lang en] [--columns auto|one|two]',
  'inkbook batch jobs.json',
  'inkbook mcp-config    Print local client JSON for the inkbook-mcp stdio server.',
  '',
  'Convert only authorized local text PDFs up to 100 MB and 800 pages each.',
  'Missing text on nonblank or uncertain pages fails the job. Check scans against the original.',
  'Use private, stable POSIX directories without links or .. components.',
  'No network, folder search or overwrite.',
  'Batch: 1 to ' + MAX_JOBS + ' jobs, sequential. Use existing directories and new .epub names.',
  'Paths resolve from the manifest directory. Example jobs.json:',
  '{"jobs":[{"input":"notes.pdf","output":"notes.epub","lang":"en"}]}',
  'Batch stdout is JSON. Exit 0: all succeeded, 1: some or all failed, 2: invalid request or manifest.',
].join('\n');

function singleJob([input, output, ...args]) {
  try {
    const {values} = parseArgs({args, options: {
      title: {type: 'string'}, lang: {type: 'string'}, columns: {type: 'string'},
    }});
    return {input, output, ...values};
  } catch {
    throw new LocalError('INVALID_OPTIONS', 'Check option names and values with inkbook --help.');
  }
}

const args = process.argv.slice(2);
if (!args.length || (args.length === 1 && ['-h', '--help'].includes(args[0]))) {
  console.log(help);
} else if (args.length === 1 && args[0] === 'mcp-config') {
  const script = fileURLToPath(new URL('./mcp.mjs', import.meta.url));
  console.log(JSON.stringify({mcpServers: {inkbook: {command: process.execPath, args: [script]}}}, null, 2));
} else if (args[0] === 'batch') {
  try {
    if (args.length !== 2) throw new LocalError('USAGE', 'Usage: inkbook batch jobs.json');
    const report = await convertManifest(args[1]);
    console.log(JSON.stringify(report));
    process.exitCode = report.failed ? 1 : 0;
  } catch (error) {
    console.log(JSON.stringify({error: publicError(error)}));
    process.exitCode = 2;
  }
} else {
  try {
    console.log(JSON.stringify(await convertLocal(singleJob(args)), null, 2));
  } catch (error) {
    console.error('Inkbook:', publicError(error).message);
    process.exitCode = 1;
  }
}
