import express from 'express';
import authMiddleware from '../middleware/authMiddleware.js';
import { completeGoal, createGoal, deleteGoal, listGoals, updateGoal } from '../controllers/goalController.js';

const router = express.Router();
router.use(authMiddleware);
router.route('/').get(listGoals).post(createGoal);
router.patch('/:id/complete', completeGoal);
router.route('/:id').patch(updateGoal).delete(deleteGoal);

export default router;
