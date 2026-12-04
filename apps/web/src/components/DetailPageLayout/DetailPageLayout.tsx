import { useRef, type ReactNode } from 'react';
import { Tabs, NavBar } from 'antd-mobile';
import { useScrolledPastHeader } from '../../hooks/useScrolledPastHeader';
import usePageBack from '../../hooks/usePageBack';

/** 详情页页签随内容滚动，完全移出视野后在标题栏显示当前页签。 */
export default function DetailPageLayout({
  title,
  back,
  tabs,
  children,
}: {
  title: string;
  back: string;
  tabs?: {
    items: readonly { key: string; title: string }[];
    activeKey: string;
    onChange: (key: string) => void;
  };
  children: ReactNode;
}) {
  const goBack = usePageBack();
  const headerRef = useRef<HTMLElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const tabsAboveHeader = useScrolledPastHeader(headerRef, tabsRef, !!tabs);
  const currentTitle = tabs?.items.find(
    (item) => item.key === tabs.activeKey,
  )?.title;

  return (
    <div className="flex flex-col gap-(--section-gap) [--page-header-background:var(--surface)]">
      <header ref={headerRef} className="page-header">
        <NavBar
          className="[--height:var(--page-header-nav-height)]"
          onBack={() => goBack(back)}
        >
          <h1 title={title}>{title}</h1>
          {tabsAboveHeader && (
            <span className="block overflow-hidden text-muted text-ui-meta font-semibold text-ellipsis whitespace-nowrap">
              {currentTitle}
            </span>
          )}
        </NavBar>
      </header>
      {tabs && (
        <div ref={tabsRef}>
          <Tabs
            className="content-tabs"
            aria-label={`${title}页签`}
            activeKey={tabs.activeKey}
            onChange={tabs.onChange}
          >
            {tabs.items.map(({ key, title }) => (
              <Tabs.Tab className="tab-item" key={key} title={title} />
            ))}
          </Tabs>
        </div>
      )}
      <div className="flex flex-col gap-(--section-gap) min-w-0 w-full max-w-260 mx-auto">
        {children}
      </div>
    </div>
  );
}
