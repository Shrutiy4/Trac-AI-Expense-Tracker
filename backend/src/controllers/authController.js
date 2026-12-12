// controllers/authController.js
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import User from '../models/User.js'
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import RefreshSession from '../models/RefreshSession.js';
import { logSafeError } from '../utils/safeLogger.js';
import { revokeFamilyIfPreviouslyUsed, rotateRefreshToken } from '../services/refreshTokenRotation.js';

const ACCESS_TOKEN_TTL = '15m';
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const REFRESH_COOKIE = 'trac_refresh';
// A valid cost-10 hash keeps unknown-identifier login attempts on the same
// bcrypt work path as wrong-password attempts without storing a usable password.
const DUMMY_PASSWORD_HASH = '$2b$10$ym/sxmmkoleTMSa8TEK7v.NHQn6ORN6nYzDGdCfdt7qcAW0WLXoSq';
const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const issueAccessToken = (userId) => jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: ACCESS_TOKEN_TTL, algorithm: 'HS256' });
const cookieOptions = () => `Path=/api/auth; HttpOnly; SameSite=Strict${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;
const readRefreshToken = (req) => req.headers.cookie?.split(';').map((item) => item.trim()).find((item) => item.startsWith(`${REFRESH_COOKIE}=`))?.slice(REFRESH_COOKIE.length + 1);
const setRefreshCookie = (res, token) => res.setHeader('Set-Cookie', `${REFRESH_COOKIE}=${encodeURIComponent(token)}; ${cookieOptions()}; Max-Age=${Math.floor(REFRESH_TTL_MS / 1000)}`);
const clearRefreshCookie = (res) => res.setHeader('Set-Cookie', `${REFRESH_COOKIE}=; ${cookieOptions()}; Max-Age=0`);

async function createSession(userId, familyId = randomUUID()) {
  const token = randomBytes(48).toString('base64url');
  await RefreshSession.create({ user: userId, familyId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + REFRESH_TTL_MS) });
  return token;
}

async function issueLoginResponse(user, res, status) {
  const refreshToken = await createSession(user._id);
  setRefreshCookie(res, refreshToken);
  return res.status(status).json({ user: { username: user.username, email: user.email }, token: issueAccessToken(user.id) });
}


// Register Controller
export const register = async (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = req.body?.password;
  if (!/^[a-z0-9_]{3,40}$/.test(username)) return res.status(400).json({ message: 'Username must be 3–40 characters using letters, numbers, or underscores.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return res.status(400).json({ message: 'Enter a valid email address.' });
  if (typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) return res.status(400).json({ message: 'Password must contain at least 12 characters and at most 72 UTF-8 bytes.' });
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) return res.status(503).json({ message: 'Authentication is not configured securely.' });

  try {
    const existingUser = await User.findOne({ $or: [{ username }, { email }] })
    if (existingUser) {
      return res.status(409).json({ message: 'An account already uses that username or email.' })
    }

    const hashedPassword = await bcrypt.hash(password, 10)

    const newUser = await User.create({
      username,
      email,
      password: hashedPassword,
    })

    await issueLoginResponse(newUser, res, 201)
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'An account already uses that username or email.' });
    logSafeError('registration_failed', error, req.requestId);
    res.status(500).json({ message: 'Server error during registration.' })
  }
}

// Login Controller (by username or email)
export const login = async (req, res) => {
  const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!identifier || !password || identifier.length > 254 || password.length > 72) return res.status(400).json({ message: 'Enter your username/email and password.' });
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) return res.status(503).json({ message: 'Authentication is not configured securely.' });

  try {
    const user = await User.findOne({
      $or: [{ username: identifier }, { email: identifier }],
    }).select('+password')

    const isMatch = await bcrypt.compare(password, user?.password || DUMMY_PASSWORD_HASH)
    if (!user || !isMatch) return res.status(401).json({ message: 'Invalid username/email or password.' })
    await issueLoginResponse(user, res, 200)
  } catch (error) {
    logSafeError('login_failed', error, req.requestId);
    res.status(500).json({ message: 'Server error during login.' })
  }
}

export const refreshSession = async (req, res) => {
  const token = readRefreshToken(req);
  if (!token || token.length > 256) { clearRefreshCookie(res); return res.status(401).json({ message: 'Sign in to continue.' }); }
  const tokenHash = hashToken(token);
  try {
    const session = await RefreshSession.findOne({ tokenHash, revokedAt: null, expiresAt: { $gt: new Date() } }).select('+tokenHash +previousHashes');
    if (!session) {
      await revokeFamilyIfPreviouslyUsed(RefreshSession, tokenHash);
      clearRefreshCookie(res);
      return res.status(401).json({ message: 'Refresh session expired or was already used. Sign in again.' });
    }
    const nextToken = randomBytes(48).toString('base64url');
    const rotation = await rotateRefreshToken(RefreshSession, {
      sessionId: session._id,
      tokenHash,
      nextTokenHash: hashToken(nextToken),
      now: new Date(),
      nextExpiry: new Date(Date.now() + REFRESH_TTL_MS),
    });
    if (!rotation.rotated) { clearRefreshCookie(res); return res.status(401).json({ message: 'Refresh session was already rotated. Sign in again.' }); }
    // A tombstoned account may refresh only so the owner can retry deletion;
    // authMiddleware rejects every other route for that account.
    const user = await User.findById(session.user).select('username email');
    if (!user) { await RefreshSession.updateOne({ _id: session._id }, { $set: { revokedAt: new Date() } }); clearRefreshCookie(res); return res.status(401).json({ message: 'Account no longer exists.' }); }
    setRefreshCookie(res, nextToken);
    res.json({ user: { username: user.username, email: user.email }, token: issueAccessToken(user.id) });
  } catch (error) {
    logSafeError('session_refresh_failed', error, req.requestId);
    res.status(503).json({ message: 'Session service is temporarily unavailable.' });
  }
};

export const logout = async (req, res) => {
  const token = readRefreshToken(req);
  let revocationFailed = false;
  if (token) {
    try { await RefreshSession.updateOne({ tokenHash: hashToken(token), revokedAt: null }, { $set: { revokedAt: new Date() } }); }
    catch (error) { revocationFailed = true; logSafeError('session_revoke_failed', error, req.requestId); }
  }
  clearRefreshCookie(res);
  if (revocationFailed) {
    return res.status(503).json({
      code: 'SESSION_REVOCATION_UNCONFIRMED',
      message: 'The browser cookie was cleared, but server-side session revocation could not be confirmed.',
    });
  }
  res.status(204).end();
};
