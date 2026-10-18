import {
  Alert,
  App,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Typography,
} from 'antd';
import {
  ApiError,
  useMasterLeasesControllerForceTerminate,
  useMasterLeasesControllerTerminate,
} from '@rental-hub/api-client';
import type {
  ForceTerminateMasterLeaseResultDto,
  TerminateMasterLeaseDto,
} from '@rental-hub/api-client';
import {
  enumLabel,
  enumOptions,
  LEASE_STATUS,
  PAYMENT_METHOD,
} from '../../constants/enums';
import { formatAmount, formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

interface TerminateFormValues {
  inspectionNote?: string;
  damageDeduction?: number;
  paymentAmount?: number;
  paymentMethod?: string;
  recoverMethod?: string;
}

/** 终止被阻塞时后端 409 body 里的待清租约 */
interface BlockedLease {
  leaseId: string;
  roomId: string;
  roomNo?: string;
  status: string;
  endDate: string;
}

function extractBlockedLeases(error: unknown): BlockedLease[] | null {
  if (!(error instanceof ApiError)) {
    return null;
  }
  const body = error.body as {
    blockedLeases?: BlockedLease[];
    extra?: { blockedLeases?: BlockedLease[] };
  } | null;
  const list = body?.blockedLeases ?? body?.extra?.blockedLeases;
  return Array.isArray(list) && list.length > 0 ? list : null;
}

/** 将已校验的退房表单转为请求。 */
function toTerminateDto(values: TerminateFormValues): TerminateMasterLeaseDto {
  return {
    inspectionNote: values.inspectionNote,
    damageDeduction: values.damageDeduction,
    paymentAmount: values.paymentAmount,
    paymentMethod: values.paymentAmount
      ? (values.paymentMethod as TerminateMasterLeaseDto['paymentMethod'])
      : undefined,
    recoverMethod:
      values.recoverMethod as TerminateMasterLeaseDto['recoverMethod'],
  };
}

/** 终止/强制清退弹窗：两者共享同一套退房表单，区别在提示文案与调用的接口 */
export function TerminateMasterLeaseModal({
  open,
  mode,
  masterLeaseId,
  amountsLoading,
  unpaidExpensesTotal,
  depositAvailable,
  onClose,
  onSaved,
  onForceAccepted,
}: {
  open: boolean;
  mode: 'terminate' | 'force';
  masterLeaseId: string;
  amountsLoading: boolean;
  unpaidExpensesTotal: number;
  depositAvailable: number;
  onClose: () => void;
  onSaved: () => void;
  /** 强制清退受理后返回 taskId，供合同详情页展示后台进度 */
  onForceAccepted?: (taskId: string) => void;
}) {
  const { message, modal } = App.useApp();
  const showError = useErrorMessage();
  const [form] = Form.useForm<TerminateFormValues>();
  const isForce = mode === 'force';

  const showBlockedLeases = (error: unknown): boolean => {
    const blocked = extractBlockedLeases(error);
    if (!blocked) {
      return false;
    }
    modal.warning({
      title: '无法终止：公寓内存在生效中的租约',
      content: (
        <div>
          <p>请先退租或等待以下租约结束，或使用「强制清退」：</p>
          <ul>
            {blocked.map((b) => (
              <li key={b.leaseId}>
                房间 {b.roomNo ?? b.roomId}，状态{' '}
                {enumLabel(LEASE_STATUS, b.status)}，到期日{' '}
                {formatDate(b.endDate)}
              </li>
            ))}
          </ul>
        </div>
      ),
    });
    return true;
  };

  const terminateMutation = useMasterLeasesControllerTerminate({
    mutation: {
      onSuccess: () => {
        message.success('退房完成，合同已终止');
        onClose();
        onSaved();
      },
      onError: (err) => {
        if (!showBlockedLeases(err)) {
          showError(err);
        }
      },
    },
  });

  const forceTerminateMutation = useMasterLeasesControllerForceTerminate({
    mutation: {
      onSuccess: (response) => {
        const result =
          response.data as unknown as ForceTerminateMasterLeaseResultDto;
        message.success('强制清退任务已提交，后台执行中');
        onClose();
        onSaved();
        onForceAccepted?.(result.taskId);
      },
      onError: (err) => {
        showError(err);
      },
    },
  });

  const activeMutation = isForce ? forceTerminateMutation : terminateMutation;

  const onOk = async () => {
    const values = await form.validateFields();
    activeMutation.mutate({ id: masterLeaseId, data: toTerminateDto(values) });
  };

  return (
    <Modal
      title={isForce ? '强制清退' : '终止合同（退房）'}
      open={open}
      onOk={() => void onOk()}
      confirmLoading={activeMutation.isPending}
      onCancel={onClose}
      destroyOnHidden
      width={640}
    >
      {isForce && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="强制清退将提交后台任务：逐个办理在住租约退租，再终止拿房合同。受理后可在合同详情查看进度，失败可重试；清退损失可在退房结算页「登记清退损失」登记为经营支出。"
        />
      )}
      <Typography.Paragraph type="secondary">
        {amountsLoading
          ? '未结应付与押金数据加载中…'
          : `未结应付合计：${formatAmount(unpaidExpensesTotal)} 元；房东押金可用额：${formatAmount(depositAvailable)} 元。`}
        {isForce
          ? '将结清未结应付，押金按房东验收结果扣减/回收。'
          : '退房将结清未结应付，押金按房东验收结果扣减/回收。'}
      </Typography.Paragraph>
      <Form form={form} layout="vertical" preserve={false}>
        <Form.Item name="inspectionNote" label="验收说明">
          <Input.TextArea rows={2} />
        </Form.Item>
        <Form.Item name="damageDeduction" label="损坏扣款（从押金中扣减）">
          <InputNumber min={0} precision={2} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item
          name="paymentAmount"
          label="现场结清应付金额"
          rules={[
            {
              validator: (_, value: number | null | undefined) =>
                value == null || value > 0
                  ? Promise.resolve()
                  : Promise.reject(new Error('付款金额必须大于 0')),
            },
          ]}
        >
          <InputNumber min={0} precision={2} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item
          name="paymentMethod"
          label="付款方式"
          rules={[
            ({ getFieldValue }) => ({
              validator: (_, value) =>
                getFieldValue('paymentAmount') && !value
                  ? Promise.reject(new Error('结清应付时必须指定付款方式'))
                  : Promise.resolve(),
            }),
          ]}
        >
          <Select allowClear options={enumOptions(PAYMENT_METHOD)} />
        </Form.Item>
        <Form.Item name="recoverMethod" label="押金回收方式">
          <Select allowClear options={enumOptions(PAYMENT_METHOD)} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
