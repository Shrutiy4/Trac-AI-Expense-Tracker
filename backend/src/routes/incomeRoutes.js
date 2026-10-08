import express from 'express';
import authMiddleware from '../middleware/authMiddleware.js';
import { createIncome, deleteIncome, getIncome, listIncome, markIncomeReviewed, updateIncome } from '../controllers/incomeController.js';

const router = express.Router();
router.use(authMiddleware);
router.route('/').get(listIncome).post(createIncome);
router.patch('/:id/review', markIncomeReviewed);
router.route('/:id').get(getIncome).patch(updateIncome).delete(deleteIncome);

export default router;
