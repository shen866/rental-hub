import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { TableProps } from 'antd';
import { useIsMobile } from './useResponsive';

/** 顶栏高度（px），与 index.css 中 --topbar-h 保持一致 */
const TOPBAR_HEIGHT = 56;

/** 页面头部吸顶后写入根节点的高度变量（index.css 的筛选栏吸顶定位也依赖它） */
const PAGE_HEAD_HEIGHT_VAR = '--ux-page-head-h';

/** 布局主滚动容器（AdminLayout 的 .ux-main，body 滚动已被禁用） */
const SCROLL_CONTAINER_SELECTOR = '.ux-main';

function getScrollContainer(): HTMLElement | null {
  return document.querySelector<HTMLElement>(SCROLL_CONTAINER_SELECTOR);
}

function readPageHeadHeight(): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(
    PAGE_HEAD_HEIGHT_VAR,
  );
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * 页面头部吸顶：返回绑定到 `.ux-page-head` 根元素的 ref。
 * 通过 ResizeObserver 监听页头高度（标题换行、响应式折叠都会变化）并写入
 * CSS 变量 --ux-page-head-h，供筛选栏吸顶定位与表格吸顶偏移计算；
 * 卸载时重置变量，避免无页头的页面沿用旧高度。
 */
export function usePageHeadSticky<
  T extends HTMLElement,
>(): RefObject<T | null> {
  const ref = useRef<T>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const publish = () => {
      document.documentElement.style.setProperty(
        PAGE_HEAD_HEIGHT_VAR,
        `${el.offsetHeight}px`,
      );
    };
    publish();
    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => {
      observer.disconnect();
      document.documentElement.style.setProperty(PAGE_HEAD_HEIGHT_VAR, '0px');
    };
  }, []);

  return ref;
}

/**
 * 表格表头吸顶：返回 antd Table 的 sticky 配置。
 * 表头吸顶在「顶栏 + 页面头部 + 筛选栏」之下，滚动容器为布局主区 .ux-main；
 * 页头高度来自 --ux-page-head-h，筛选栏高度实时测量（换行折叠时自动修正）。
 * 移动端视口高度有限，放弃表头吸顶以留出内容空间，返回 false 关闭 sticky。
 */
export function useStickyTable(): NonNullable<TableProps['sticky']> {
  const isMobile = useIsMobile();
  const [offsetHeader, setOffsetHeader] = useState(
    () => TOPBAR_HEIGHT + readPageHeadHeight(),
  );

  useEffect(() => {
    const scroller = getScrollContainer();
    if (!scroller) return;

    const measure = () => {
      const filterbar = scroller.querySelector<HTMLElement>('.ux-filterbar');
      setOffsetHeader(
        TOPBAR_HEIGHT + readPageHeadHeight() + (filterbar?.offsetHeight ?? 0),
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    const filterbar = scroller.querySelector<HTMLElement>('.ux-filterbar');
    if (filterbar) observer.observe(filterbar);
    const pageHead = scroller.querySelector<HTMLElement>('.ux-page-head');
    if (pageHead) observer.observe(pageHead);
    return () => observer.disconnect();
  }, []);

  if (isMobile) return false;

  return {
    offsetHeader,
    getContainer: () => getScrollContainer() ?? window,
  };
}
