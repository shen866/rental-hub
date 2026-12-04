import type { ReactNode } from 'react';
import { moduleLabels } from '../lib/navigation';

/** 展示一级业务页面标题及右侧摘要。 */
export default function ModuleHeader({
  module,
  right,
}: {
  module: keyof typeof moduleLabels;
  right?: ReactNode;
}) {
  return (
    <header
      className="flex items-center justify-between gap-3
      mt-[calc(0px_-_var(--page-header-block-padding)_-_env(safe-area-inset-top,0px))]
      mb-[calc(var(--space-20)_-_var(--section-gap))] pt-[calc(var(--space-20)_+_env(safe-area-inset-top,0px))]
      [&_h1]:flex [&_h1]:items-center [&_h1]:min-h-11 [&_h1]:text-ui-page [&_h1]:leading-ui-display
      [&_h1]:font-semibold"
    >
      <h1>{moduleLabels[module]}</h1>
      {right}
    </header>
  );
}
