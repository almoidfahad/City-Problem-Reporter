/**
 * Admin controller — statistics, complaint management, users and CSV export.
 */
import type { Request, Response } from 'express';
import * as adminService from '../services/admin.service';
import * as complaintService from '../services/complaint.service';
import { toCsv } from '../utils/csv';
import { sendSuccess } from '../utils/response';
import { validated } from '../middlewares/validate';
import type {
  AdminListQuery,
  AdminUpdateInput,
  AdminUsersQuery,
  BulkStatusInput,
} from '../validators/complaint.validator';
import type { UserRole } from '../types/supabase.types';

type IdParams = { id: string };

export async function stats(_req: Request, res: Response) {
  return sendSuccess(res, await complaintService.adminStats(), 'Admin statistics');
}

export async function listComplaints(req: Request, res: Response) {
  const query = validated<AdminListQuery>(req, 'query');
  return sendSuccess(res, await complaintService.listAdmin(query), 'Complaints');
}

export async function getComplaint(req: Request, res: Response) {
  const { id } = validated<IdParams>(req, 'params');
  return sendSuccess(res, { complaint: await complaintService.getDetail(id) }, 'Complaint');
}

export async function updateComplaint(req: Request, res: Response) {
  const { id } = validated<IdParams>(req, 'params');
  const input = validated<AdminUpdateInput>(req, 'body');
  const complaint = await complaintService.adminUpdate(id, req.user!, input);
  return sendSuccess(res, { complaint }, 'Complaint updated');
}

export async function bulkStatus(req: Request, res: Response) {
  const input = validated<BulkStatusInput>(req, 'body');
  const result = await complaintService.bulkUpdateStatus(req.user!, input);
  return sendSuccess(res, result, `${result.updated} complaint(s) updated`);
}

export async function listUsers(req: Request, res: Response) {
  const query = validated<AdminUsersQuery>(req, 'query');
  return sendSuccess(res, await adminService.listUsers(query), 'Users');
}

export async function setRole(req: Request, res: Response) {
  const { id } = validated<IdParams>(req, 'params');
  const { role } = validated<{ role: UserRole }>(req, 'body');
  const user = await adminService.setRole(req.user!, id, role);
  return sendSuccess(res, { user }, `Role changed to ${role}`);
}

export async function setBan(req: Request, res: Response) {
  const { id } = validated<IdParams>(req, 'params');
  const { banned } = validated<{ banned: boolean }>(req, 'body');
  const user = await adminService.setBan(req.user!, id, banned);
  return sendSuccess(res, { user }, banned ? 'User banned' : 'User unbanned');
}

export async function listLogs(req: Request, res: Response) {
  const { page, limit } = validated<{ page: number; limit: number }>(req, 'query');
  return sendSuccess(res, await adminService.listLogs(page, limit), 'Admin logs');
}

/** GET /api/admin/export/csv — accepts the same filters as the complaints table. */
export async function exportCsv(req: Request, res: Response) {
  const query = validated<AdminListQuery>(req, 'query');
  const rows = await complaintService.exportRows(query);
  const csv = toCsv(rows, [
    { key: 'id', header: 'ID' },
    { key: 'title', header: 'Title' },
    { key: 'category', header: 'Category' },
    { key: 'status', header: 'Status' },
    { key: 'priority', header: 'Priority' },
    { key: 'address', header: 'Address' },
    { key: 'latitude', header: 'Latitude' },
    { key: 'longitude', header: 'Longitude' },
    { key: 'reporter_name', header: 'Reporter' },
    { key: 'reporter_email', header: 'Reporter email' },
    { key: 'description', header: 'Description' },
    { key: 'admin_note', header: 'Admin note' },
    { key: 'created_at', header: 'Created at' },
    { key: 'resolved_at', header: 'Resolved at' },
  ]);
  await adminService.logAdminAction(req.user!.id, 'EXPORT_CSV', 'system', null, {
    rows: rows.length,
    filters: { ...query, page: undefined, limit: undefined },
  });
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="complaints-${stamp}.csv"`);
  res.setHeader('Cache-Control', 'no-store');
  return res.send(csv);
}
