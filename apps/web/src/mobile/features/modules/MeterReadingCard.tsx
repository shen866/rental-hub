import { Button, Checkbox, Form, Toast } from 'antd-mobile';
import {
  useMeterReadingsControllerRecord,
  type MeterReadingTaskDto,
} from '@rental-hub/api-client';
import NumberInput from '../../components/NumberInput';
import { Status } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { errorMessage } from '../../lib/format';
import { nonNegativeNumber, required } from '../../lib/validation';
import { PERMISSIONS, usePermission } from '../../auth/permissions';

type ReadingDraft = { water: number | null; power: number | null };
const statusText = {
  MISSING_INITIAL: '缺初始读数',
  OVERDUE: '已逾期',
  INVALID: '不可录入',
  PENDING: '待抄表',
  READ: '已抄表',
} as const;

function usage(
  current: number | null | undefined,
  previous: number | null,
  unit: string,
) {
  if (current === null || current === undefined) return '待录入';
  if (previous === null) return '首期待登记';
  return current >= previous
    ? `+${current - previous} ${unit}`
    : '读数小于上期';
}

/** 单房间抄表卡片实时计算用量，保存后由后端同步更新关联账单。 */
export default function MeterReadingCard({
  task,
  onHistory,
  selected,
  onSelect,
}: {
  task: MeterReadingTaskDto;
  onHistory?: () => void;
  selected?: boolean;
  onSelect?: (checked: boolean) => void;
}) {
  const { refresh } = useRentalData();
  const [form] = Form.useForm<ReadingDraft>();
  const water = Form.useWatch('water', form);
  const power = Form.useWatch('power', form);
  const record = useMeterReadingsControllerRecord({
    mutation: {
      onSuccess() {
        Toast.show('读数已保存，关联账单已更新');
        void refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const can = usePermission();
  return (
    <article className="reading-item">
      <div className="reading-head">
        <div className="reading-room-title">
          {onSelect && (
            <Checkbox
              aria-label={`选择 ${task.roomNo} ${task.month} 批量任务`}
              checked={selected}
              disabled={task.readingStatus === 'INVALID'}
              onChange={onSelect}
            />
          )}
          <span className="reading-room-number">{task.roomNo}</span>
          <div>
            <strong>{task.apartmentName}</strong>
            <span>
              {task.month} 水电 · {statusText[task.readingStatus]}
            </span>
          </div>
        </div>
        <div>
          <Status>{statusText[task.readingStatus]}</Status>
          {onHistory && (
            <Button size="mini" fill="none" onClick={onHistory}>
              历史
            </Button>
          )}
        </div>
      </div>
      {can(PERMISSIONS.billManage) && (
        <Form
          form={form}
          layout="vertical"
          onFinish={(draft: ReadingDraft) =>
            record.mutate({
              data: {
                roomId: task.roomId,
                leaseId: task.leaseId,
                month: task.month,
                waterValue: draft.water ?? 0,
                powerValue: draft.power ?? 0,
              },
            })
          }
        >
          <div className="reading-input meter-reading-inputs">
            <Form.Item
              name="water"
              label={`水表 · 上期 ${task.previousWaterValue ?? '待补录'} 吨`}
              rules={[
                required('请输入水表读数'),
                nonNegativeNumber('读数不能小于 0'),
              ]}
            >
              <NumberInput ariaLabel={`${task.roomNo}水表读数`} />
            </Form.Item>
            <Form.Item
              name="power"
              label={`电表 · 上期 ${task.previousPowerValue ?? '待补录'} 度`}
              rules={[
                required('请输入电表读数'),
                nonNegativeNumber('读数不能小于 0'),
              ]}
            >
              <NumberInput ariaLabel={`${task.roomNo}电表读数`} />
            </Form.Item>
            <div className="reading-usage">
              <span>水用量</span>
              <strong>{usage(water, task.previousWaterValue, '吨')}</strong>
            </div>
            <div className="reading-usage">
              <span>电用量</span>
              <strong>{usage(power, task.previousPowerValue, '度')}</strong>
            </div>
            <Button
              block
              size="small"
              color="primary"
              loading={record.isPending}
              onClick={() => form.submit()}
            >
              保存读数
            </Button>
          </div>
        </Form>
      )}
    </article>
  );
}
