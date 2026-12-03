/**
 * 40px round icon button with a visible tooltip on hover and keyboard focus (manual §8, Icons). The accessible
 * name is the aria-label; the tooltip repeats it for sighted users and is hidden from assistive tech.
 */
import type { ReactNode } from 'react';

const ICON_BUTTON = {
  size: 40,
  /** Paper tooltip with the manual's tooltip border and shadow. */
  tip: 'pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-[8px] border border-[#cfcfcf] bg-paper px-2.5 py-1 text-[0.875rem] font-medium leading-tight text-ink opacity-0 shadow-[0_2px_8px_rgba(0,0,0,0.08)] transition-opacity duration-100 group-hover:opacity-100 group-focus-visible:opacity-100',
  base: 'group relative inline-flex shrink-0 items-center justify-center rounded-full bg-paper text-ink ring-1 ring-rule ring-inset no-underline transition-colors duration-100 hover:bg-card-soft hover:ring-[#bdb6aa]',
} as const;

interface IconButtonProps {
  label: string;
  children: ReactNode;
  /** Where the tooltip sits. */
  tip?: 'above' | 'below';
  onClick?: () => void;
  /** Renders a link that opens in a new tab instead of a button. */
  href?: string;
  pressed?: boolean;
}

export function IconButton({ label, children, tip = 'below', onClick, href, pressed }: IconButtonProps) {
  const tipEl = (
    <span aria-hidden="true" className={`${ICON_BUTTON.tip} ${tip === 'below' ? 'top-[calc(100%+6px)]' : 'bottom-[calc(100%+6px)]'}`}>
      {label}
    </span>
  );
  const style = { width: ICON_BUTTON.size, height: ICON_BUTTON.size };
  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className={ICON_BUTTON.base} style={style}>
        {children}
        {tipEl}
      </a>
    );
  }
  return (
    <button type="button" aria-label={label} aria-pressed={pressed} onClick={onClick} className={ICON_BUTTON.base} style={style}>
      {children}
      {tipEl}
    </button>
  );
}

/** The X (formerly Twitter) logo; lucide has no X glyph. */
export function XLogo({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}
