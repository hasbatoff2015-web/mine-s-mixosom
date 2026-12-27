export const ITEM_TOOLTIP_OFFSET_X = 12;
export const ITEM_TOOLTIP_OFFSET_Y = 16;
export const ITEM_TOOLTIP_CURSOR_OFFSET_X = 24;
export const ITEM_TOOLTIP_CURSOR_OFFSET_Y = 28;
const VIEWPORT_PAD = 8;

export interface TooltipPoint {
  readonly x: number;
  readonly y: number;
}

export interface ItemTooltipHandle {
  hide(): void;
  dispose(): void;
}

export interface ItemHoverAttributeOptions {
  readonly name: string;
  readonly itemId: string;
  readonly escapeHtml: (value: string) => string;
  readonly description?: string;
  readonly hint?: string;
  readonly layout?: 'auction';
}

export function joinTooltipHints(...hints: Array<string | undefined>): string | undefined {
  const lines: string[] = [];
  for (const hint of hints) {
    const text = hint?.trim();
    if (text && !lines.includes(text)) lines.push(text);
  }
  return lines.length > 0 ? lines.join('\n') : undefined;
}

export function itemHoverAttributeString(options: ItemHoverAttributeOptions): string {
  const label = options.escapeHtml(options.name);
  const descriptionText = options.description?.trim() ? options.escapeHtml(options.description.trim()) : '';
  const hintText = options.hint?.trim() ? options.escapeHtml(options.hint.trim()) : '';
  const descriptionAttr = descriptionText ? ` data-item-tooltip-description="${descriptionText}"` : '';
  const hintAttr = hintText ? ` data-item-tooltip-hint="${hintText}"` : '';
  const layoutAttr = options.layout === 'auction' ? ' data-item-tooltip-layout="auction"' : '';
  const ariaParts = [label];
  if (descriptionText) ariaParts.push(descriptionText);
  if (hintText) ariaParts.push(hintText);
  return ` data-item-tooltip="${label}" data-item-id="${options.escapeHtml(options.itemId)}" aria-label="${ariaParts.join('. ')}"${descriptionAttr}${hintAttr}${layoutAttr}`;
}

export function splitAuctionTooltip(text: string): { name: string; price: string; meta: string[] } {
  const lines = text.split('\n').map((line) => line.trim()).filter((line) => line.length > 0);
  const name = lines[0] ?? '';
  const priceIndex = lines.findIndex((line) => line.startsWith('Цена:'));
  const price = priceIndex >= 0 ? lines[priceIndex]! : '';
  const meta = lines.filter((_line, index) => index !== 0 && index !== priceIndex);
  return { name, price, meta };
}

function appendTooltipLine(children: HTMLElement[], className: string, text: string): void {
  const line = document.createElement('div');
  line.className = className;
  line.textContent = text;
  children.push(line);
}

export function fillItemTooltipNode(
  node: HTMLElement,
  text: string,
  hint = '',
  layout?: string,
  description = '',
): void {
  const auction = layout === 'auction';
  const descriptionText = description.trim();
  const hintText = hint.trim();
  node.classList.toggle('is-auction', auction);
  if (auction) {
    const parts = splitAuctionTooltip(text);
    const children: HTMLElement[] = [];
    const title = document.createElement('div');
    title.className = 'mc-item-tooltip-title';
    title.textContent = parts.name;
    children.push(title);
    if (parts.price) {
      const price = document.createElement('div');
      price.className = 'mc-item-tooltip-price';
      price.textContent = parts.price;
      children.push(price);
    }
    if (parts.meta.length > 0) {
      const meta = document.createElement('div');
      meta.className = 'mc-item-tooltip-meta';
      meta.textContent = parts.meta.join('\n');
      children.push(meta);
    }
    if (descriptionText) appendTooltipLine(children, 'mc-item-tooltip-description', descriptionText);
    if (hintText) appendTooltipLine(children, 'mc-item-tooltip-hint', hintText);
    node.replaceChildren(...children);
    return;
  }
  if (descriptionText || hintText) {
    const children: HTMLElement[] = [];
    appendTooltipLine(children, 'mc-item-tooltip-body', text);
    if (descriptionText) appendTooltipLine(children, 'mc-item-tooltip-description', descriptionText);
    if (hintText) appendTooltipLine(children, 'mc-item-tooltip-hint', hintText);
    node.replaceChildren(...children);
    return;
  }
  node.textContent = text;
}

export function clampTooltipPosition(
  pointerX: number,
  pointerY: number,
  tooltipWidth: number,
  tooltipHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  offsetX = ITEM_TOOLTIP_OFFSET_X,
  offsetY = ITEM_TOOLTIP_OFFSET_Y,
  pad = VIEWPORT_PAD,
): TooltipPoint {
  const width = Math.max(0, tooltipWidth);
  const height = Math.max(0, tooltipHeight);
  const maxX = Math.max(pad, viewportWidth - pad - width);
  const maxY = Math.max(pad, viewportHeight - pad - height);
  let x = pointerX + offsetX;
  let y = pointerY + offsetY;
  if (x + width > viewportWidth - pad) x = pointerX - offsetX - width;
  if (y + height > viewportHeight - pad) y = pointerY - offsetY - height;
  return {
    x: Math.min(maxX, Math.max(pad, x)),
    y: Math.min(maxY, Math.max(pad, y)),
  };
}

