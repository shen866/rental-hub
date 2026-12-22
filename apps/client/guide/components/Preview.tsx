import { useEffect, useState } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { FeedbackProvider } from '../../src/components/ui/FeedbackProvider/FeedbackProvider';
import { LayoutDemo } from './LayoutDemo';
import { ControlsDemo } from './ControlsDemo';
import { InputDemo } from './InputDemo';
import { FeedbackDemo } from './FeedbackDemo';
import { BillingDemo } from './BillingDemo';
import { DemoScope } from './DemoScope';
import './preview.css';

const demos = {
  基础与导航: ControlsDemo,
  表单布局: LayoutDemo,
  输入与筛选: InputDemo,
  选择与日期: InputDemo,
  布局与摘要: LayoutDemo,
  弹层与反馈: FeedbackDemo,
  租约与收付: BillingDemo,
};
export type DemoGroup = keyof typeof demos;

/** 每个示例独立管理路由、查询和弹层。 */
export function Preview({
  group,
  name,
  thumbnail = false,
}: {
  group: DemoGroup;
  name: string;
  thumbnail?: boolean;
}) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { enabled: false, retry: false } },
      }),
  );
  const Demo = demos[group];
  useEffect(() => () => client.clear(), [client]);
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <FeedbackProvider>
          <Routes>
            <Route element={<DemoScope />}>
              <Route
                path="*"
                element={
                  <div>
                    <Demo name={name} thumbnail={thumbnail} />
                  </div>
                }
              />
            </Route>
          </Routes>
        </FeedbackProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}
