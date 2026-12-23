import { randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { AccountInputSchema, type UserProfile } from '@/lib/schemas';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createTimedFetch, getServerSupabaseUrl } from '@/lib/supabase/fetch';
import { buildDefaultUsername, normalizePhone, normalizeUsername } from '@/lib/utils/identifier';

function createAdminClient() {
  const url = getServerSupabaseUrl();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if (!url || !serviceKey) {
    return null;
  }
  return createClient(url, serviceKey, {
    global: { fetch: createTimedFetch(10_000) },
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function requireAdminOrSuperuser() {
  const sb = await createServerSupabaseClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) {
    return { error: NextResponse.json({ error: 'Sesi tidak valid.' }, { status: 401 }) };
  }
  const { data: requesterProfile } = await sb
    .from('users_profile')
    .select('*')
    .eq('auth_user_id', user.id)
    .single();
  const profile = requesterProfile as UserProfile | null;
  if (!profile || !profile.is_active || (profile.role !== 'superuser' && profile.role !== 'admin')) {
    return { error: NextResponse.json({ error: 'Akses ditolak.' }, { status: 403 }) };
  }
  return { profile };
}

export async function POST(request: NextRequest) {
  try {
    const authCheck = await requireAdminOrSuperuser();
    if ('error' in authCheck) return authCheck.error;

    const adminClient = createAdminClient();
    if (!adminClient) {
      return NextResponse.json(
        { error: 'SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server.' },
        { status: 500 },
      );
    }

    const body: unknown = await request.json();
    const parsed = AccountInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Data akun tidak valid.' },
        { status: 400 },
      );
    }

    const data = parsed.data;
    if (authCheck.profile.role === 'admin' && data.role === 'superuser') {
      return NextResponse.json(
        { error: 'Admin tidak memiliki izin membuat akun Superuser.' },
        { status: 403 },
      );
    }

    if (!data.password || data.password.length < 8) {
      return NextResponse.json(
        { error: 'Password minimal 8 karakter wajib diisi untuk akun baru.' },
        { status: 400 },
      );
    }

    const email = data.email.trim().toLowerCase();
    const username = data.username?.trim()
      ? normalizeUsername(data.username)
      : buildDefaultUsername(email, data.full_name);
    const phone = data.phone ? normalizePhone(data.phone) : '';

    const { data: existingUsername } = await adminClient
      .from('users_profile')
      .select('id')
      .ilike('username', username)
      .maybeSingle();

    if (existingUsername) {
      return NextResponse.json({ error: 'Username sudah digunakan akun lain.' }, { status: 409 });
    }

    const { data: authData, error: authErr } = await adminClient.auth.admin.createUser({
      email,
      password: data.password,
      email_confirm: true,
    });

    if (authErr || !authData.user) {
      return NextResponse.json(
        { error: authErr?.message ?? 'Gagal membuat user Auth.' },
        { status: 400 },
      );
    }

    const menuOrder =
      data.role === 'patient'
        ? ['dashboard', 'appointment', 'transaction', 'settings']
        : data.role === 'nurse'
          ? ['dashboard', 'appointment', 'staff_fees', 'settings']
          : data.role === 'marketing'
            ? ['dashboard', 'appointment', 'transaction', 'staff_fees', 'master', 'settings']
            : ['dashboard', 'appointment', 'transaction', 'staff_fees', 'reports', 'master', 'users', 'settings'];

    const { data: createdProfile, error: profErr } = await adminClient
      .from('users_profile')
      .insert({
        auth_user_id: authData.user.id,
        full_name: data.full_name.trim(),
        username,
        email,
        phone,
        address: data.address.trim(),
        role: data.role,
        is_hidden: data.role === 'superuser',
        menu_order: menuOrder,
        is_active: data.is_active,
      })
      .select('*')
      .single();

    if (profErr || !createdProfile) {
      await adminClient.auth.admin.deleteUser(authData.user.id);
      return NextResponse.json(
        { error: profErr?.message ?? 'Gagal menyimpan profil user.' },
        { status: 400 },
      );
    }

    const profileId = (createdProfile as UserProfile).id;
    let detailErr: { message?: string } | null = null;

    if (data.role === 'doctor') {
      const { error } = await adminClient.from('doctors_detail').insert({
        user_id: profileId,
        str_number: 'STR-PENDING',
        sip_number: 'SIP-PENDING',
        specialization: 'Estetika Medis',
        competencies: [],
        phone: phone || '08000000000',
        email,
        is_active: data.is_active,
      });
      detailErr = error;
    } else if (data.role === 'admin') {
      const { error } = await adminClient.from('admins_detail').insert({
        user_id: profileId,
        position: 'Staf Klinik',
        shift: 'Pagi (08:30 - 16:30 WIB)',
        phone: phone || '08000000000',
        email,
        is_active: data.is_active,
      });
      detailErr = error;
    } else if (data.role === 'nurse') {
      const { error } = await adminClient.from('nurses_detail').insert({
        user_id: profileId,
        full_name: data.full_name.trim(),
        str_number: 'STR-PENDING',
        shift: 'Pagi (08:30 - 16:30 WIB)',
        phone: phone || '08000000000',
        email,
        address: data.address.trim(),
        is_active: data.is_active,
      });
      detailErr = error;
    } else if (data.role === 'marketing') {
      const refCode = `MKT-${randomUUID().slice(0, 6).toUpperCase()}`;
      const { error } = await adminClient.from('marketers_detail').insert({
        user_id: profileId,
        full_name: data.full_name.trim(),
        referral_code: refCode,
        phone: phone || '08000000000',
        email,
        address: data.address.trim(),
        default_patient_fee: 100000,
        is_active: data.is_active,
      });
      detailErr = error;
    } else if (data.role === 'patient') {
      const year = new Date().getFullYear();
      const suffix = randomUUID().slice(0, 6).toUpperCase();
      const { error } = await adminClient.from('patients_detail').insert({
        user_id: profileId,
        mr_number: `RM-${year}-${suffix}`,
        birth_date: '1995-01-01',
        gender: 'P',
        phone: phone || '08000000000',
        address: data.address.trim(),
        allergies: 'Tidak ada',
        skin_type: 'Normal',
        clinical_notes: '',
        is_active: data.is_active,
      });
      detailErr = error;
    }

    if (detailErr) {
      await adminClient.from('users_profile').delete().eq('id', profileId);
      await adminClient.auth.admin.deleteUser(authData.user.id);
      return NextResponse.json(
        { error: detailErr.message ?? 'Gagal menyimpan detail akun.' },
        { status: 500 },
      );
    }

    return NextResponse.json({ profile: createdProfile }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal membuat akun.' },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const authCheck = await requireAdminOrSuperuser();
    if ('error' in authCheck) return authCheck.error;

    const id = request.nextUrl.searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'ID user wajib diisi.' }, { status: 400 });
    }
    if (id === authCheck.profile.id) {
      return NextResponse.json(
        { error: 'Tidak dapat menghapus akun yang sedang aktif.' },
        { status: 400 },
      );
    }

    const adminClient = createAdminClient();
    if (!adminClient) {
      return NextResponse.json(
        { error: 'SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di server.' },
        { status: 500 },
      );
    }

    const { data: target } = await adminClient
      .from('users_profile')
      .select('*')
      .eq('id', id)
      .single();

    const targetProfile = target as UserProfile | null;
    if (!targetProfile) {
      return NextResponse.json({ ok: true });
    }

    if (
      authCheck.profile.role === 'admin' &&
      (targetProfile.is_hidden || targetProfile.role === 'superuser')
    ) {
      return NextResponse.json(
        { error: 'Admin tidak memiliki izin menghapus akun Superuser.' },
        { status: 403 },
      );
    }

    const { error: delAuthErr } = await adminClient.auth.admin.deleteUser(
      targetProfile.auth_user_id,
    );
    if (delAuthErr) {
      return NextResponse.json({ error: delAuthErr.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal menghapus akun.' },
      { status: 500 },
    );
  }
}
