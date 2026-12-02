import type { ReactNode } from 'react';
import { moduleLabels, type BusinessModule } from '../lib/navigation';
import headerStyles from '../styles/page-header.module.css';
import moduleHeaderStyles from './ModuleHeader.module.css';

/** 展示一级业务页面标题及右侧摘要。 */
export default function ModuleHeader({
  module,
  right,
}: {
  module: BusinessModule;
  right?: ReactNode;
}) {
  return (
    <header
      className={`${headerStyles.pageHeader} ${moduleHeaderStyles.moduleHeader}`}
    >
      <div className={moduleHeaderStyles.pageHeaderHeading}>
        <h1>{moduleLabels[module]}</h1>
        {right}
      </div>
    </header>
  );
}
