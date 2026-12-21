/** Physical primary pointer. Also used for device budgets and window sizing. */
export const TOUCH_LAYOUT_QUERY = '(pointer: coarse)';

export type ControlMode = 'auto' | 'desktop' | 'touch';

const queries = {
  coarse: TOUCH_LAYOUT_QUERY,
  fine: '(pointer: fine)',
  anyFine: '(any-pointer: fine)',
  hover: '(hover: hover)',
  anyHover: '(any-hover: hover)',
} as const;

export interface ControlCapabilities {
  coarse: boolean;
  fine: boolean;
  anyFine: boolean;
  hover: boolean;
  anyHover: boolean;
}

/**
 * Require a coarse primary pointer. maxTouchPoints and any-pointer: coarse also
 * describe secondary laptop screens; neither window size nor zoom identifies input.
 */
export function resolveTouchLayout(mode: ControlMode, caps: ControlCapabilities, desktopInput = false): boolean {
  if (mode !== 'auto') return mode === 'touch';
  return caps.coarse && !desktopInput && !caps.fine && !caps.anyFine && !caps.hover && !caps.anyHover;
}

export function readControlCapabilities(): ControlCapabilities {
  const matches = (query: string) => typeof matchMedia === 'function' && matchMedia(query).matches;
  return {
    coarse: matches(queries.coarse),
    fine: matches(queries.fine),
    anyFine: matches(queries.anyFine),
    hover: matches(queries.hover),
    anyHover: matches(queries.anyHover),
  };
}

export function watchControlCapabilities(update: () => void): () => void {
  const media = typeof matchMedia === 'function' ? Object.values(queries).map(query => matchMedia(query)) : [];
  for (const query of media) query.addEventListener?.('change', update);
  return () => {
    for (const query of media) query.removeEventListener?.('change', update);
  };
}
