import { getAllowedOrigins, isAllowedOrigin } from '../config/allowedOrigins.js';

// Cookie creation and cookie-authenticated state changes need an Origin check
// in addition to CORS and SameSite. CORS controls response access; it is not a
// request-forgery guard.
export default function requireTrustedOrigin(req, res, next) {
  const allowedOrigins = getAllowedOrigins();
  if (!isAllowedOrigin(req.get('origin'), allowedOrigins)) {
    return res.status(403).json({ message: 'This request origin is not allowed.' });
  }
  next();
}
