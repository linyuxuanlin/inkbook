import path from 'node:path';

export const MAX_JOBS = 25;
export const MAX_MANIFEST = 256 * 1024;
const columns = ['auto', 'one', 'two'];
const language = '^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$';
const file = {type: 'string', minLength: 1, maxLength: 4096};
export const jobSchema = {
  type: 'object', additionalProperties: false, required: ['input', 'output'],
  properties: {
    input: {...file, description: 'Absolute path to an authorized local .pdf file.'},
    output: {...file, description: 'Absolute path to a new .epub in an existing directory.'},
    title: {type: 'string', minLength: 1, maxLength: 512},
    lang: {type: 'string', maxLength: 63, pattern: language, default: 'en'},
    columns: {type: 'string', enum: columns, default: 'auto'},
  },
};
export const batchSchema = {
  type: 'object', additionalProperties: false, required: ['jobs'],
  properties: {jobs: {type: 'array', minItems: 1, maxItems: MAX_JOBS, items: jobSchema}},
};

export class LocalError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// Never forward OS diagnostics, PDF contents or stack traces to the caller.
export function publicError(error) {
  return error instanceof LocalError
    ? {code: error.code, message: error.message}
    : {code: 'CONVERSION_FAILED', message: 'Conversion failed. Check the file and try a smaller PDF.'};
}

export const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const clean = (s, max) => typeof s === 'string' && s.length <= max && s.trim().length > 0 &&
  s.isWellFormed() && !/[\x00-\x1f\x7f\ufffe\uffff]/u.test(s);

export function validatePath(value, extension, absolute = false) {
  const windows = process.platform === 'win32';
  // Inspect the original spelling before resolve() can erase components.
  // Allow one leading ./ on relative paths, including manifest entries.
  const parts = typeof value === 'string' ? value.split(/[/\\]/) : [];
  if (parts[0] === '.' || parts[0] === '' || (windows && /^[a-z]:$/i.test(parts[0]))) parts.shift();
  if (parts.some(part => !part || part === '.' || part === '..') ||
      !clean(value, file.maxLength) || path.extname(value).toLowerCase() !== extension ||
      /^[/\\]{2}|[/\\]$|^~[/\\]|[*?]/.test(value) ||
      (windows ? !/^(?:[A-Za-z]:[/\\])?[^:]+$/.test(value) || /^[/\\]/.test(value)
        : /\\|^[a-z][a-z0-9+.-]*:/i.test(value)) ||
      (absolute && !path.isAbsolute(value))) {
    throw new LocalError('INVALID_PATH', 'Expected a ' + (absolute ? 'local absolute ' : 'local ') + extension + ' file path.');
  }
}

export function validateJob(job, absolute) {
  if (!isObject(job) || Object.keys(job).some(k => !Object.hasOwn(jobSchema.properties, k))) {
    throw new LocalError('INVALID_JOB', 'Use only input, output, title, lang and columns.');
  }
  validatePath(job.input, '.pdf', absolute);
  validatePath(job.output, '.epub', absolute);
  if ('title' in job && !clean(job.title, jobSchema.properties.title.maxLength))
    throw new LocalError('INVALID_TITLE', 'Use a nonblank title up to 512 characters.');
  if ('lang' in job && (!clean(job.lang, jobSchema.properties.lang.maxLength) || !new RegExp(language).test(job.lang)))
    throw new LocalError('INVALID_LANG', 'Use a language tag such as en or zh-CN.');
  if ('columns' in job && !columns.includes(job.columns))
    throw new LocalError('INVALID_COLUMNS', 'Choose auto, one or two columns.');
}

export function validateBatch(value, absolute) {
  if (!isObject(value) || Object.keys(value).length !== 1 || !Array.isArray(value.jobs) ||
      value.jobs.length < 1 || value.jobs.length > MAX_JOBS) {
    throw new LocalError('INVALID_BATCH', 'Provide only a jobs array with 1 to ' + MAX_JOBS + ' items.');
  }
  // Reject malformed requests in full before any filesystem side effects.
  for (const [index, job] of value.jobs.entries()) {
    try { validateJob(job, absolute); }
    catch (error) {
      const {code, message} = publicError(error);
      throw new LocalError(code, 'Job ' + (index + 1) + ': ' + message);
    }
  }
}
