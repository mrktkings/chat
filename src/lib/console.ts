/*
 * The browser console. Imported first by every page's entry (main.tsx, dev/demo.tsx), so this runs
 * before React loads.
 */

type DevtoolsHook = { checkDCE?: () => void; isDisabled?: boolean };
const w = window as Window & { __REACT_DEVTOOLS_GLOBAL_HOOK__?: DevtoolsHook };

// Dev only. Vite's Fast Refresh installs a stand-in for the React DevTools hook, and because that
// stand-in lacks checkDCE, React prints "Download the React DevTools" on every load. A no-op
// checkDCE quiets it. The real DevTools extension brings its own hook, which is left alone.
if (import.meta.env.DEV) {
  const hook = w.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  if (!hook) w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = { isDisabled: true };
  else if (!hook.checkDCE) hook.checkDCE = () => undefined;
}

// The signature, once per page load. Chrome and Edge paint the gradient into the letters; other
// browsers show them in solid pink.
console.log(
  "%cSATYA",
  [
    "font: 900 72px/1.15 system-ui, 'Segoe UI', sans-serif",
    "color: #f472b6",
    "background: linear-gradient(90deg, #fb923c, #f472b6, #a78bfa)",
    "-webkit-background-clip: text",
    "-webkit-text-fill-color: transparent",
    "padding: 4px 2px",
  ].join(";"),
);
