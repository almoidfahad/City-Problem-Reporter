/** /api/admin — ADMIN role only (citizens receive 403). */
import { Router } from 'express';
import * as admin from '../controllers/admin.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { requireAdmin } from '../middlewares/role.middleware';
import { validate } from '../middlewares/validate';
import {
  adminListQuerySchema,
  adminUpdateComplaintSchema,
  adminUsersQuerySchema,
  banSchema,
  bulkStatusSchema,
  idParamSchema,
  logsQuerySchema,
  roleSchema,
  userIdParamSchema,
} from '../validators/complaint.validator';

const router = Router();

router.use(requireAuth, requireAdmin);

router.get('/stats', admin.stats);

router.get('/complaints', validate({ query: adminListQuerySchema }), admin.listComplaints);
router.patch('/complaints/bulk', validate({ body: bulkStatusSchema }), admin.bulkStatus);
router.get('/complaints/:id', validate({ params: idParamSchema }), admin.getComplaint);
router.patch('/complaints/:id', validate({ params: idParamSchema, body: adminUpdateComplaintSchema }), admin.updateComplaint);

router.get('/users', validate({ query: adminUsersQuerySchema }), admin.listUsers);
router.patch('/users/:id/role', validate({ params: userIdParamSchema, body: roleSchema }), admin.setRole);
router.patch('/users/:id/ban', validate({ params: userIdParamSchema, body: banSchema }), admin.setBan);

router.get('/logs', validate({ query: logsQuerySchema }), admin.listLogs);
router.get('/export/csv', validate({ query: adminListQuerySchema }), admin.exportCsv);

export default router;
