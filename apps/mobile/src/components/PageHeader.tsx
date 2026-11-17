import { NavBar } from 'antd-mobile';
import type { ReactNode, Ref } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import pageHeaderStyles from './PageHeader.module.css';

/** 页面自主选择标题、返回入口及右侧操作，不占用全局布局。 */
export default function PageHeader({
  title,
  back,
  center,
  right,
  ref,
  withModuleNav = false,
}: {
  title: string;
  back?: string;
  center?: ReactNode;
  right?: ReactNode;
  ref?: Ref<HTMLElement>;
  withModuleNav?: boolean;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <header
      className={`${pageHeaderStyles.pageHeader}${withModuleNav ? ` ${pageHeaderStyles.withModuleNav}` : ''}`}
      ref={ref}
    >
      {back ? (
        <NavBar
          className={pageHeaderStyles.pageHeaderNav}
          right={right}
          onBack={() => {
            if (location.key === 'default') void navigate(back);
            else void navigate(-1);
          }}
        >
          <h1>{title}</h1>
        </NavBar>
      ) : (
        <div className={pageHeaderStyles.pageHeaderHeading}>
          <h1>{title}</h1>
          {center}
          {right}
        </div>
      )}
    </header>
  );
}
