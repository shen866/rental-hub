import { Grid } from 'antd';

/**
 * 是否为移动端视口（小于 md 断点，即 768px）。
 * 基于 antd Grid.useBreakpoint（matchMedia），用于少量必须按视口改变结构的场景
 * （如抽屉宽度）；纯样式适配优先使用 index.css 媒体查询。
 */
export function useIsMobile(): boolean {
  const screens = Grid.useBreakpoint();
  // 首帧 screens 为空对象，按桌面端渲染，避免出现移动端瞬时闪烁
  return screens.md === false;
}
