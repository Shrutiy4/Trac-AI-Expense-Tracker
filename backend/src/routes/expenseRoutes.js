import express from 'express';
import {
    getExpenses,
    getExpense,
    addExpense,
    updateExpense,
    deleteExpense,
    markExpenseReviewed,
    getAllGroups,
    createGroup
} from '../controllers/expenseController.js';
import authMiddleware from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(authMiddleware);

router.route('/')
.get(getExpenses)
.post(addExpense);

router.get('/groups', getAllGroups);
router.post('/groups', createGroup);

router.route('/:id')
.get(getExpense)
.put(updateExpense)
.delete(deleteExpense);

router.patch('/:id/review', markExpenseReviewed);


export default router;
