import { useRef, type ReactNode } from 'react';
import { useScrolledPastHeader } from '../hooks/useScrolledPastHeader';
import layoutStyles from '../styles/layout.module.css';
import PageTabs from './PageTabs';
import PageHeader from './PageHeader';
import styles from './DetailPageLayout.module.css';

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
  const headerRef = useRef<HTMLElement>(null);
  const tabsRef = useRef<HTMLElement>(null);
  const tabsAboveHeader = useScrolledPastHeader(headerRef, tabsRef, !!tabs);
  const currentTitle = tabs?.items.find(
    (item) => item.key === tabs.activeKey,
  )?.title;

  return (
    <div className={`${layoutStyles.page} ${styles.detailPage}`}>
      <PageHeader
        ref={headerRef}
        title={title}
        titleAlign="left"
        back={back}
        center={
          tabsAboveHeader && (
            <span className={layoutStyles.currentDetailTab}>
              {currentTitle}
            </span>
          )
        }
      />
      {tabs && <PageTabs ref={tabsRef} label={`${title}页签`} {...tabs} />}
      <div className={styles.detailBody}>{children}</div>
    </div>
  );
}
