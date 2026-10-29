import { Button, Form, Toast } from 'antd-mobile';
import {
  useMasterMeterReadingsControllerRecord,
  type MasterLeaseReadingTaskDto,
} from '@rental-hub/api-client';
import NumberInput from '../../components/NumberInput';
import { errorMessage } from '../../lib/format';
import { PERMISSIONS, usePermission } from '../../auth/permissions';

type ReadingDraft = {
  water?: number | null;
  power?: number | null;
  note?: string;
};

/** 录入拿房合同总表读数，并展示后端完成应付出的数量。 */
export default function MasterReadingCard({
  task,
  onSaved,
  onHistory,
}: {
  task: MasterLeaseReadingTaskDto;
  onSaved: () => void;
  onHistory: () => void;
}) {
  const [form] = Form.useForm<ReadingDraft>();
  const record = useMasterMeterReadingsControllerRecord({
    mutation: {
      onSuccess(response) {
        Toast.show(
          `总表读数已保存，完成 ${response.data && 'completedExpenseIds' in response.data ? response.data.completedExpenseIds.length : 0} 笔应付`,
        );
        form.resetFields();
        onSaved();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const can = usePermission();
  return (
    <div className="reading-item">
      <div className="reading-head">
        <div>
          <strong>
            {task.apartmentName} · {task.landlordName}
          </strong>
          <span>
            {task.month} 总表 · {task.readingStatus}
          </span>
        </div>
        <Button size="mini" fill="none" onClick={onHistory}>
          历史
        </Button>
      </div>
      {can(PERMISSIONS.masterLeaseManage) && (
        <Form
          form={form}
          layout="vertical"
          onFinish={(values: ReadingDraft) =>
            record.mutate({
              id: task.masterLeaseId,
              data: {
                month: task.month,
                waterValue: values.water ?? 0,
                powerValue: values.power ?? 0,
                note: values.note,
              },
            })
          }
        >
          <Form.Item
            name="water"
            label={`本期水表（上期 ${task.previousWaterValue ?? '待补录'}）`}
            rules={[{ required: true }]}
          >
            <NumberInput min={0} />
          </Form.Item>
          <Form.Item
            name="power"
            label={`本期电表（上期 ${task.previousPowerValue ?? '待补录'}）`}
            rules={[{ required: true }]}
          >
            <NumberInput min={0} />
          </Form.Item>
          <Button
            size="small"
            color="primary"
            loading={record.isPending}
            onClick={() => form.submit()}
          >
            保存总表读数
          </Button>
        </Form>
      )}
    </div>
  );
}
