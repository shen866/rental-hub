/**
 * 房间标记。markers 用空格分隔多个短标签，房态格子内可分行显示。
 * 已预订使用独立底色，其余标记沿用房间文字颜色。
 *
 * @example
 * ```tsx
 * <RoomMarkers markers="已预订 15日到期" />
 * ```
 */
export function RoomMarkers({ markers }: { markers?: string }) {
  if (!markers) return null;
  return (
    <span className="tw:flex tw:flex-wrap tw:justify-center tw:gap-0.5 tw:text-fine tw:font-medium tw:leading-tight">
      {markers.split(' ').map((label) => (
        <span
          key={label}
          className={
            label === '已预订'
              ? 'tw:rounded-tag tw:bg-reserved-bg tw:text-reserved-fg tw:px-0.75 tw:font-semibold'
              : 'tw:whitespace-nowrap'
          }
        >
          {label}
        </span>
      ))}
    </span>
  );
}
