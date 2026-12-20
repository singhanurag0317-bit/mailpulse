import { APPLICATION_STATUSES, applicationCandidate, type ApplicationRecord } from '@mailpulse/shared';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { unauthorizedResponse, verifyRequestAccess } from '@/lib/auth';
import { isLiveMode } from '@/lib/env';
import { getSupabaseAdmin } from '@/lib/supabase';

const editable = z.object({
  company: z.string().trim().min(1).max(120),
  role: z.string().trim().min(1).max(160),
  status: z.enum(APPLICATION_STATUSES),
  notes: z.string().max(2000).default(''),
});
const create = editable.extend({ sourceThreadId: z.string().uuid().nullable().optional() });
const update = editable.extend({ id: z.string().uuid(), updatedAt: z.string().datetime({ offset: true }) });

function result(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}
function gate(req: NextRequest) {
  if (!verifyRequestAccess(req)) return unauthorizedResponse();
  if (!isLiveMode()) return result({ error: 'Connect MailPulse before saving applications.' }, 503);
  return null;
}
function dbError(error: { code?: string }) {
  if (error.code === '42P01' || error.code === 'PGRST205') return result({ error: 'The tracker database migration has not been applied. See the setup guide.' }, 503);
  if (error.code === '23505') return result({ error: 'This source email already has a tracked application.' }, 409);
  return result({ error: 'Could not complete the tracker request. Please retry.' }, 500);
}
function map(row: Record<string, unknown>): ApplicationRecord {
  return {
    id: String(row.id), company: String(row.company), role: String(row.role),
    status: row.status as ApplicationRecord['status'],
    sourceThreadId: row.source_thread_id ? String(row.source_thread_id) : null,
    evidence: row.evidence ? String(row.evidence) : null, notes: String(row.notes),
    history: row.history as ApplicationRecord['history'], updatedAt: String(row.updated_at),
  };
}

export async function GET(req: NextRequest) {
  const denied = gate(req); if (denied) return denied;
  const page = z.coerce.number().int().min(0).max(99999).safeParse(req.nextUrl.searchParams.get('page') || 0);
  if (!page.success) return result({ error: 'Invalid page' }, 400);
  const first = page.data * 100;
  const { data, error } = await getSupabaseAdmin().from('applications').select('*')
    .order('updated_at', { ascending: false }).order('id', { ascending: true }).range(first, first + 100);
  if (error) return dbError(error);
  return result({ applications: (data || []).slice(0, 100).map(map), hasMore: (data || []).length > 100 });
}

export async function POST(req: NextRequest) {
  const denied = gate(req); if (denied) return denied;
  const parsed = create.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return result({ error: 'Provide a valid company, role and status.' }, 400);
  const { sourceThreadId, ...fields } = parsed.data;
  const db = getSupabaseAdmin();
  let evidence: string | null = null;
  if (sourceThreadId) {
    const { data, error } = await db.from('email_threads').select('id,subject,snippet').eq('id', sourceThreadId).maybeSingle();
    if (error) return dbError(error);
    if (!data) return result({ error: 'Source email no longer exists.' }, 404);
    // Recompute evidence on the server. An email hint is not a confirmed status.
    const candidate = applicationCandidate(data.id, data.subject, data.snippet);
    if (!candidate) return result({ error: 'No current hiring signal found in this source. Add a manual record instead.' }, 409);
    evidence = candidate.evidence.slice(0, 160);
  }
  const { data, error } = await db.from('applications').insert({ ...fields, source_thread_id: sourceThreadId || null, evidence }).select('*').single();
  if (error) return dbError(error);
  return result({ application: map(data) }, 201);
}

export async function PATCH(req: NextRequest) {
  const denied = gate(req); if (denied) return denied;
  const parsed = update.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return result({ error: 'Invalid update' }, 400);
  const { id, updatedAt, ...fields } = parsed.data;
  // Compare-and-swap prevents a stale tab from silently overwriting a newer confirmation.
  const { data, error } = await getSupabaseAdmin().from('applications').update(fields)
    .eq('id', id).eq('updated_at', updatedAt).select('*').maybeSingle();
  if (error) return dbError(error);
  if (!data) return result({ error: 'This record changed or was removed. Reload before editing.' }, 409);
  return result({ application: map(data) });
}

export async function DELETE(req: NextRequest) {
  const denied = gate(req); if (denied) return denied;
  const parsed = z.string().uuid().safeParse(req.nextUrl.searchParams.get('id'));
  if (!parsed.success) return result({ error: 'Invalid application ID' }, 400);
  const stamp = z.string().datetime({ offset: true }).safeParse(req.nextUrl.searchParams.get('updatedAt'));
  if (!stamp.success) return result({ error: 'Missing record version' }, 400);
  const { data, error } = await getSupabaseAdmin().from('applications').delete().eq('id', parsed.data)
    .eq('updated_at', stamp.data).select('id').maybeSingle();
  if (error) return dbError(error);
  if (!data) return result({ error: 'Record changed or was removed. Reload before deleting.' }, 409);
  return result({ ok: true });
}
