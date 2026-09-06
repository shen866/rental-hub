import RentSettlementFields from './RentSettlementFields';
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
import {
  TERMINATION_REASON_OPTIONS,
  terminationLiabilityDescription,
} from '../../lib/checkout';
import { enumOptions, PAYMENT_METHOD } from '../../constants/enums';

interface TerminateForm {
  rentSettlementMode?: TerminateLeaseDto['rentSettlementMode'];
  dailyRent?: number;
  dailyRentStartDate?: Dayjs;
  terminationReason?: TerminateLeaseDto['terminationReason'];
  inspectionNote?: string;
  damageDeduction?: number;
  terminateDate?: Dayjs;
  finalWaterReading?: number;
  finalPowerReading?: number;
  refundMethod?: string;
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
  // 日期和发起方式共同决定违约责任，未选日期时按今天预览。
  const watchedTerminateDate = Form.useWatch('terminateDate', terminateForm);
  const terminationReason = Form.useWatch('terminationReason', terminateForm);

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
  const isEarly =
    !isOpenEnded &&
    dayjs(watchedTerminateDate ?? dayjs()).isBefore(
      dayjs(lease?.endDate),
      'day',
    );
  const liabilityDescription = terminationLiabilityDescription(
    isEarly,
    terminationReason,
    lease?.depositAmount ?? 0,
  );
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
        message.success('退租完成，请核对结算单中的押金和违约赔偿');
        onSuccess?.();
        // F-6：跳转验收单详情，查看完整结算（尾期账单 / 押金清算 / 结算单）
        if (result.checkoutId) {
          void navigate(`/checkouts/${result.checkoutId}`);
        }
      },
      onError: showError,
    },
  });

  /** 组装退租 DTO 并提交，提前退租必须指定发起方式 */
  const onTerminate = (values: TerminateForm) => {
    const dto: TerminateLeaseDto = {
      rentSettlementMode: values.rentSettlementMode ?? 'MONTHLY',
      ...(values.rentSettlementMode === 'DAILY'
        ? {
            dailyRent: values.dailyRent,
            dailyRentStartDate: values.dailyRentStartDate?.format('YYYY-MM-DD'),
          }
        : {}),
      terminationReason: values.terminationReason,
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
              退租将完成验收、录入终表读数、生成轧差结算账单（租金多退少补、尾期水电、定损、违约金与应退押金）并释放房间；未付的周期账单保持不变，退租后走正常收款。
            </Typography.Paragraph>
            <Alert
              type={
                isEarly && terminationReason !== 'MUTUAL' ? 'warning' : 'info'
              }
              showIcon
              style={{ marginBottom: 16 }}
              message={
                isEarly
                  ? '提前退租责任'
                  : isOpenEnded
                    ? '自动续租期退租'
                    : '正常到期退租'
              }
              description={liabilityDescription}
            />
            <Typography.Paragraph type="secondary">
              未结账单合计：{formatAmount(unpaidBillsTotal)}
              元（退租后按原额继续收取）；已收押金：
              {formatAmount(depositAvailable)}{' '}
              元（结算时全额计入结算账单轧差，扣减在账单中体现）。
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
              <RentSettlementFields
                startDate={lease.startDate}
                terminateDate={watchedTerminateDate ?? dayjs()}
              />
              <Form.Item
                name="terminationReason"
                label="退租发起方式"
                rules={[
                  { required: isEarly, message: '提前退租请选择退租发起方式' },
                ]}
              >
                <Select
                  options={TERMINATION_REASON_OPTIONS}
                  placeholder="请选择退租发起方式"
                />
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
              <Form.Item name="refundMethod" label="押金退付方式">
                <Select
                  allowClear
                  options={enumOptions(PAYMENT_METHOD)}
                  placeholder="缺省银行转账"
                />
              </Form.Item>
            </Form>
          </>
        )}
      </Modal>
    </>
  );
}
