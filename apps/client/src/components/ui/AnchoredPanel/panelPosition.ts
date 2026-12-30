type Viewport = Pick<
  DOMRect,
  'top' | 'left' | 'right' | 'bottom' | 'width' | 'height'
> & { mobile: boolean };
export type PanelPosition = (
  panel: HTMLDialogElement,
  box: DOMRect,
  viewport: Viewport,
) => void;

const edgePx = 10;
const gapPx = 8;
const choiceMinWidthPx = 240;
const choiceMinHeightPx = 225;
const choiceMaxHeightPx = 420;
const sheetMaxHeightPx = 560;
const sheetHeightRatio = 0.78;
const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(value, max));

/** 移动端面板贴合可见区域底部，键盘弹出后仍可滚动到最后一项。 */
function dock(panel: HTMLDialogElement, v: Viewport, maxHeight: number) {
  panel.style.width = v.width + 'px';
  panel.style.maxHeight = maxHeight + 'px';
  panel.style.left = v.left + 'px';
  panel.style.top = v.bottom - panel.offsetHeight + 'px';
}

/** 选择面板按内容与可用空间决定展开方向。 */
export const placeChoice: PanelPosition = (panel, box, v) => {
  if (v.mobile)
    return dock(
      panel,
      v,
      Math.min(v.height * sheetHeightRatio, sheetMaxHeightPx),
    );
  const width = Math.min(
    v.width - 2 * edgePx,
    Math.max(choiceMinWidthPx, box.width),
  );
  panel.style.width = width + 'px';
  const down = v.bottom - box.bottom - edgePx - gapPx;
  const up = box.top - v.top - edgePx - gapPx;
  const above =
    down < Math.min(choiceMaxHeightPx, panel.scrollHeight) && up > down;
  const cap = Math.min(
    v.height - 2 * edgePx,
    choiceMaxHeightPx,
    Math.max(choiceMinHeightPx, above ? up : down),
  );
  panel.style.maxHeight = cap + 'px';
  panel.style.left =
    clamp(box.left, v.left + edgePx, v.right - width - edgePx) + 'px';
  const y = above ? box.top - panel.offsetHeight - gapPx : box.bottom + gapPx;
  panel.style.top =
    clamp(y, v.top + edgePx, v.bottom - panel.offsetHeight - edgePx) + 'px';
};

/** 日期面板上下都放不下时优先避开触发控件。 */
export const placeDate: PanelPosition = (panel, box, v) => {
  if (v.mobile) return dock(panel, v, v.height - edgePx);
  panel.style.removeProperty('width');
  panel.style.maxHeight = v.height - 2 * edgePx + 'px';
  const { offsetWidth: w, offsetHeight: h } = panel;
  const below = box.bottom + gapPx;
  const fitsBelow = below + h <= v.bottom - edgePx;
  const fitsAbove = box.top - v.top >= h + edgePx + gapPx;
  const fitsLeft = box.left - v.left > w + edgePx + gapPx;
  if (
    !fitsBelow &&
    !fitsAbove &&
    (fitsLeft || v.right - box.right > w + edgePx + gapPx)
  ) {
    panel.style.left =
      (fitsLeft ? box.left - w - gapPx : box.right + gapPx) + 'px';
    panel.style.top =
      clamp(box.top - h / 2, v.top + edgePx, v.bottom - h - edgePx) + 'px';
    return;
  }
  panel.style.left =
    clamp(box.left, v.left + edgePx, v.right - w - edgePx) + 'px';
  panel.style.top =
    (fitsBelow
      ? below
      : fitsAbove
        ? box.top - h - gapPx
        : v.top + (v.height - h) / 2) + 'px';
};
