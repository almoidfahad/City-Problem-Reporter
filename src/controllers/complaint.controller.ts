/**
 * Complaint controller — public listing/detail + citizen CRUD + geocoding proxy.
 */
import type { Request, Response } from 'express';
import * as complaintService from '../services/complaint.service';
import { ApiError } from '../utils/ApiError';
import { reverseGeocode, searchPlaces } from '../utils/geocode';
import { sendSuccess } from '../utils/response';
import { validated } from '../middlewares/validate';
import type {
  CreateComplaintInput,
  ListComplaintsQuery,
  UpdateComplaintInput,
} from '../validators/complaint.validator';
import type { ComplaintCategory, ComplaintStatus } from '../types/supabase.types';

type IdParams = { id: string };

/** GET /api/complaints — public list with filters/search/pagination. */
export async function list(req: Request, res: Response) {
  const query = validated<ListComplaintsQuery>(req, 'query');
  const result = await complaintService.listPublic(query);
  return sendSuccess(res, result, 'Complaints');
}

/** GET /api/complaints/my — the logged-in citizen's complaints. */
export async function listMine(req: Request, res: Response) {
  const query = validated<ListComplaintsQuery>(req, 'query');
  const result = await complaintService.listForUser(req.user!.id, query);
  return sendSuccess(res, result, 'My complaints');
}

/** GET /api/complaints/map — markers for the public map. */
export async function mapPoints(req: Request, res: Response) {
  const query = validated<{ status?: ComplaintStatus; category?: ComplaintCategory }>(req, 'query');
  const points = await complaintService.mapPoints(query);
  return sendSuccess(res, { points }, 'Map points');
}

/** GET /api/complaints/stats — public counters. */
export async function stats(_req: Request, res: Response) {
  return sendSuccess(res, await complaintService.publicStats(), 'Statistics');
}

/** GET /api/complaints/:id — public detail (owner & admins see unmasked data). */
export async function getOne(req: Request, res: Response) {
  const { id } = validated<IdParams>(req, 'params');
  const detail = await complaintService.getDetail(id);
  const privileged = req.user && (req.user.role === 'ADMIN' || req.user.id === detail.user_id);
  const data = privileged ? detail : await complaintService.getPublicDetail(id);
  return sendSuccess(res, { complaint: data }, 'Complaint');
}

/** POST /api/complaints — multipart/form-data with optional "image". */
export async function create(req: Request, res: Response) {
  const input = validated<CreateComplaintInput>(req, 'body');
  const complaint = await complaintService.create(req.user!, input, req.file);
  return sendSuccess(res, { complaint }, 'Complaint submitted successfully', 201);
}

/** PATCH /api/complaints/:id — owner only, while pending. */
export async function update(req: Request, res: Response) {
  const { id } = validated<IdParams>(req, 'params');
  const input = validated<UpdateComplaintInput>(req, 'body');
  const complaint = await complaintService.updateByOwner(id, req.user!, input, req.file);
  return sendSuccess(res, { complaint }, 'Complaint updated');
}

/** DELETE /api/complaints/:id — owner (pending) or admin. Removes the Storage image too. */
export async function remove(req: Request, res: Response) {
  const { id } = validated<IdParams>(req, 'params');
  await complaintService.remove(id, req.user!);
  return sendSuccess(res, null, 'Complaint deleted');
}

/** GET /api/geocode/reverse?lat=&lng= — server-side Nominatim proxy. */
export async function geocodeReverse(req: Request, res: Response) {
  const { lat, lng } = validated<{ lat: number; lng: number }>(req, 'query');
  const address = await reverseGeocode(lat, lng, res.locals.lang as string);
  if (!address) throw ApiError.unavailable('Address lookup is unavailable right now');
  return sendSuccess(res, { address }, 'Address');
}

/** GET /api/geocode/search?q= — place search for the report form. */
export async function geocodeSearch(req: Request, res: Response) {
  const { q } = validated<{ q: string }>(req, 'query');
  const results = await searchPlaces(q, res.locals.lang as string);
  return sendSuccess(res, { results }, 'Places');
}
