export function getAllowedOrigins(value = process.env.CORS_ORIGINS || 'http://localhost:5173') {
  return value.split(',').map((origin) => origin.trim()).filter(Boolean);
}

export function isAllowedOrigin(origin, allowedOrigins) {
  return typeof origin === 'string' && allowedOrigins.includes(origin);
}
