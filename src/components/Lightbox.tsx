import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { ChevronLeft, ChevronRight, Download, X } from 'lucide-react';
import { downloadObject, useSignedUrl } from '../lib/storage';
import { toastError } from '../stores/toast';
import { isTopLayer, popLayer, pushLayer } from './ui/layers';
import { Spinner } from './ui';

export interface LightboxItem {
  bucket: 'fc-chat' | 'fc-feed';
  path: string;
  kind: 'image' | 'video';
  poster?: string | null;
  name?: string;
}

const useLightbox = create<{ items: LightboxItem[]; index: number; open: boolean }>(() => ({ items: [], index: 0, open: false }));

export function openLightbox(items: LightboxItem[], index = 0) {
  if (items.length === 0) return;
  useLightbox.setState({ items, index: Math.max(0, Math.min(index, items.length - 1)), open: true });
}

export function LightboxHost() {
  const { items, index, open } = useLightbox();
  if (!open || items.length === 0) return null;
  return <Lightbox items={items} startIndex={index} onClose={() => useLightbox.setState({ open: false, items: [] })} />;
}

function Lightbox({ items, startIndex, onClose }: { items: LightboxItem[]; startIndex: number; onClose: () => void }) {
  const [i, setI] = useState(startIndex);
  const item = items[i];
  const url = useSignedUrl(item.bucket, item.path);
  const poster = useSignedUrl(item.bucket, item.poster ?? null);
  const startX = useRef<number | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const count = items.length;

  useEffect(() => {
    const layer = pushLayer();
    const onKey = (e: KeyboardEvent) => {
      if (!isTopLayer(layer)) return;
      if (e.key === 'Escape') closeRef.current();
      if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1));
      if (e.key === 'ArrowRight') setI((x) => Math.min(count - 1, x + 1));
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      popLayer(layer);
    };
  }, [count]);

  const download = async () => {
    const ext = item.path.split('.').pop() ?? '';
    const name = item.name || `${item.kind}-${Date.now()}.${ext}`;
    try {
      await downloadObject(item.bucket, item.path, name);
    } catch (e) {
      toastError(e, 'Could not download');
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex animate-fade-in flex-col bg-black/95 text-white"
      role="dialog"
      aria-modal="true"
      aria-label="Photo and video viewer"
    >
      <header className="flex items-center justify-between gap-2 px-3 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))]">
        <span className="pl-2 text-sm font-medium text-white/80 tabular-nums">{count > 1 ? `${i + 1} / ${count}` : ''}</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={download}
            aria-label="Download"
            title="Download"
            className="grid size-11 place-items-center rounded-full hover:bg-white/10"
          >
            <Download className="size-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close viewer"
            title="Close"
            className="grid size-11 place-items-center rounded-full hover:bg-white/10"
          >
            <X className="size-6" aria-hidden="true" />
          </button>
        </div>
      </header>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-6"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        onPointerDown={(e) => {
          startX.current = e.clientX;
        }}
        onPointerUp={(e) => {
          if (startX.current === null) return;
          const dx = e.clientX - startX.current;
          startX.current = null;
          if (Math.abs(dx) > 60) setI((x) => (dx > 0 ? Math.max(0, x - 1) : Math.min(count - 1, x + 1)));
        }}
      >
        {!url ? (
          <Spinner className="size-8 text-white/70" label="Loading" />
        ) : item.kind === 'image' ? (
          <img
            key={item.path}
            src={url}
            alt={item.name ?? ''}
            className="max-h-full max-w-full select-none rounded-lg object-contain"
            draggable={false}
          />
        ) : (
          <video
            key={item.path}
            src={url}
            poster={poster ?? undefined}
            controls
            autoPlay
            playsInline
            className="max-h-full max-w-full rounded-lg bg-black"
          />
        )}

        {i > 0 && (
          <button
            type="button"
            onClick={() => setI(i - 1)}
            aria-label="Previous"
            className="absolute left-2 top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 backdrop-blur hover:bg-white/20 sm:left-4"
          >
            <ChevronLeft className="size-6" aria-hidden="true" />
          </button>
        )}
        {i < count - 1 && (
          <button
            type="button"
            onClick={() => setI(i + 1)}
            aria-label="Next"
            className="absolute right-2 top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 backdrop-blur hover:bg-white/20 sm:right-4"
          >
            <ChevronRight className="size-6" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
