import { DEFAULT_PRIORITY_RULES } from '@mailpulse/shared';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { unauthorizedResponse, verifyRequestAccess } from '@/lib/auth';
import { isLiveMode } from '@/lib/env';
import { getSupabaseAdmin } from '@/lib/supabase';

const CreateRuleSchema = z.object({
  type: z.enum(['vip_sender', 'vip_domain', 'keyword']),
  pattern: z.string().min(2),
  label: z.string().min(1),
  category: z.enum(['INTERVIEW', 'JOB', 'WORK', 'CLIENT', 'FINANCE', 'SECURITY', 'GENERAL']),
  weight: z.number().min(-100).max(100),
  enabled: z.boolean().optional().default(true),
});

export async function GET(req: NextRequest) {
  if (!verifyRequestAccess(req)) return unauthorizedResponse();

  if (!isLiveMode()) {
    return NextResponse.json({ mode: 'setup', rules: DEFAULT_PRIORITY_RULES });
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('priority_rules')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    mode: 'live',
    rules: (data || []).map((r) => ({
      id: r.id,
      type: r.type,
      pattern: r.pattern,
      label: r.label,
      category: r.category,
      weight: r.weight,
      enabled: r.enabled,
      createdAt: r.created_at,
    })),
  });
}

export async function POST(req: NextRequest) {
  if (!verifyRequestAccess(req)) return unauthorizedResponse();
  if (!isLiveMode()) {
    return NextResponse.json(
      { error: 'Connect Supabase first to save custom rules.' },
      { status: 400 }
    );
  }

  const parsed = CreateRuleSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid rule payload' }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('priority_rules')
    .insert(parsed.data)
    .select('*')
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({
    mode: 'live',
    rule: {
      id: data.id,
      type: data.type,
      pattern: data.pattern,
      label: data.label,
      category: data.category,
      weight: data.weight,
      enabled: data.enabled,
      createdAt: data.created_at,
    },
  });
}

export async function DELETE(req: NextRequest) {
  if (!verifyRequestAccess(req)) return unauthorizedResponse();
  if (!isLiveMode()) return NextResponse.json({ error: 'Not connected.' }, { status: 400 });

  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing rule id' }, { status: 400 });

  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from('priority_rules').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
