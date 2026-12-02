import { useRef, type ReactNode } from 'react';
import { Tabs, NavBar } from 'antd-mobile';
import { useScrolledPastHeader } from '../hooks/useScrolledPastHeader';
import usePageBack from '../hooks/usePageBack';
import layoutStyles from '../styles/layout.module.css';
import tabStyles from '../styles/page-tabs.module.css';
import headerStyles from '../styles/page-header.module.css';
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
  const goBack = usePageBack();
  const headerRef = useRef<HTMLElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const tabsAboveHeader = useScrolledPastHeader(headerRef, tabsRef, !!tabs);
  const currentTitle = tabs?.items.find(
    (item) => item.key === tabs.activeKey,
  )?.title;

  return (
    <div className={`${layoutStyles.page} ${styles.detailPage}`}>
      <header ref={headerRef} className={headerStyles.pageHeader}>
        <NavBar
          className={`${headerStyles.pageHeaderNav} ${styles.titleOnLeft} ${tabsAboveHeader ? styles.withCurrentTab : ''}`}
          onBack={() => goBack(back)}
          left={<h1 className={styles.detailTitle}>{title}</h1>}
        >
          {tabsAboveHeader && (
            <span className={styles.currentDetailTab}>{currentTitle}</span>
          )}
        </NavBar>
      </header>
      {tabs && (
        <div ref={tabsRef}>
          <Tabs
            className={tabStyles.contentTabs}
            aria-label={`${title}页签`}
            activeKey={tabs.activeKey}
            onChange={tabs.onChange}
          >
            {tabs.items.map(({ key, title }) => (
              <Tabs.Tab className={tabStyles.tabItem} key={key} title={title} />
            ))}
          </Tabs>
        </div>
      )}
      <div className={styles.detailBody}>{children}</div>
    </div>
  );
}
