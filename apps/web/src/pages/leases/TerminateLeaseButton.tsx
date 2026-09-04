import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Select,
  Space,
  Spin,
  Typography,
} from 'antd';
import { useNavigate } from 'react-router-dom';
import dayjs, { type Dayjs } from 'dayjs';
import {
  useBillsControllerList,
  useLeasesControllerGetById,
  useLeasesControllerTerminate,
  type TerminateLeaseDto,
  type TerminateLeaseResultDto,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';
import { formatAmount } from '../../lib/format';
import { enumOptions, PAYMENT_METHOD } from '../../constants/enums';

interface TerminateForm {
  inspectionNote?: string;
  damageDeduction?: number;
  terminateDate?: Dayjs;
  finalWaterReading?: number;
  finalPowerReading?: number;
  refundMethod?: string;
  unfinishedBillHandling?: string;
}

interface TerminateLeaseButtonProps {
  /** 租约 ID */
  leaseId: string;
  /** 退租成功后的回调（如刷新详情）；组件内部固定跳转验收单 */
  onSuccess?: () => void;
}

/**
 * 退租按钮 + 弹窗：验收说明、终表读数、损坏扣款、押金退回方式与未完成账单处理；
 * 成功后跳转验收单查看完整结算。
 * 弹窗打开时才懒加载租约详情与账单（React Query 缓存共享），挂载本身不产生请求。
 */
export default function TerminateLeaseButton({
  leaseId,
  onSuccess,
}: TerminateLeaseButtonProps) {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const showError = useErrorMessage();

  const [open, setOpen] = useState(false);
  const [terminateForm] = Form.useForm<TerminateForm>();
  // 退租日期实时监听：早于租约结束日时提示「提前退租，默认押金不退」（仅提示，F-20）
  const watchedTerminateDate = Form.useWatch('terminateDate', terminateForm);

  // 弹窗打开时才加载租约详情与账单（挂载本身不产生请求）
  const leaseQuery = useLeasesControllerGetById(leaseId, {
    query: { enabled: open },
  });
  const billsQuery = useBillsControllerList(
    { pageSize: 1000 },
    { query: { enabled: open } },
  );
  // 响应类型为 200/404 联合（404 时 data 为 void），用真值收窄出租约详情
  const lease = leaseQuery.data?.data || undefined;
  const loading = leaseQuery.isLoading || billsQuery.isLoading;

  // 自动续租中的「不定期」租约：无固定结束日，退租不构成违约
  const isOpenEnded = lease?.endDate === null || lease?.endDate === undefined;
  const unpaidBillsTotal = (billsQuery.data?.data?.items ?? [])
    .filter(
      (b) =>
        b.leaseId === leaseId &&
        (b.status === 'UNPAID' || b.status === 'PENDING'),
    )
    .reduce((sum, b) => sum + (b.totalAmount - b.paidAmount), 0);
  const depositAvailable = (lease?.deposits ?? []).reduce(
    (sum, d) => sum + (d.paidAmount - d.refundedAmount - d.deductedAmount),
    0,
  );

  const terminateMutation = useLeasesControllerTerminate({
    mutation: {
      onSuccess: (resp) => {
        const result = resp.data as TerminateLeaseResultDto;
        setOpen(false);
        if (result.isEarly) {
          message.warning('该租约为提前退租，默认押金不退');
        } else {
          message.success('退租完成');
        }
        onSuccess?.();
        // F-6：跳转验收单详情，查看完整结算（尾期账单 / 押金清算 / 结算单）
        if (result.checkoutId) {
          void navigate(`/checkouts/${result.checkoutId}`);
        }
      },
      onError: showError,
    },
  });

  /** 组装退租 DTO 并提交（字段均可选，缺省由后端按今天/默认策略处理） */
  const onTerminate = (values: TerminateForm) => {
    const dto: TerminateLeaseDto = {
      ...(values.inspectionNote
        ? { inspectionNote: values.inspectionNote }
        : {}),
      ...(values.damageDeduction !== undefined &&
      values.damageDeduction !== null
        ? { damageDeduction: values.damageDeduction }
        : {}),
      ...(values.terminateDate
        ? { terminateDate: values.terminateDate.format('YYYY-MM-DD') }
        : {}),
      ...(values.finalWaterReading !== undefined &&
      values.finalWaterReading !== null
        ? { finalWaterReading: values.finalWaterReading }
        : {}),
      ...(values.finalPowerReading !== undefined &&
      values.finalPowerReading !== null
        ? { finalPowerReading: values.finalPowerReading }
        : {}),
      ...(values.refundMethod
        ? {
            refundMethod:
              values.refundMethod as TerminateLeaseDto['refundMethod'],
          }
        : {}),
      ...(values.unfinishedBillHandling
        ? {
            unfinishedBillHandling:
              values.unfinishedBillHandling as TerminateLeaseDto['unfinishedBillHandling'],
          }
        : {}),
    };
    terminateMutation.mutate({ id: leaseId, data: dto });
  };

  return (
    <>
      <Button danger onClick={() => setOpen(true)}>
        退租
      </Button>
      <Modal
        title="退租"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => {
          if (lease) terminateForm.submit();
        }}
        confirmLoading={terminateMutation.isPending}
        destroyOnHidden
      >
        {loading || !lease ? (
          <div style={{ padding: 32, textAlign: 'center' }}>
            <Spin />
          </div>
        ) : (
          <>
            <Typography.Paragraph type="secondary">
              退租将完成验收、录入终表读数、生成尾账、执行押金抵扣并释放房间，操作后租约状态变为已终止。
            </Typography.Paragraph>
            {isOpenEnded ? (
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 16 }}
                message="自动续租期退租"
                description="该租约为自动续租中的不定期租约，无固定结束日，任何时点退租均不构成违约，押金按正常结算流程处理。"
              />
            ) : (
              watchedTerminateDate &&
              dayjs(watchedTerminateDate).isBefore(
                dayjs(lease.endDate),
                'day',
              ) && (
                <Alert
                  type="warning"
                  showIcon
                  style={{ marginBottom: 16 }}
                  message="提前退租"
                  description="退租日期早于租约结束日，默认押金不退。请与租客确认后再提交（仅提示，不强制）。"
                />
              )
            )}
            <Typography.Paragraph type="secondary">
              未结账单合计：{formatAmount(unpaidBillsTotal)} 元；押金可用额：
              {formatAmount(depositAvailable)}{' '}
              元。押金将按未结账单余额自动抵扣，余款按所选方式退回。
            </Typography.Paragraph>
            <Form<TerminateForm>
              form={terminateForm}
              layout="vertical"
              preserve={false}
              onFinish={onTerminate}
            >
              <Form.Item name="terminateDate" label="退租日期（缺省今天）">
                <DatePicker style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item name="inspectionNote" label="验收说明">
                <Input.TextArea rows={2} placeholder="请输入房屋验收情况" />
              </Form.Item>
              <Space size={16} wrap>
                <Form.Item name="damageDeduction" label="损坏扣款（元，可选）">
                  <InputNumber min={0} precision={2} style={{ width: 160 }} />
                </Form.Item>
                <Form.Item
                  name="finalWaterReading"
                  label="终表水表读数（可选）"
                >
                  <InputNumber min={0} precision={2} style={{ width: 160 }} />
                </Form.Item>
                <Form.Item
                  name="finalPowerReading"
                  label="终表电表读数（可选）"
                >
                  <InputNumber min={0} precision={2} style={{ width: 160 }} />
                </Form.Item>
              </Space>
              <Form.Item name="refundMethod" label="押金余款退回方式">
                <Select
                  allowClear
                  options={enumOptions(PAYMENT_METHOD)}
                  placeholder="缺省银行转账"
                />
              </Form.Item>
              <Form.Item
                name="unfinishedBillHandling"
                label="未完成账单处理"
                initialValue="UNIFIED"
                extra="统一结算：所有未完成账单核销（备注退租统一结算）；逐个结算：需先对每笔未完成账单收款后再结算。"
              >
                <Radio.Group>
                  <Radio.Button value="UNIFIED">
                    统一结算（自动核销）
                  </Radio.Button>
                  <Radio.Button value="INDIVIDUAL">
                    逐个结算（先收款）
                  </Radio.Button>
                </Radio.Group>
              </Form.Item>
            </Form>
          </>
        )}
      </Modal>
    </>
  );
}
