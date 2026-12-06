import { create } from 'zustand';
import { Modal } from './Modal';
import { Button } from './index';

interface ConfirmRequest {
  title: string;
  body?: string;
  confirmLabel?: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
}

const useConfirmStore = create<{ req: ConfirmRequest | null }>(() => ({ req: null }));

export function confirmDialog(opts: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    useConfirmStore.setState({ req: { ...opts, resolve } });
  });
}

export function ConfirmHost() {
  const req = useConfirmStore((s) => s.req);
  const done = (ok: boolean) => {
    req?.resolve(ok);
    useConfirmStore.setState({ req: null });
  };
  return (
    <Modal
      open={Boolean(req)}
      onClose={() => done(false)}
      title={req?.title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={() => done(false)}>
            Cancel
          </Button>
          <Button variant={req?.danger ? 'danger' : 'primary'} onClick={() => done(true)} data-autofocus>
            {req?.confirmLabel ?? 'Confirm'}
          </Button>
        </>
      }
    >
      {req?.body && <p className="text-[15px] leading-relaxed text-ink-2">{req.body}</p>}
    </Modal>
  );
}
