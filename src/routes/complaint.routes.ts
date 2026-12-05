/** /api/complaints — public reads, citizen writes. */
import { Router } from 'express';
import * as complaints from '../controllers/complaint.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { uploadComplaintImage } from '../middlewares/upload.middleware';
import { validate } from '../middlewares/validate';
import {
  createComplaintSchema,
  idParamSchema,
  listComplaintsQuerySchema,
  mapQuerySchema,
  updateComplaintSchema,
} from '../validators/complaint.validator';

const router = Router();

// Static paths first so they are not captured by "/:id".
router.get('/', validate({ query: listComplaintsQuerySchema }), complaints.list);
router.get('/my', requireAuth, validate({ query: listComplaintsQuerySchema }), complaints.listMine);
router.get('/map', validate({ query: mapQuerySchema }), complaints.mapPoints);
router.get('/stats', complaints.stats);
router.get('/:id', validate({ params: idParamSchema }), complaints.getOne);

router.post('/', requireAuth, uploadComplaintImage, validate({ body: createComplaintSchema }), complaints.create);
router.patch(
  '/:id',
  requireAuth,
  uploadComplaintImage,
  validate({ params: idParamSchema, body: updateComplaintSchema }),
  complaints.update,
);
router.delete('/:id', requireAuth, validate({ params: idParamSchema }), complaints.remove);

export default router;
