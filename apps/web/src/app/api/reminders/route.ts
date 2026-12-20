import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { unauthorizedResponse, verifyRequestAccess } from '@/lib/auth';
import { isLiveMode } from '@/lib/env';
import { getSupabaseAdmin } from '@/lib/supabase';

function safeLink(value: string, origin?: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (!origin || url.origin === origin);
  } catch { return false; }
}

const CreateReminderSchema = z.object({
  threadId: z.string().uuid().nullable().optional(),
  accountEmail: z.string().email().max(254).optional(),
  title: z.string().trim().min(1).max(160),
  dueAt: z.string().datetime({ offset: true }),
  meetingUrl: z.string().url().refine(v => safeLink(v)).optional(),
  calendarUrl: z.string().url().refine(v => safeLink(v, 'https://calendar.google.com')).optional(),
});

export async function GET(req: NextRequest) {
  if (!verifyRequestAccess(req)) return unauthorizedResponse();

  if (!isLiveMode()) {
    return NextResponse.json({ mode: 'setup', reminders: [] });
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('reminders')
    .select('*')
    .order('due_at', { ascending: true });

  if (error) return NextResponse.json({ error: 'Reminder request could not be completed.' }, { status: 500 });

  return NextResponse.json({
    mode: 'live',
    reminders: (data || []).map((r) => ({
      id: r.id,
      threadId: r.thread_id,
      accountEmail: r.account_email,
      title: r.title,
      dueAt: r.due_at,
      meetingUrl: r.meeting_url,
      calendarUrl: r.calendar_url,
      completed: r.completed,
      createdAt: r.created_at,
    })),
  });
}

export async function POST(req: NextRequest) {
  if (!verifyRequestAccess(req)) return unauthorizedResponse();
  if (!isLiveMode()) {
    return NextResponse.json(
      { error: 'Connect Supabase first to save reminders.' },
      { status: 400 }
    );
  }

  const parsed = CreateReminderSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid reminder payload' }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('reminders')
    .insert({
      thread_id: parsed.data.threadId ?? null,
      account_email: parsed.data.accountEmail ?? null,
      title: parsed.data.title,
      due_at: parsed.data.dueAt,
      meeting_url: parsed.data.meetingUrl ?? null,
      calendar_url: parsed.data.calendarUrl ?? null,
    })
    .select('*')
    .single();

  if (error) return NextResponse.json({ error: 'Reminder request could not be completed.' }, { status: 500 });
  return NextResponse.json({
    mode: 'live',
    reminder: {
      id: data.id,
      threadId: data.thread_id,
      accountEmail: data.account_email,
      title: data.title,
      dueAt: data.due_at,
      meetingUrl: data.meeting_url,
      calendarUrl: data.calendar_url,
      completed: data.completed,
      createdAt: data.created_at,
    },
  });
}

export async function PATCH(req: NextRequest) {
  if (!verifyRequestAccess(req)) return unauthorizedResponse();
  if (!isLiveMode()) return NextResponse.json({ error: 'Not connected.' }, { status: 400 });

  const parsed = z.object({ id: z.string().uuid(), completed: z.boolean() }).safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid reminder update' }, { status: 400 });
  const body = parsed.data;

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('reminders')
    .update({ completed: body.completed })
    .eq('id', body.id).select('id').maybeSingle();

  if (error) return NextResponse.json({ error: 'Reminder request could not be completed.' }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Reminder not found.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  if (!verifyRequestAccess(req)) return unauthorizedResponse();
  if (!isLiveMode()) return NextResponse.json({ error: 'Not connected.' }, { status: 400 });

  const id = req.nextUrl.searchParams.get('id');
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: 'Invalid reminder id' }, { status: 400 });

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from('reminders').delete().eq('id', id).select('id').maybeSingle();
  if (error) return NextResponse.json({ error: 'Reminder request could not be completed.' }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Reminder not found.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
