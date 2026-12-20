import { jsx as _jsx } from "react/jsx-runtime";
// Styles for what the host draws around a part. They come with the component, so
// a runtime sets nothing up; React puts the sheet in the page once. Colours are
// the theme variables, with a fallback that keeps a button looking like one.
const CSS = `
.uip-part { margin-block: 0.5rem; }
.uip-fallback { font-size: 0.875rem; line-height: 1.25rem; color: var(--muted-foreground, #666); }
.uip-note { font-size: 0.75rem; line-height: 1rem; }
.uip-actions { margin-top: 0.25rem; display: flex; flex-direction: column; gap: 0.25rem; }
.uip-answered { margin-top: 0.25rem; }
.uip-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
.uip-button {
  font: inherit; font-size: 0.875rem; font-weight: 500; line-height: 1.25rem; cursor: pointer;
  padding: 0.25rem 0.625rem; border: 1px solid var(--border, #8886);
  border-radius: calc(var(--radius, 0.5rem) - 2px);
  background: var(--background, transparent); color: var(--foreground, inherit);
}
.uip-pill { border-radius: 9999px; }
.uip-button:hover:enabled { background: var(--muted, #8882); }
.uip-primary, .uip-primary:hover:enabled {
  border-color: var(--primary, #8886);
  background: var(--primary, transparent); color: var(--primary-foreground, inherit);
}
.uip-primary:hover:enabled { opacity: 0.9; }
.uip-button:focus-visible { outline: 2px solid var(--ring, Highlight); outline-offset: 1px; }
.uip-button:disabled { cursor: default; opacity: 0.5; }
.uip-sends {
  font-size: 0.75rem; line-height: 1rem; word-break: break-all;
  color: var(--muted-foreground, #666);
}
.uip-problems { font-size: 0.75rem; line-height: 1rem; color: var(--destructive, #c00); }
`;
export const Styles = () => (_jsx("style", { href: "uip", precedence: "default", children: CSS }));
