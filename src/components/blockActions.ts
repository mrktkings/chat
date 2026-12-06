import { setBlocked } from '../stores/blocks';
import { toast, toastError } from '../stores/toast';
import { confirmDialog } from './ui/Confirm';

/** Ask first, then block. Resolves true when the person is now blocked. */
export async function askToBlock(userId: string, name: string): Promise<boolean> {
  const ok = await confirmDialog({
    title: `Block ${name}?`,
    body: "They won't be able to message you or add you to groups, and they won't be notified. You can unblock them any time in Settings.",
    confirmLabel: 'Block',
    danger: true,
  });
  if (!ok) return false;
  try {
    await setBlocked(userId, true);
    toast(`${name} is blocked`);
    return true;
  } catch (e) {
    toastError(e, 'Could not block');
    return false;
  }
}

export async function unblockPerson(userId: string, name: string): Promise<boolean> {
  try {
    await setBlocked(userId, false);
    toast(`${name} is unblocked`, 'success');
    return true;
  } catch (e) {
    toastError(e, 'Could not unblock');
    return false;
  }
}
