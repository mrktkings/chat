import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeft, Camera, Users } from 'lucide-react';
import { createGroup, openDirectWith } from '../../stores/chat';
import { toastError } from '../../stores/toast';
import { Modal } from '../ui/Modal';
import { Button, Field, IconButton, Input } from '../ui';
import { PeoplePicker, SelectedChips } from '../PeoplePicker';

type Step = 'pick' | 'members' | 'details';

/** `group` opens straight on "pick group members" (e.g. the New group shortcut on Home). */
export function NewChatModal({ open, onClose, group }: { open: boolean; onClose: () => void; group?: boolean }) {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>('pick');
  const [selected, setSelected] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setStep(group ? 'members' : 'pick');
      setSelected([]);
      setTitle('');
      setPhoto(null);
      setBusy(false);
      setTitleError(null);
    }
  }, [open, group]);

  useEffect(() => {
    if (!photo) {
      setPhotoUrl(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const openDirect = async (userId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const id = await openDirectWith(userId);
      onClose();
      navigate(`/chats/${id}`);
    } catch (e) {
      toastError(e, 'Could not open the chat');
      setBusy(false);
    }
  };

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const create = async () => {
    if (!title.trim()) {
      setTitleError('Give your group a name');
      return;
    }
    setBusy(true);
    try {
      const id = await createGroup(title.trim(), selected, photo);
      onClose();
      navigate(`/chats/${id}`);
    } catch (e) {
      toastError(e, 'Could not create the group');
      setBusy(false);
    }
  };

  const titleText = step === 'pick' ? 'New chat' : step === 'members' ? 'Add group members' : 'New group';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          {step !== 'pick' && (
            <IconButton label="Back" size="sm" className="-ml-2" onClick={() => setStep(step === 'details' ? 'members' : 'pick')}>
              <ArrowLeft />
            </IconButton>
          )}
          {titleText}
        </span>
      }
      size="md"
      dismissible={!busy}
      footer={
        step === 'members' ? (
          <Button onClick={() => setStep('details')} disabled={selected.length === 0}>
            Next{selected.length ? ` (${selected.length})` : ''}
          </Button>
        ) : step === 'details' ? (
          <Button onClick={() => void create()} loading={busy}>
            Create group
          </Button>
        ) : undefined
      }
    >
      {step === 'pick' && (
        <div className="flex flex-col">
          <button
            type="button"
            onClick={() => setStep('members')}
            className="-mx-2 mb-2 flex items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-surface-2"
          >
            <span className="grid size-[42px] place-items-center rounded-full bg-brand text-on-brand">
              <Users className="size-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-[15px] font-semibold text-ink">New group</span>
              <span className="block text-[13px] text-ink-3">Chat with several people at once</span>
            </span>
          </button>
          <PeoplePicker mode="single" onPick={(id) => void openDirect(id)} autoFocus privateHint="Private account — they'll get a message request" />
        </div>
      )}

      {step === 'members' && (
        <div className="flex flex-col gap-3">
          <SelectedChips ids={selected} onRemove={toggle} />
          <PeoplePicker mode="multi" selected={selected} onPick={toggle} autoFocus privateHint="Private account — they'll get an invite to join" />
        </div>
      )}

      {step === 'details' && (
        <div className="flex flex-col gap-5 pt-2">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-dashed border-line bg-surface-2 text-ink-3 hover:border-brand-text hover:text-brand-text"
              aria-label="Add group photo"
            >
              {photoUrl ? <img src={photoUrl} alt="" className="size-full object-cover" /> : <Camera className="size-7" aria-hidden="true" />}
            </button>
            <div>
              <p className="text-sm font-medium text-ink">Group photo</p>
              <p className="text-[13px] text-ink-3">Optional</p>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) setPhoto(f);
              }}
            />
          </div>
          <Field label="Group name" htmlFor="group-title" error={titleError} required>
            <Input
              id="group-title"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setTitleError(null);
              }}
              maxLength={80}
              placeholder="e.g. Design team"
              data-autofocus
              invalid={!!titleError}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void create();
              }}
            />
          </Field>
          <div>
            <p className="mb-2 text-sm font-medium text-ink">Members ({selected.length + 1})</p>
            <SelectedChips ids={selected} onRemove={toggle} />
          </div>
        </div>
      )}
    </Modal>
  );
}
