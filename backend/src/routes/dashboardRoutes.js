import express from 'express'
import authMiddleware from '../middleware/authMiddleware.js' // your auth middleware
import { getSummary, getCategoryBreakdown } from '../controllers/dashboardController.js'
import { getAttentionItems } from '../controllers/attentionController.js';

const router = express.Router()

router.get('/summary', authMiddleware, getSummary);
router.get('/category-breakdown', authMiddleware, getCategoryBreakdown);
router.get('/attention', authMiddleware, getAttentionItems);

export default router
