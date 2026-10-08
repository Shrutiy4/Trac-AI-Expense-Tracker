// Access tokens live only for this browser page lifetime. The HttpOnly refresh
// cookie restores a short-lived access token after a reload.
let accessToken = null;

export function getAccessToken() {
  return accessToken;
}

export function setAccessToken(token) {
  accessToken = typeof token === 'string' && token.length > 0 ? token : null;
}

export function clearAccessToken() {
  accessToken = null;
}
