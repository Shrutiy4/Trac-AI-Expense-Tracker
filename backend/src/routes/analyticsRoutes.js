import express from "express";
import {
  getAnnualCashFlow,
  getCategoryComparison,
  getCategoryThisYear,
  getDailyThisMonth,
  getMonthlyThisYear,
  getTransactionTotals,
} from "../controllers/analyticsController.js";
import authMiddleware from "../middleware/authMiddleware.js";
import { getConsumptionInsights } from '../controllers/consumptionAnalyticsController.js';

const router = express.Router();

router.get('/consumption', authMiddleware, getConsumptionInsights);
router.get('/annual-cash-flow', authMiddleware, getAnnualCashFlow);
router.get('/transaction-totals', authMiddleware, getTransactionTotals);
router.get('/category-comparison', authMiddleware, getCategoryComparison);
router.get("/category-this-year", authMiddleware, getCategoryThisYear);
router.get("/daily-this-month", authMiddleware, getDailyThisMonth);
router.get("/monthly-this-year", authMiddleware, getMonthlyThisYear);

export default router;
