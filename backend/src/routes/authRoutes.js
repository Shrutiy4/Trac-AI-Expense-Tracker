import express from 'express'
import { login, logout, refreshSession, register } from '../controllers/authController.js'
import { rateLimit } from '../middleware/rateLimit.js';
import requireTrustedOrigin from '../middleware/requireTrustedOrigin.js';

const router = express.Router()

router.post('/signup', requireTrustedOrigin, rateLimit({ windowMs: 15 * 60 * 1000, max: 5 }), register)
router.post('/login', requireTrustedOrigin, rateLimit({ windowMs: 15 * 60 * 1000, max: 10 }), login)
router.post('/refresh', requireTrustedOrigin, rateLimit({ windowMs: 15 * 60 * 1000, max: 30 }), refreshSession)
router.post('/logout', requireTrustedOrigin, logout)

export default router
