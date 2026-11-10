import { Form, Selector, TextArea, Toast } from 'antd-mobile';
import {
  useMasterLeasesControllerForceTerminate,
  useMasterLeasesControllerTerminate,
  type TerminateMasterLeaseDtoPaymentMethod,
  type TerminateMasterLeaseDtoRecoverMethod,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { errorMessage } from '../../lib/format';

type TerminateDraft = {
  inspectionNote: string;
  damageDeduction?: number | null;
  paymentAmount?: number | null;
  paymentMethod: TerminateMasterLeaseDtoPaymentMethod[];
  recoverMethod: TerminateMasterLeaseDtoRecoverMethod[];
};

/** 办理普通退房或提交强制清退任务，二者共用验收与现场结清参数。 */
export default function TerminateMasterLeaseForm({
  leaseId,
  force,
  open,
  onClose,
  onSaved,
  onTask,
}: {
  leaseId: string;
  force: boolean;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  onTask: (taskId: string) => void;
}) {
  const [form] = Form.useForm<TerminateDraft>();
  const terminate = useMasterLeasesControllerTerminate({
    mutation: {
      onSuccess() {
        Toast.show('退房完成，合同已终止');
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const forceTerminate = useMasterLeasesControllerForceTerminate({
    mutation: {
      onSuccess(response) {
        Toast.show('强制清退任务已提交');
        if (response.data && 'taskId' in response.data)
          onTask(response.data.taskId);
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  return (
    <FormSheet
      open={open}
      form={form}
      title={force ? '强制清退' : '终止拿房合同'}
      submitText={force ? '提交清退任务' : '确认退房'}
      loading={terminate.isPending || forceTerminate.isPending}
      onClose={onClose}
    >
      <p>
        {force
          ? '将逐户办理在住租约退租，再终止拿房合同；任务进度可在详情中查看并重试。'
          : '存在生效租约时后端会阻止终止，请先退租或选择强制清退。'}
      </p>
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          inspectionNote: '',
          damageDeduction: 0,
          paymentMethod: ['BANK_TRANSFER'],
          recoverMethod: ['BANK_TRANSFER'],
        }}
        onFinish={(values: TerminateDraft) => {
          const data = {
            inspectionNote: values.inspectionNote.trim() || undefined,
            damageDeduction: values.damageDeduction ?? undefined,
            paymentAmount: values.paymentAmount ?? undefined,
            paymentMethod: values.paymentAmount
              ? values.paymentMethod[0]
              : undefined,
            recoverMethod: values.recoverMethod[0],
          };
          if (force) forceTerminate.mutate({ id: leaseId, data });
          else terminate.mutate({ id: leaseId, data });
        }}
      >
        <Form.Item name="inspectionNote" label="验收说明">
          <TextArea rows={2} maxLength={500} />
        </Form.Item>
        <Form.Item name="damageDeduction" label="损坏扣款">
          <NumberInput min={0} />
        </Form.Item>
        <Form.Item name="paymentAmount" label="现场结清应付金额">
          <NumberInput min={0} />
        </Form.Item>
        <Form.Item name="paymentMethod" label="付款方式">
          <Selector
            options={[
              { label: '银行转账', value: 'BANK_TRANSFER' },
              { label: '微信', value: 'WECHAT' },
              { label: '支付宝', value: 'ALIPAY' },
              { label: '现金', value: 'CASH' },
            ]}
          />
        </Form.Item>
        <Form.Item name="recoverMethod" label="押金回收方式">
          <Selector
            options={[
              { label: '银行转账', value: 'BANK_TRANSFER' },
              { label: '微信', value: 'WECHAT' },
              { label: '支付宝', value: 'ALIPAY' },
              { label: '现金', value: 'CASH' },
            ]}
          />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}
