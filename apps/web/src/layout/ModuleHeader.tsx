import type { ReactNode } from 'react';
import { moduleLabels } from '../lib/navigation';
import moduleHeaderStyles from './ModuleHeader.module.css';

/** 展示一级业务页面标题及右侧摘要。 */
export default function ModuleHeader({
  module,
  right,
}: {
  module: keyof typeof moduleLabels;
  right?: ReactNode;
}) {
  return (
    <header className={moduleHeaderStyles.moduleHeader}>
      <h1>{moduleLabels[module]}</h1>
      {right}
    </header>
  );
}
