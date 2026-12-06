/** Tiny stack so only the top-most modal/popover reacts to Escape and owns scroll-lock. */
const stack: number[] = [];
let seq = 1;

export function pushLayer(): number {
  const id = seq++;
  stack.push(id);
  if (stack.length === 1) document.documentElement.style.overflow = 'hidden';
  return id;
}

export function popLayer(id: number) {
  const i = stack.indexOf(id);
  if (i >= 0) stack.splice(i, 1);
  if (stack.length === 0) document.documentElement.style.overflow = '';
}

export function isTopLayer(id: number): boolean {
  return stack[stack.length - 1] === id;
}

export const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
