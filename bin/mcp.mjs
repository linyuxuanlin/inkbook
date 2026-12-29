#!/usr/bin/env node
import {once} from 'node:events';
import {convertLocal, convertBatch} from './local.mjs';
import {jobSchema, batchSchema, isObject, publicError, MAX_JOBS} from './jobs.mjs';
import pkg from '../package.json' with {type: 'json'};

const limits = 'Authorized absolute local paths only. Use private, stable POSIX directories without traversal or links. Text PDFs up to 100 MB and 800 pages each. Missing body text on nonblank or uncertain pages fails the job. No upload or overwrite.';
const tools = [
  {
    name: 'convert_pdf_to_epub',
    description: 'Convert one PDF to a new EPUB 3. Return location, SHA-256 hashes, counts and warnings. ' + limits,
    inputSchema: jobSchema,
  },
  {
    name: 'convert_pdf_to_epub_batch',
    description: 'Convert 1 to ' + MAX_JOBS + ' explicit jobs sequentially. Return ordered statuses, hashes, warnings and errors. Keep successes and retry only failed jobs. ' + limits,
    inputSchema: batchSchema,
  },
];

function toolResult(data, isError = false) {
  return {content: [{type: 'text', text: JSON.stringify(data)}], structuredContent: data, isError};
}

async function dispatch(message) {
  const {method, params} = message;
  const fail = (code, message) => ({error: {code, message}});
  if (params !== undefined && !isObject(params)) return fail(-32602, 'Invalid parameters');
  if (method === 'initialize') {
    const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
    return {result: {
      protocolVersion: versions.includes(params?.protocolVersion) ? params.protocolVersion : versions[0],
      capabilities: {tools: {}}, serverInfo: {name: 'inkbook', version: pkg.version},
    }};
  }
  if (method === 'ping') return {result: {}};
  if (method === 'tools/list') return {result: {tools}};
  if (method !== 'tools/call') return fail(-32601, 'Method not found');
  if (!tools.some(tool => tool.name === params?.name) ||
      (Object.hasOwn(params, '_meta') && !isObject(params._meta)) ||
      Object.keys(params).some(key => !['name', 'arguments', '_meta'].includes(key))) {
    return fail(-32602, 'Invalid tool name or parameters');
  }
  try {
    const run = params.name === tools[0].name ? convertLocal : convertBatch;
    const report = await run(params.arguments, {absolute: true});
    return {result: toolResult(report, report.failed > 0)};
  } catch (error) {
    return {result: toolResult({error: publicError(error)}, true)};
  }
}

// Bound a newline-delimited frame even if a client never sends its terminator.
async function* frames(stream) {
  const max = 1024 * 1024;
  let parts = [], size = 0;
  for await (const chunk of stream) {
    let start = 0;
    while (start < chunk.length) {
      const newline = chunk.indexOf(10, start);
      const end = newline < 0 ? chunk.length : newline;
      size += end - start;
      if (size <= max) parts.push(chunk.subarray(start, end));
      if (newline < 0) break;
      if (size) yield size <= max ? Buffer.concat(parts) : null;
      parts = [];
      size = 0;
      start = newline + 1;
    }
  }
  if (size) yield size <= max ? Buffer.concat(parts) : null;
}

async function handle(frame) {
  let message;
  try {
    if (!frame) throw new Error();
    message = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(frame));
  } catch {
    return {id: null, error: {code: -32700, message: 'Invalid JSON or request exceeds 1 MiB'}};
  }
  if (!isObject(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string' ||
      ('id' in message && typeof message.id !== 'string' && !Number.isSafeInteger(message.id))) {
    return {id: null, error: {code: -32600, message: 'Invalid request'}};
  }
  if (!('id' in message)) return; // Notifications never initiate file writes.
  return {id: message.id, ...await dispatch(message)};
}

for await (const frame of frames(process.stdin)) {
  const response = await handle(frame);
  if (response && !process.stdout.write(JSON.stringify({jsonrpc: '2.0', ...response}) + '\n'))
    await once(process.stdout, 'drain');
}
