'use client';

import React, { useState } from 'react';
import { KeyRound, ShieldAlert, UserCheck } from 'lucide-react';
import {
  ChangePasswordSchema,
  SuperuserResetPasswordSchema,
  type UserProfile,
} from '@/lib/schemas';
import { useClinicSession } from '@/hooks/useClinicSession';
import { getClinicRepository } from '@/lib/services/clinic-repository';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Field, SelectInput, TextInput } from '@/components/ui/Field';
import { useToast } from '@/components/ui/ToastProvider';

interface ProfileAndPasswordProps {
  visibleUsers: UserProfile[];
  onChanged: () => Promise<void>;
}

export function ProfileAndPassword({
  visibleUsers,
  onChanged,
}: ProfileAndPasswordProps) {
  const { session, refreshSession } = useClinicSession();
  const { pushToast } = useToast();
  const profile = session.profile;
  const patient = session.patientDetail;

  // Patient self-profile edit
  const [patName, setPatName] = useState(patient?.full_name ?? profile?.full_name ?? '');
  const [patPhone, setPatPhone] = useState(patient?.phone ?? '');
  const [patAddress, setPatAddress] = useState(patient?.address ?? '');
  const [patAllergies, setPatAllergies] = useState(patient?.allergies ?? '');
  const [patSkin, setPatSkin] = useState(patient?.skin_type ?? '');
  const [confirmProfile, setConfirmProfile] = useState(false);

  // Own password change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [confirmOwnPwd, setConfirmOwnPwd] = useState(false);

  // Superuser reset target password
  const [targetUserId, setTargetUserId] = useState(
    visibleUsers.find((u) => u.id !== profile?.id)?.id ?? '',
  );
  const [suNewPassword, setSuNewPassword] = useState('');
  const [suConfirmPassword, setSuConfirmPassword] = useState('');
  const [confirmSuReset, setConfirmSuReset] = useState(false);

  const [busy, setBusy] = useState(false);

  if (!profile) return null;

  const handleSavePatientProfile = async () => {
    setBusy(true);
    try {
      await getClinicRepository().updateOwnPatientProfile(profile.id, {
        full_name: patName.trim(),
        phone: patPhone.trim(),
        address: patAddress.trim(),
        allergies: patAllergies.trim() || 'Tidak ada',
        skin_type: patSkin.trim() || 'Normal',
      });
      pushToast('Profil pribadi berhasil diperbarui.', 'success');
      setConfirmProfile(false);
      await refreshSession();
      await onChanged();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Gagal update profil.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleChangeOwnPassword = async () => {
    const parsed = ChangePasswordSchema.safeParse({
      current_password: currentPassword,
      new_password: newPassword,
      confirm_password: confirmPassword,
    });
    if (!parsed.success) {
      pushToast(
        parsed.error.issues[0]?.message ?? 'Password baru tidak memenuhi syarat.',
        'error',
      );
      setConfirmOwnPwd(false);
      return;
    }

    setBusy(true);
    try {
      const rateRes = await fetch('/api/auth/reset-password', { method: 'POST' });
      if (!rateRes.ok) {
        const body = (await rateRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? 'Batas reset password tercapai.');
      }

      await getClinicRepository().changeOwnPassword(profile.id, parsed.data);
      pushToast('Password Anda berhasil diubah.', 'success');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setConfirmOwnPwd(false);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal mengubah password.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSuperuserReset = async () => {
    const parsed = SuperuserResetPasswordSchema.safeParse({
      target_user_id: targetUserId,
      new_password: suNewPassword,
      confirm_password: suConfirmPassword,
    });
    if (!parsed.success) {
      pushToast(
        parsed.error.issues[0]?.message ?? 'Input reset password tidak valid.',
        'error',
      );
      setConfirmSuReset(false);
      return;
    }

    setBusy(true);
    try {
      await getClinicRepository().superuserResetPassword(profile.role, parsed.data);
      pushToast('Password akun target berhasil direset.', 'success');
      setSuNewPassword('');
      setSuConfirmPassword('');
      setConfirmSuReset(false);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Gagal mereset password akun.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const targetUser = visibleUsers.find((u) => u.id === targetUserId);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Own Profile & Password */}
      <div className="lg:col-span-6 space-y-6">
        {profile.role === 'patient' && patient && (
          <div className="bg-surface border border-hairline rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-hairline flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-accent" />
              <h2 className="font-display text-xl font-semibold">
                Biodata Pasien ({patient.mr_number})
              </h2>
            </div>
            <div className="p-6 space-y-4">
              <Field label="Nama Lengkap" required>
                <TextInput value={patName} onChange={(e) => setPatName(e.target.value)} />
              </Field>
              <Field label="No. WhatsApp / Telepon" required>
                <TextInput value={patPhone} onChange={(e) => setPatPhone(e.target.value)} />
              </Field>
              <Field label="Alamat">
                <TextInput
                  value={patAddress}
                  onChange={(e) => setPatAddress(e.target.value)}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Tipe Kulit">
                  <TextInput value={patSkin} onChange={(e) => setPatSkin(e.target.value)} />
                </Field>
                <Field label="Alergi">
                  <TextInput
                    value={patAllergies}
                    onChange={(e) => setPatAllergies(e.target.value)}
                  />
                </Field>
              </div>
            </div>
            <div className="px-6 py-3.5 border-t border-hairline bg-subtle/25 flex justify-end">
              <Button onClick={() => setConfirmProfile(true)}>Simpan Profil Saya</Button>
            </div>
          </div>
        )}

        <div className="bg-surface border border-hairline rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-hairline flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-accent" />
            <h2 className="font-display text-xl font-semibold">
              Akun &amp; Password
            </h2>
          </div>
          <div className="p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl bg-subtle/60 border border-hairline p-3.5 text-xs">
              <div>
                <p className="text-ink-muted">Username</p>
                <p className="font-semibold mt-0.5">
                  {profile.username ? `@${profile.username}` : '-'}
                </p>
              </div>
              <div>
                <p className="text-ink-muted">Email</p>
                <p className="font-semibold mt-0.5 truncate">{profile.email}</p>
              </div>
              <div>
                <p className="text-ink-muted">No. HP</p>
                <p className="font-semibold mt-0.5 tabular-nums">
                  {profile.phone || '-'}
                </p>
              </div>
            </div>
            <Field label="Password Saat Ini" required>
              <TextInput
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
            </Field>
            <Field label="Password Baru" required>
              <TextInput
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </Field>
            <Field label="Konfirmasi Password Baru" required>
              <TextInput
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </Field>
          </div>
          <div className="px-6 py-3.5 border-t border-hairline bg-subtle/25 flex justify-end">
            <Button onClick={() => setConfirmOwnPwd(true)}>Perbarui Password</Button>
          </div>
        </div>
      </div>

      {/* Superuser Cross-Account Password Reset */}
      {profile.role === 'superuser' && (
        <div className="lg:col-span-6 bg-surface border border-hairline rounded-2xl overflow-hidden h-fit">
          <div className="px-6 py-4 border-b border-hairline flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-accent" />
            <h2 className="font-display text-xl font-semibold">
              Reset Password Akun
            </h2>
          </div>
          <div className="p-6 space-y-4">
            <Field label="Pilih Akun Pengguna" required>
              <SelectInput
                value={targetUserId}
                onChange={(e) => setTargetUserId(e.target.value)}
              >
                {visibleUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    [{u.role.toUpperCase()}] {u.full_name} — {u.email}
                  </option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Password Baru" required>
              <TextInput
                type="password"
                value={suNewPassword}
                onChange={(e) => setSuNewPassword(e.target.value)}
              />
            </Field>
            <Field label="Konfirmasi Password Baru" required>
              <TextInput
                type="password"
                value={suConfirmPassword}
                onChange={(e) => setSuConfirmPassword(e.target.value)}
              />
            </Field>
          </div>
          <div className="px-6 py-3.5 border-t border-hairline bg-subtle/25 flex justify-end">
            <Button
              variant="danger"
              disabled={!targetUserId}
              onClick={() => setConfirmSuReset(true)}
            >
              Reset Password Akun Terpilih
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmProfile}
        title="Simpan Profil?"
        loading={busy}
        onConfirm={handleSavePatientProfile}
        onCancel={() => setConfirmProfile(false)}
      />

      <ConfirmDialog
        open={confirmOwnPwd}
        title="Ubah Password?"
        loading={busy}
        onConfirm={handleChangeOwnPassword}
        onCancel={() => setConfirmOwnPwd(false)}
      />

      <ConfirmDialog
        open={confirmSuReset}
        title="Reset Password Akun?"
        variant="danger"
        summary={
          targetUser
            ? [
                { label: 'Akun Target', value: targetUser.full_name },
                { label: 'Email', value: targetUser.email },
                { label: 'Role', value: targetUser.role.toUpperCase() },
              ]
            : undefined
        }
        loading={busy}
        onConfirm={handleSuperuserReset}
        onCancel={() => setConfirmSuReset(false)}
      />
    </div>
  );
}
