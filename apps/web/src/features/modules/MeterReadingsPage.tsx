import { Button, Input, Toast } from 'antd-mobile';
import { useState } from 'react';
import {
  useMeterReadingsControllerRecord,
  type MeterReadingTaskDto,
} from '@rental-hub/api-client';
import { ListState, Status } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { errorMessage } from '../../lib/format';
import ModuleLayout from './ModuleLayout';

export default function MeterReadingsPage() {
  const { readings, loading, refresh } = useRentalData();
  const [drafts, setDrafts] = useState<
    Record<string, { water: string; power: string }>
  >({});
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
  const save = (task: MeterReadingTaskDto) => {
    const draft = drafts[task.taskId];
    if (!draft?.water || !draft.power)
      return Toast.show('请填写水表和电表读数');
    const input = {
      roomId: task.roomId,
      leaseId: task.leaseId,
      month: task.month,
      waterValue: Number(draft.water),
      powerValue: Number(draft.power),
    };
    record.mutate({ data: input });
  };
  return (
    <ModuleLayout
      title="抄表任务"
      eyebrow="METER READING"
      heading={`${readings.length} 项读数待录入`}
      description="按房间独立提交，保存后自动重算关联账单。"
    >
      <section className="reading-list">
        <ListState loading={loading} empty={!readings.length} />
        {readings.map((task) => {
          const draft = drafts[task.taskId] ?? { water: '', power: '' };
          return (
            <div className="reading-item" key={task.taskId}>
              <div className="reading-head">
                <div>
                  <strong>
                    {task.apartmentName} · {task.roomNo}
                  </strong>
                  <span>
                    {task.month} 水电 · {task.readingStatus}
                  </span>
                </div>
                <Status>待抄表</Status>
              </div>
              <div className="reading-input">
                <label>
                  本期水表读数
                  <small>上期 {task.previousWaterValue ?? '待补录'} 吨</small>
                </label>
                <Input
                  aria-label={`${task.roomNo}水表读数`}
                  type="number"
                  value={draft.water}
                  onChange={(water) =>
                    setDrafts({ ...drafts, [task.taskId]: { ...draft, water } })
                  }
                />
                <label>
                  本期电表读数
                  <small>上期 {task.previousPowerValue ?? '待补录'} kWh</small>
                </label>
                <Input
                  aria-label={`${task.roomNo}电表读数`}
                  type="number"
                  value={draft.power}
                  onChange={(power) =>
                    setDrafts({ ...drafts, [task.taskId]: { ...draft, power } })
                  }
                />
                <Button
                  size="small"
                  color="primary"
                  loading={record.isPending}
                  onClick={() => {
                    save(task);
                  }}
                >
                  保存
                </Button>
              </div>
            </div>
          );
        })}
      </section>
    </ModuleLayout>
  );
}
