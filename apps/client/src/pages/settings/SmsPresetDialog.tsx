import { Button, Drawer, ListRow } from '../../components/ui';
import { smsPresets, type SmsPreset } from './smsPresets';

export function SmsPresetDialog({
  select,
  close,
  editing,
}: {
  select: (preset?: SmsPreset) => void;
  close: () => void;
  editing: boolean;
}) {
  return (
    <Drawer title="选择预设" onClose={close}>
      <ListRow
        title="不使用预设"
        description={
          editing ? '恢复编辑前的接口或手填草稿' : '手动填写接口地址和请求参数'
        }
        onClick={() => select()}
      />
      {smsPresets.map((item) => (
        <div
          key={item.title}
          className="tw:divider-t tw:flex tw:items-center tw:gap-sm"
        >
          <Button
            appearance="plain"
            className="tw:grid tw:min-w-0 tw:flex-1 tw:justify-stretch tw:gap-xs tw:py-md tw:px-0 tw:text-left tw:text-text tw:hover:bg-selected"
            onClick={() => select(item)}
          >
            <strong className="tw:text-body-size tw:font-semibold">
              {item.title}
            </strong>
            <small className="tw:text-secondary tw:font-normal">
              {item.description}
            </small>
          </Button>
          <a
            href={item.website}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={item.title + ' 官网（新窗口打开）'}
            className="tw:inline-flex tw:min-h-hit tw:shrink-0 tw:items-center tw:gap-xs tw:pl-sm tw:text-label tw:text-accent tw:hover:underline"
          >
            官网<span aria-hidden="true">↗</span>
          </a>
        </div>
      ))}
    </Drawer>
  );
}
