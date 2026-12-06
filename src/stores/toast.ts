import { create } from 'zustand';
import { errorMessage } from '../lib/supabase';

export type ToastKind = 'info' | 'success' | 'error';

export interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
}

interface ToastState {
  toasts: Toast[];
}

export const useToasts = create<ToastState>(() => ({ toasts: [] }));

let seq = 1;

export function toast(text: string, kind: ToastKind = 'info', ms = 3800) {
  const id = seq++;
  useToasts.setState((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, text }] }));
  setTimeout(() => dismissToast(id), ms);
}

export function toastError(err: unknown, fallback?: string) {
  toast(errorMessage(err, fallback), 'error', 5200);
}

export function dismissToast(id: number) {
  useToasts.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}
