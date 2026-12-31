import { FeedbackProvider } from '@rental-hub/ui';
import { LayoutDemo } from './LayoutDemo';
import { ControlsDemo } from './ControlsDemo';
import { InputDemo } from './InputDemo';
import { FeedbackDemo } from './FeedbackDemo';
import './preview.css';

const demos = {
  基础与导航: ControlsDemo,
  表单布局: LayoutDemo,
  输入与筛选: InputDemo,
  选择与日期: InputDemo,
  布局与摘要: LayoutDemo,
  弹层与反馈: FeedbackDemo,
};
export type DemoGroup = keyof typeof demos;

/** 每个示例独立管理反馈与弹层。 */
export function Preview({
  group,
  name,
  thumbnail = false,
}: {
  group: DemoGroup;
  name: string;
  thumbnail?: boolean;
}) {
  const Demo = demos[group];
  return (
    <FeedbackProvider>
      <div>
        <Demo name={name} thumbnail={thumbnail} />
      </div>
    </FeedbackProvider>
  );
}
