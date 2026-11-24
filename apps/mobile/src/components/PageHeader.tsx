import { NavBar } from 'antd-mobile';
import type { ReactNode, Ref } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import pageHeaderStyles from './PageHeader.module.css';

/** 页面自主选择标题、返回入口及右侧操作，不占用全局布局。 */
export default function PageHeader({
  title,
  titleAlign = 'center',
  back,
  onBack,
  center,
  right,
  ref,
  withModuleNav = false,
}: {
  title: string;
  titleAlign?: 'left' | 'center';
  back?: string;
  onBack?: () => void;
  center?: ReactNode;
  right?: ReactNode;
  ref?: Ref<HTMLElement>;
  withModuleNav?: boolean;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const titleOnLeft = titleAlign === 'left';
  const heading = <h1>{title}</h1>;
  return (
    <header
      className={`${pageHeaderStyles.pageHeader}${withModuleNav ? ` ${pageHeaderStyles.withModuleNav}` : ''}`}
      ref={ref}
    >
      {back ? (
        <NavBar
          className={`${pageHeaderStyles.pageHeaderNav} ${titleOnLeft ? pageHeaderStyles.titleOnLeft : ''}`}
          left={titleOnLeft ? heading : undefined}
          right={right}
          onBack={
            onBack ??
            (() => {
              const entry = window.history.state as { idx?: number } | null;
              if (location.key === 'default' || entry?.idx === 0) {
                void navigate(back);
                return;
              }
              void navigate(-1);
            })
          }
        >
          {titleOnLeft ? center : heading}
        </NavBar>
      ) : (
        <div className={pageHeaderStyles.pageHeaderHeading}>
          {heading}
          {center}
          {right}
        </div>
      )}
    </header>
  );
}
