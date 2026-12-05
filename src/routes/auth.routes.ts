/** /api/auth — registration, login, token refresh, profile. */
import { Router } from 'express';
import * as auth from '../controllers/auth.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { authLimiter } from '../middlewares/rateLimit';
import { uploadAvatarImage } from '../middlewares/upload.middleware';
import { validate } from '../middlewares/validate';
import { loginSchema, profileSchema, refreshSchema, registerSchema } from '../validators/auth.validator';

const router = Router();

router.post('/register', authLimiter, validate({ body: registerSchema }), auth.register);
router.post('/login', authLimiter, validate({ body: loginSchema }), auth.login);
router.post('/logout', auth.logout);
router.post('/refresh', authLimiter, validate({ body: refreshSchema }), auth.refresh);
router.get('/me', requireAuth, auth.me);
router.patch('/profile', requireAuth, uploadAvatarImage, validate({ body: profileSchema }), auth.updateProfile);

export default router;
