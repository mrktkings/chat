import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { useAuth } from '../stores/auth';
import { removeMyAvatar, updateMyProfile, uploadMyAvatar } from '../stores/profile';
import { toast, toastError } from '../stores/toast';
import type { Gender } from '../types';
import { Avatar } from './Avatar';
import { Button, Field, Input, Segmented, Spinner, Textarea } from './ui';
import { Modal } from './ui/Modal';

interface FormState {
  full_name: string;
  company: string;
  role: string;
  joining_date: string;
  gender: Gender | null;
  bio: string;
}

type Errors = Partial<Record<keyof FormState, string>>;

export function EditProfileModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const profile = useAuth((s) => s.profile);
  const [form, setForm] = useState<FormState>({ full_name: '', company: '', role: '', joining_date: '', gender: null, bio: '' });
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open || !profile) return;
    setForm({
      full_name: profile.full_name,
      company: profile.company ?? '',
      role: profile.role ?? '',
      joining_date: profile.joining_date ?? '',
      gender: profile.gender,
      bio: profile.bio ?? '',
    });
    setErrors({});
    setBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const validate = (): Errors => {
    const e: Errors = {};
    if (!form.full_name.trim()) e.full_name = 'Enter your full name';
    if (!form.company.trim()) e.company = 'Enter your company';
    if (!form.gender) e.gender = 'Choose one';
    return e;
  };

  const save = async (ev?: FormEvent) => {
    ev?.preventDefault();
    const e = validate();
    setErrors(e);
    const first = (Object.keys(e) as Array<keyof FormState>)[0];
    if (first) {
      document.getElementById(`ep-${first}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      await updateMyProfile({
        full_name: form.full_name.trim(),
        company: form.company.trim(),
        role: form.role.trim() || null,
        joining_date: form.joining_date || null,
        gender: form.gender,
        bio: form.bio.trim() || null,
      });
      toast('Profile saved', 'success');
      onClose();
    } catch (err) {
      toastError(err, 'Could not save your profile');
      setBusy(false);
    }
  };

  const changePhoto = async (file: File) => {
    setPhotoBusy(true);
    try {
      await uploadMyAvatar(file);
      toast('Photo updated', 'success');
    } catch (err) {
      toastError(err, 'Could not update your photo');
    } finally {
      setPhotoBusy(false);
    }
  };

  const removePhoto = async () => {
    setPhotoBusy(true);
    try {
      await removeMyAvatar();
    } catch (err) {
      toastError(err, 'Could not remove your photo');
    } finally {
      setPhotoBusy(false);
    }
  };

  const err = (k: keyof FormState) => errors[k] ?? null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit profile"
      size="lg"
      dismissible={!busy}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={busy}>
            Save changes
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void save(e)} className="flex flex-col gap-5" noValidate>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="relative shrink-0 rounded-full"
            aria-label="Change profile photo"
            disabled={photoBusy}
          >
            <Avatar profile={profile} size={80} />
            <span className="absolute bottom-0 right-0 grid size-7 place-items-center rounded-full bg-brand text-on-brand ring-2 ring-surface">
              <Camera className="size-3.5" aria-hidden="true" />
            </span>
            {photoBusy && (
              <span className="absolute inset-0 grid place-items-center rounded-full bg-black/45 text-white">
                <Spinner label="Saving photo" />
              </span>
            )}
          </button>
          <div className="flex flex-col items-start gap-1">
            <Button variant="ghost" size="sm" onClick={() => fileRef.current?.click()} disabled={photoBusy}>
              <Camera className="size-4" aria-hidden="true" /> {profile?.avatar_path ? 'Change photo' : 'Add photo'}
            </Button>
            {profile?.avatar_path && (
              <Button variant="ghost" size="sm" className="text-danger hover:text-danger" onClick={() => void removePhoto()} disabled={photoBusy}>
                <Trash2 className="size-4" aria-hidden="true" /> Remove photo
              </Button>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void changePhoto(f);
            }}
          />
        </div>

        <Field label="Full name" htmlFor="ep-full_name" error={err('full_name')} required>
          <Input
            id="ep-full_name"
            value={form.full_name}
            onChange={(e) => update('full_name', e.target.value)}
            autoComplete="name"
            maxLength={80}
            invalid={Boolean(err('full_name'))}
            data-autofocus
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Company" htmlFor="ep-company" error={err('company')} required>
            <Input
              id="ep-company"
              value={form.company}
              onChange={(e) => update('company', e.target.value)}
              autoComplete="organization"
              maxLength={80}
              invalid={Boolean(err('company'))}
            />
          </Field>
          <Field
            label={
              <>
                Role <span className="font-normal text-ink-3">(optional)</span>
              </>
            }
            htmlFor="ep-role"
            error={err('role')}
          >
            <Input
              id="ep-role"
              value={form.role}
              onChange={(e) => update('role', e.target.value)}
              autoComplete="organization-title"
              maxLength={80}
              invalid={Boolean(err('role'))}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={
              <>
                Joining date <span className="font-normal text-ink-3">(optional)</span>
              </>
            }
            htmlFor="ep-joining_date"
            error={err('joining_date')}
          >
            <Input
              id="ep-joining_date"
              type="date"
              value={form.joining_date}
              max={`${new Date().getFullYear() + 1}-12-31`}
              onChange={(e) => update('joining_date', e.target.value)}
              invalid={Boolean(err('joining_date'))}
            />
          </Field>
          <Field label="Gender" htmlFor="ep-gender" error={err('gender')} required>
            <div id="ep-gender" tabIndex={-1} className="outline-none">
              <Segmented<Gender>
                label="Gender"
                value={form.gender}
                onChange={(v) => update('gender', v)}
                invalid={Boolean(err('gender'))}
                options={[
                  { value: 'male', label: 'Male' },
                  { value: 'female', label: 'Female' },
                ]}
              />
            </div>
          </Field>
        </div>

        <Field label="About you" htmlFor="ep-bio" hint={`Optional · ${300 - form.bio.length} characters left`}>
          <Textarea
            id="ep-bio"
            value={form.bio}
            onChange={(e) => update('bio', e.target.value)}
            maxLength={300}
            rows={3}
            placeholder="A line about what you work on, or a fun fact"
          />
        </Field>
        <p className="-mt-2 text-xs text-ink-3">Your username @{profile?.username} can't be changed.</p>
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}
