/** /api/geocode — server-side proxy to OpenStreetMap Nominatim. */
import { Router } from 'express';
import * as complaints from '../controllers/complaint.controller';
import { validate } from '../middlewares/validate';
import { geocodeReverseSchema, geocodeSearchSchema } from '../validators/complaint.validator';

const router = Router();

router.get('/reverse', validate({ query: geocodeReverseSchema }), complaints.geocodeReverse);
router.get('/search', validate({ query: geocodeSearchSchema }), complaints.geocodeSearch);

export default router;
