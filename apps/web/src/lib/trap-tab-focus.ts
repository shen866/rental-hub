import type { KeyboardEvent } from 'react';

const focusable = 'button, input, select, textarea, a[href], [tabindex]';

/** 在模态容器内循环 Tab 焦点。 */
export function trapTabFocus(
  event: KeyboardEvent<HTMLElement>,
  container: HTMLElement,
) {
  if (event.key !== 'Tab') return;
  const items = Array.from(
    container.querySelectorAll<HTMLElement>(focusable),
  ).filter(
    (item) =>
      item.tabIndex >= 0 &&
      !item.matches(':disabled') &&
      item.getClientRects().length,
  );
  const first = items[0];
  const last = items.at(-1);
  if (
    !first ||
    (event.shiftKey
      ? event.target === first || event.target === container
      : event.target === last)
  ) {
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  }
}
