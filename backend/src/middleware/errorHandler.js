import { logSafeError } from '../utils/safeLogger.js';

export default function errorHandler(error, req, res, _next) {
  const status = error.status === 413 || error.type === 'entity.too.large' ? 413
    : error.status === 400 || error.type === 'entity.parse.failed' ? 400
      : error.status === 403 || error.message === 'Origin is not allowed by CORS.' ? 403
        : error.code === 'RATE_LIMIT_STORE_UNAVAILABLE' ? 503 : 500;
  logSafeError('unhandled_api_error', error, req.requestId);
  if (res.headersSent) return;
  res.status(status).json({ message: status === 413 ? 'Request body is too large.' : status === 400 ? 'Request body is invalid.' : status === 403 ? 'Request origin is not allowed.' : status === 503 ? 'Service temporarily unavailable.' : 'Unexpected server error.', requestId: req.requestId });
}
