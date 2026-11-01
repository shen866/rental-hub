import { Button, Checkbox } from 'antd-mobile';
import type { MeterReadingTaskDto } from '@rental-hub/api-client';
import { Status } from '../../components/UI';
import { PERMISSIONS, usePermission } from '../../auth/permissions';

const statusText = {
  MISSING_INITIAL: '缺初始读数',
  OVERDUE: '已逾期',
  INVALID: '不可录入',
  PENDING: '待抄表',
  READ: '已抄表',
} as const;

/** 展示单个抄表任务及上期读数，具体录入统一在弹层中完成。 */
export default function MeterReadingCard({
  task,
  onHistory,
  onRecord,
  selected,
  onSelect,
}: {
  task: MeterReadingTaskDto;
  onHistory?: () => void;
  onRecord: () => void;
  selected?: boolean;
  onSelect?: (checked: boolean) => void;
}) {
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
      <div className="reading-previous">
        <span>水表上期：{task.previousWaterValue ?? '待补录'} 吨</span>
        <span>电表上期：{task.previousPowerValue ?? '待补录'} 度</span>
      </div>
      {can(PERMISSIONS.billManage) && (
        <Button
          block
          color="primary"
          disabled={task.readingStatus === 'INVALID'}
          onClick={onRecord}
        >
          录入读数
        </Button>
      )}
    </article>
  );
}