export function copyItemHoverAttributes(current: HTMLElement, incoming: HTMLElement): void {
  current.removeAttribute('title');
  if (incoming.dataset.itemTooltip) current.dataset.itemTooltip = incoming.dataset.itemTooltip;
  else delete current.dataset.itemTooltip;
  if (incoming.dataset.itemId) current.dataset.itemId = incoming.dataset.itemId;
  else delete current.dataset.itemId;
  if (incoming.dataset.itemTooltipDescription) {
    current.dataset.itemTooltipDescription = incoming.dataset.itemTooltipDescription;
  } else delete current.dataset.itemTooltipDescription;
  if (incoming.dataset.itemTooltipHint) current.dataset.itemTooltipHint = incoming.dataset.itemTooltipHint;
  else delete current.dataset.itemTooltipHint;
  if (incoming.dataset.itemTooltipLayout) current.dataset.itemTooltipLayout = incoming.dataset.itemTooltipLayout;
  else delete current.dataset.itemTooltipLayout;
  const aria = incoming.getAttribute('aria-label');
  if (aria) current.setAttribute('aria-label', aria);
  else current.removeAttribute('aria-label');
}

export function attachItemTooltip(
  root: HTMLElement,
  options: { cursorStackPresent?: () => boolean; suspended?: () => boolean } = {},
): ItemTooltipHandle {
  let node = root.querySelector<HTMLElement>('.mc-item-tooltip');
  if (!node) {
    node = document.createElement('div');
    node.className = 'mc-item-tooltip';
    (root.querySelector('.mc-stage') ?? root).append(node);
  }

  const hide = (): void => {
    node.classList.remove('is-visible', 'is-auction');
    node.textContent = '';
  };

  /** After pointer capture, pointerup is retargeted at the modal, so hit-test by coordinates. */
  const tooltipTargetFromEvent = (event: PointerEvent): HTMLElement | null => {
    const fromPoint = document.elementFromPoint(event.clientX, event.clientY);
    const hit = fromPoint instanceof Element ? fromPoint : null;
    const fromEvent = event.target instanceof Element ? event.target : null;
    const candidate = hit && root.contains(hit) ? hit : fromEvent;
    return candidate?.closest<HTMLElement>('[data-item-tooltip]') ?? null;
  };

  const showPayload = (
    payload: { text: string; description: string; hint: string; layout?: string },
    clientX: number,
    clientY: number,
    aboveFinger: boolean,
  ): void => {
    if (!payload.text) {
      hide();
      return;
    }
    fillItemTooltipNode(node, payload.text, payload.hint, payload.layout, payload.description);
    node.classList.add('is-visible');
    const rect = node.getBoundingClientRect();
    const holding = options.cursorStackPresent?.() === true;
    const position = clampTooltipPosition(
      clientX,
      clientY,
      rect.width,
      rect.height,
      window.innerWidth,
      window.innerHeight,
      holding ? ITEM_TOOLTIP_CURSOR_OFFSET_X : ITEM_TOOLTIP_OFFSET_X,
      aboveFinger ? -(rect.height + 52) : (holding ? ITEM_TOOLTIP_CURSOR_OFFSET_Y : ITEM_TOOLTIP_OFFSET_Y),
    );
    node.style.left = `${position.x}px`;
    node.style.top = `${position.y}px`;
  };

  const payloadFromTarget = (target: HTMLElement): {
    text: string;
    description: string;
    hint: string;
    layout?: string;
  } | undefined => {
    const text = target.dataset.itemTooltip ?? '';
    if (!text || target.closest('[hidden]')) return undefined;
    return {
      text,
      description: target.dataset.itemTooltipDescription?.trim() ?? '',
      hint: target.dataset.itemTooltipHint?.trim() ?? '',
      layout: target.dataset.itemTooltipLayout,
    };
  };

  const showAt = (target: HTMLElement, clientX: number, clientY: number, aboveFinger: boolean): void => {
    const payload = payloadFromTarget(target);
    if (!payload) {
      hide();
      return;
    }
    showPayload(payload, clientX, clientY, aboveFinger);
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') return;
    if (options.suspended?.() === true) {
      hide();
      return;
    }
    const target = tooltipTargetFromEvent(event);
    if (!target) {
      hide();
      return;
    }
    showAt(target, event.clientX, event.clientY, false);
  };

  const onPointerUp = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse') return;
    const target = tooltipTargetFromEvent(event);
    const payload = target ? payloadFromTarget(target) : undefined;
    if (!payload) {
      hide();
      return;
    }
    const clientX = event.clientX;
    const clientY = event.clientY;
    queueMicrotask(() => {
      showPayload(payload, clientX, clientY, true);
    });
  };

  const onPointerLeave = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') return;
    if (event.currentTarget === root) hide();
  };

  root.addEventListener('pointermove', onPointerMove);
  root.addEventListener('pointerleave', onPointerLeave);
  root.addEventListener('pointerdown', hide);
  root.addEventListener('pointerup', onPointerUp);
  hide();

  return {
    hide,
    dispose() {
      hide();
      root.removeEventListener('pointermove', onPointerMove);
      root.removeEventListener('pointerleave', onPointerLeave);
      root.removeEventListener('pointerdown', hide);
      root.removeEventListener('pointerup', onPointerUp);
    },
  };
}
