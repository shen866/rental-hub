import { Button, Form, Toast } from 'antd-mobile';
import {
  useMeterReadingsControllerRecord,
  type MeterReadingTaskDto,
} from '@rental-hub/api-client';
import NumberInput from '../../components/NumberInput';
import { Status } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { errorMessage } from '../../lib/format';
import { nonNegativeNumber, required } from '../../lib/validation';

type ReadingDraft = {
  water: number | null;
  power: number | null;
};

export default function MeterReadingCard({
  task,
}: {
  task: MeterReadingTaskDto;
}) {
  const { refresh } = useRentalData();
  const [form] = Form.useForm<ReadingDraft>();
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

  const save = (draft: ReadingDraft) => {
    record.mutate({
      data: {
        roomId: task.roomId,
        leaseId: task.leaseId,
        month: task.month,
        waterValue: draft.water ?? 0,
        powerValue: draft.power ?? 0,
      },
    });
  };

  return (
    <div className="reading-item">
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
      <Form form={form} layout="vertical" onFinish={save}>
        <div className="reading-input">
          <Form.Item
            name="water"
            label={`本期水表读数（上期 ${task.previousWaterValue ?? '待补录'} 吨）`}
            rules={[
              required('请输入水表读数'),
              nonNegativeNumber('读数不能小于 0'),
            ]}
          >
            <NumberInput ariaLabel={`${task.roomNo}水表读数`} />
          </Form.Item>
          <Form.Item
            name="power"
            label={`本期电表读数（上期 ${task.previousPowerValue ?? '待补录'} kWh）`}
            rules={[
              required('请输入电表读数'),
              nonNegativeNumber('读数不能小于 0'),
            ]}
          >
            <NumberInput ariaLabel={`${task.roomNo}电表读数`} />
          </Form.Item>
          <Button
            size="small"
            color="primary"
            loading={record.isPending}
            onClick={form.submit}
          >
            保存
          </Button>
        </div>
      </Form>
    </div>
  );
}
