import express from 'express';
import authMiddleware from '../middleware/authMiddleware.js';
import adminMiddleware from '../middleware/adminMiddleware.js';
import {
  createPerformanceSheet,
  getAdminPerformanceSheets,
  getMyPerformanceSheet,
  getPerformanceSheetById,
  updatePerformanceCell,
  updatePerformanceSheet,
  getPerformanceHistory,
  exportPerformanceSheet,
} from '../controllers/performanceSheetTemp.js';

const router = express.Router();

// Admin-only endpoints
router.post('/', authMiddleware, adminMiddleware, createPerformanceSheet);
router.get(
  '/admin',
  authMiddleware,
  adminMiddleware,
  getAdminPerformanceSheets,
);

// Employee endpoint: returns only the logged-in employee's own sheet(s).
router.get('/my', authMiddleware, getMyPerformanceSheet);

// Specific sheet endpoints. Controllers enforce ownership for employee access.
router.get('/:id/history', authMiddleware, getPerformanceHistory);
router.get('/:id/export', authMiddleware, exportPerformanceSheet);
router.get('/:id', authMiddleware, getPerformanceSheetById);
router.patch('/:id/cells', authMiddleware, updatePerformanceCell);
router.patch('/:id', authMiddleware, adminMiddleware, updatePerformanceSheet);

export default router;
