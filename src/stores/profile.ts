import { supabase } from '../lib/supabase';
import { BUCKETS } from '../lib/config';
import { prepareAvatar } from '../lib/media';
import { removeObjects, uploadObject } from '../lib/storage';
import { uuid } from '../lib/utils';
import type { Profile } from '../types';
import { loadMyProfile, useAuth, usernameToEmail } from './auth';
import { upsertProfile } from './team';

async function currentUserId(): Promise<string> {
  const id = useAuth.getState().session?.user.id ?? (await supabase.auth.getSession()).data.session?.user.id;
  if (!id) throw new Error('You are signed out');
  return id;
}

/** Upload a new profile photo and save it on the profile. */
export async function uploadMyAvatar(file: File): Promise<Profile> {
  const me = await currentUserId();
  const blob = await prepareAvatar(file);
  const path = `${me}/${uuid()}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`;
  await uploadObject(BUCKETS.avatars, path, blob, blob.type);
  const old = useAuth.getState().profile?.avatar_path;
  const { data, error } = await supabase.from('fc_profiles').update({ avatar_path: path }).eq('id', me).select().single();
  if (error) {
    void removeObjects(BUCKETS.avatars, [path]);
    throw error;
  }
  const profile = data as Profile;
  upsertProfile(profile);
  if (!useAuth.getState().profile) await loadMyProfile();
  if (old && old !== path) void removeObjects(BUCKETS.avatars, [old]);
  return profile;
}

export async function removeMyAvatar(): Promise<void> {
  const me = await currentUserId();
  const old = useAuth.getState().profile?.avatar_path;
  const { data, error } = await supabase.from('fc_profiles').update({ avatar_path: null }).eq('id', me).select().single();
  if (error) throw error;
  upsertProfile(data as Profile);
  if (old) void removeObjects(BUCKETS.avatars, [old]);
}

export type ProfilePatch = Partial<
  Pick<Profile, 'full_name' | 'company' | 'role' | 'joining_date' | 'gender' | 'bio' | 'is_private' | 'presence' | 'status_text'>
>;

export async function updateMyProfile(patch: ProfilePatch): Promise<Profile> {
  const me = await currentUserId();
  const { data, error } = await supabase.from('fc_profiles').update(patch).eq('id', me).select().single();
  if (error) throw error;
  const profile = data as Profile;
  upsertProfile(profile);
  return profile;
}

/** Re-checks the current password first (also satisfies "secure password change"). */
export async function changePassword(current: string, next: string): Promise<void> {
  const username = useAuth.getState().profile?.username;
  if (!username) throw new Error('You are signed out');
  const check = await supabase.auth.signInWithPassword({ email: usernameToEmail(username), password: current });
  if (check.error) throw new Error('Your current password is not correct');
  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) throw error;
}

export async function adminSetMember(userId: string, patch: { active?: boolean; is_admin?: boolean }) {
  const { error } = await supabase.rpc('fc_admin_set_member', {
    p_user: userId,
    p_active: patch.active ?? null,
    p_is_admin: patch.is_admin ?? null,
  });
  if (error) throw error;
  const { data } = await supabase.from('fc_profiles').select('*').eq('id', userId).maybeSingle();
  if (data) upsertProfile(data as Profile);
}
