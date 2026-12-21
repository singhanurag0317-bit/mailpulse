import { testDevicePush, pushConfigured, validateAndroidRegistration } from '@/lib/push';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { unauthorizedResponse, verifyRequestAccess } from '@/lib/auth';
import { isLiveMode } from '@/lib/env';
import { getSupabaseAdmin } from '@/lib/supabase';

const RegisterSchema = z.object({
  token: z.string().min(10),
  platform: z.enum(['android', 'web']).default('android'),
  label: z.string().optional(),
});

export async function POST(req: NextRequest) {
  if (!verifyRequestAccess(req)) return unauthorizedResponse();
  const parsed = RegisterSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid device token payload' }, { status: 400 });
  }

  if (!isLiveMode() || !pushConfigured()) {
    return NextResponse.json({ ok: false, error: 'Server push setup is incomplete.' }, { status: 503 });
  }

  if (parsed.data.platform === 'android' &&
      !await validateAndroidRegistration(parsed.data.token).catch(() => false)) {
    return NextResponse.json({ ok: false, error: 'Firebase could not verify this registration.' }, { status: 502 });
  }

  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from('push_devices').upsert(
    {
      token: parsed.data.token,
      platform: parsed.data.platform,
      label: parsed.data.label || null,
      last_seen_at: new Date().toISOString(),
    },
    { onConflict: 'token' }
  );

  if (error) return NextResponse.json({ error: 'Unable to register this device.' }, { status: 500 });
  return NextResponse.json({ ok: true });
}

async function managePhone(req: NextRequest, remove: boolean) {
  if (!verifyRequestAccess(req)) return unauthorizedResponse();
  const parsed = RegisterSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || parsed.data.platform !== 'android') return NextResponse.json({ok:false}, {status:400});
  if (!isLiveMode()) return NextResponse.json({ok:false}, {status:503});
  const { token } = parsed.data;
  try {
    if (remove) {
      const { error } = await getSupabaseAdmin().from('push_devices').delete()
        .eq('platform', 'android').eq('token', token);
      if (error) throw error;
    } else if (!(await testDevicePush(token)).sent) {
      return NextResponse.json({ok:false}, {status:422});
    }
    return NextResponse.json({ok:true});
  } catch {
    return NextResponse.json({ok:false}, {status:503});
  }
}

export async function PATCH(req: NextRequest) { return managePhone(req, false); }
export async function DELETE(req: NextRequest) { return managePhone(req, true); }
