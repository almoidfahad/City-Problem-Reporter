/**
 * Server-rendered pages.
 *  Guest   : /, /map, /complaints, /complaint/:id, /track, /login, /register
 *  Citizen : /dashboard, /complaints/new, /complaints/my, /complaints/:id/edit, /profile
 *  Admin   : /admin, /admin/complaints, /admin/complaints/:id, /admin/users, /admin/logs
 */
import { Router } from 'express';
import * as pages from '../controllers/page.controller';
import { guestOnly, requireAuth } from '../middlewares/auth.middleware';
import { requireAdmin } from '../middlewares/role.middleware';

const router = Router();

// ── Guest / public ──
router.get('/', pages.home);
router.get('/map', pages.mapPage);
router.get('/complaints', pages.listPage);
router.get('/complaint/:id', pages.detailPage);
router.get('/track', pages.trackPage);
router.get('/login', guestOnly, pages.loginPage);
router.get('/register', guestOnly, pages.registerPage);
router.get('/lang/:code', pages.setLanguage);
router.post('/logout', pages.logout);

// ── Citizen ──
router.get('/dashboard', requireAuth, pages.dashboard);
router.get('/complaints/new', requireAuth, pages.newComplaint);
router.get('/complaints/my', requireAuth, pages.myComplaints);
router.get('/complaints/:id/edit', requireAuth, pages.editComplaint);
router.get('/complaints/:id', (req, res) => res.redirect(301, `/complaint/${encodeURIComponent(String(req.params.id))}`));
router.get('/profile', requireAuth, pages.profile);

// ── Admin ──
router.use('/admin', requireAuth, requireAdmin);
router.get('/admin', pages.adminDashboard);
router.get('/admin/complaints', pages.adminManage);
router.get('/admin/complaints/:id', pages.adminComplaint);
router.get('/admin/users', pages.adminUsers);
router.get('/admin/logs', pages.adminLogs);

export default router;
