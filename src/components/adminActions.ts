import { firstName } from '../lib/utils';
import { adminSetMember } from '../stores/profile';
import { toast, toastError } from '../stores/toast';
import type { Profile } from '../types';
import { confirmDialog } from './ui/Confirm';

/** App-admin action: grant or remove admin rights (asks first). */
export async function confirmSetAdmin(profile: Profile, value: boolean) {
  const ok = await confirmDialog({
    title: value ? `Make ${profile.full_name} an app admin?` : `Remove admin rights from ${profile.full_name}?`,
    body: value ? 'App admins can deactivate members, grant admin rights and delete any post or comment.' : 'They will become a regular member.',
    confirmLabel: value ? 'Make admin' : 'Remove admin',
    danger: !value,
  });
  if (!ok) return;
  try {
    await adminSetMember(profile.id, { is_admin: value });
    toast(value ? `${firstName(profile.full_name)} is now an admin` : 'Admin rights removed', 'success');
  } catch (e) {
    toastError(e);
  }
}

/** App-admin action: deactivate or reactivate an account (asks first). */
export async function confirmSetActive(profile: Profile, value: boolean) {
  const ok = await confirmDialog({
    title: value ? `Reactivate ${profile.full_name}?` : `Deactivate ${profile.full_name}?`,
    body: value
      ? 'They will be able to sign in and use the app again.'
      : "They won't be able to use the app or see any chats, posts or files until reactivated. Their messages stay.",
    confirmLabel: value ? 'Reactivate' : 'Deactivate',
    danger: !value,
  });
  if (!ok) return;
  try {
    await adminSetMember(profile.id, { active: value });
    toast(value ? 'Account reactivated' : 'Account deactivated', 'success');
  } catch (e) {
    toastError(e);
  }
}
