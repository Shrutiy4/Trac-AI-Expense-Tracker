import express from "express";
import {
  getAnnualCashFlow,
  getCategoryThisYear,
  getDailyThisMonth,
  getMonthlyThisYear,
} from "../controllers/analyticsController.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

router.get('/annual-cash-flow', authMiddleware, getAnnualCashFlow);
router.get("/category-this-year", authMiddleware, getCategoryThisYear);
router.get("/daily-this-month", authMiddleware, getDailyThisMonth);
router.get("/monthly-this-year", authMiddleware, getMonthlyThisYear);

export default router;
