import express from 'express';
import authMiddleware from '../middleware/authMiddleware.js';
import { getCsvImport, importCsvUpload, listCsvImports, previewCsvUpload, receiveCsv, streamCsvImport } from '../controllers/csvController.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { reserveIngestionLease } from '../middleware/ingestionLease.js';

const router = express.Router();
router.use(authMiddleware);
router.get('/', listCsvImports);
router.get('/:id/events', streamCsvImport);
router.get('/:id', getCsvImport);
router.post('/preview', rateLimit({ windowMs: 15 * 60 * 1000, max: 20, key: (req) => req.user.id }), reserveIngestionLease, receiveCsv, previewCsvUpload);
router.post('/import', rateLimit({ windowMs: 15 * 60 * 1000, max: 10, key: (req) => req.user.id }), reserveIngestionLease, receiveCsv, importCsvUpload);

export default router;
