import express from 'express';
import { generateAISuggestions } from '../controllers/aiController.js';
import authMiddleware from '../middleware/authMiddleware.js';
import { rateLimit } from '../middleware/rateLimit.js';

const router = express.Router();

router.post('/suggestions', authMiddleware, rateLimit({ windowMs: 60 * 60 * 1000, max: 20, key: (req) => req.user.id, message: 'AI request limit reached. Try again later.' }), generateAISuggestions);

export default router;
