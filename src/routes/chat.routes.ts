/** /api/chat — AI complaint assistant (guests may chat; submitting requires login). */
import { Router } from 'express';
import * as chat from '../controllers/chat.controller';
import { chatMessageLimiter, chatStartLimiter } from '../middlewares/rateLimit';
import { uploadComplaintImage } from '../middlewares/upload.middleware';
import { validate } from '../middlewares/validate';
import { chatMessageSchema, chatSessionBodySchema, chatSessionParamSchema } from '../validators/chat.validator';

const router = Router();

router.use(chat.requireChatEnabled);

router.post('/start', chatStartLimiter, chat.start);
router.post('/message', chatMessageLimiter, validate({ body: chatMessageSchema }), chat.message);
router.post('/confirm', validate({ body: chatSessionBodySchema }), chat.confirm);
router.post('/upload', chatMessageLimiter, uploadComplaintImage, validate({ body: chatSessionBodySchema }), chat.upload);
router.get('/history/:sessionId', validate({ params: chatSessionParamSchema }), chat.history);

export default router;
