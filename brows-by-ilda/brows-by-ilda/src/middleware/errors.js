// Error helpers: predictable JSON errors, never a stack trace in the response.
const { ZodError } = require('zod');

class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

/** Parses req[source] with a zod schema or throws a 400 with the first readable message. */
const validate = (schema, source = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[source] ?? {});
  if (!result.success) {
    const first = result.error.issues[0];
    return next(new HttpError(400, first?.message || 'kërkesë e pavlefshme.', { field: first?.path?.join('.') }));
  }
  req.valid = result.data;
  next();
};

function notFound(_req, _res, next) { next(new HttpError(404, 'nuk u gjet.')); }

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  if (err instanceof ZodError) err = new HttpError(400, err.issues[0]?.message || 'kërkesë e pavlefshme.');
  if (err.type === 'entity.parse.failed') err = new HttpError(400, 'kërkesë e pavlefshme.');
  if (err.type === 'entity.too.large') err = new HttpError(413, 'kërkesa është shumë e madhe.');
  const known = err instanceof HttpError;
  const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
  if (!known && status >= 500) console.error(`[error] ${req.method} ${req.originalUrl}`, err);
  // only our own HttpErrors carry visitor-facing messages; anything unexpected stays generic
  res.status(status).json(known || status < 500
    ? { error: err.message, ...(known ? err.extra : {}) }
    : { error: 'diçka shkoi keq. provoni përsëri pas pak.' });
}

module.exports = { HttpError, validate, notFound, errorHandler };
