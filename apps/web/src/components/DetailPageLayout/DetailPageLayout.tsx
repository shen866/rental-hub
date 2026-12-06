import { useRef, type ReactNode } from 'react';
import { Tabs } from 'antd-mobile';
import { useScrolledPastHeader } from '../../hooks/useScrolledPastHeader';
import FullScreenPage from '../FullScreenPage/FullScreenPage';
import usePageBack from '../../hooks/usePageBack';

/** 详情页页签随内容滚动，完全移出视野后在标题栏显示当前页签。 */
export default function DetailPageLayout({
  title,
  back,
  tabs,
  footer,
  children,
}: {
  title: string;
  back: string;
  footer?: ReactNode;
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
    <FullScreenPage
      title={title}
      onBack={() => goBack(back)}
      headerRef={headerRef}
      footer={footer}
      subtitle={
        tabsAboveHeader && (
          <span className="block truncate text-muted text-ui-meta font-semibold">
            {currentTitle}
          </span>
        )
      }
    >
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
      {children}
    </FullScreenPage>
  );
}
