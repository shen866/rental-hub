import { leaseLiabilityEndDate } from '../../lib/checkout';
import { useState } from 'react';
import {
  Alert,
  App,
  Button,
  DatePicker,
  Form,
  Modal,
  Select,
  Spin,
  Typography,
} from 'antd';
import { useNavigate } from 'react-router-dom';
import dayjs, { type Dayjs } from 'dayjs';
import {
  useBillsControllerLeaseGroups,
  useLeasesControllerGetById,
  useLeasesControllerTerminate,
  type TerminateLeaseDto,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';
import { formatAmount, formatDate } from '../../lib/format';
import {
  TERMINATION_REASON_OPTIONS,
  terminationLiabilityDescription,
} from '../../lib/checkout';

interface TerminateForm {
  terminationReason?: TerminateLeaseDto['terminationReason'];
  terminateDate?: Dayjs;
}

interface TerminateLeaseButtonProps {
  /** 租约 ID */
  leaseId: string;
  /** 退租发起成功后的回调（如刷新详情）；组件内部固定跳转退房结算页 */
  onSuccess?: () => void;
}

/**
 * 退租按钮 + 弹窗（两阶段流程之发起阶段）：
 * 只确认退租日期与发起方式，提交后终止租约、释放房间并生成「待结算」验收单；
 * 定损 / 终表读数 / 租金结算方式 / 押金退付在退房结算页「办理结算」时录入。
 * 弹窗打开时才懒加载租约详情（React Query 缓存共享），挂载本身不产生请求。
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
  // 日期决定违约责任，未选日期时按今天预览。
  const watchedTerminateDate = Form.useWatch('terminateDate', terminateForm);
  const terminationReason = Form.useWatch('terminationReason', terminateForm);

  // 弹窗打开时才加载租约详情（挂载本身不产生请求）
  const leaseQuery = useLeasesControllerGetById(leaseId, {
    query: { enabled: open },
  });
  // 租约级未结账单分组（单组），发起前展示未收情况
  const billsGroupQuery = useBillsControllerLeaseGroups(
    { leaseId, pageSize: 1 },
    { query: { enabled: open } },
  );
  // 响应类型为 200/404 联合（404 时 data 为 void），用真值收窄出租约详情
  const lease = leaseQuery.data?.data || undefined;
  const loading = leaseQuery.isLoading || billsGroupQuery.isLoading;

  // 自动续租中的「不定期」租约：无固定结束日，退租不构成违约
  const isOpenEnded = lease?.endDate === null || lease?.endDate === undefined;
  const liabilityEndDate = lease ? leaseLiabilityEndDate(lease) : undefined;
  const isEarly = Boolean(
    liabilityEndDate &&
    dayjs(watchedTerminateDate ?? dayjs()).isBefore(
      dayjs(liabilityEndDate),
      'day',
    ),
  );
  const liabilityDescription = terminationLiabilityDescription(
    isEarly,
    terminationReason,
    lease?.depositAmount ?? 0,
  );
  const unpaidBillsTotal =
    billsGroupQuery.data?.data?.items[0]?.totalRemaining ?? 0;

  const terminateMutation = useLeasesControllerTerminate({
    mutation: {
      onSuccess: (resp) => {
        const result = resp.data as { checkoutId?: string };
        setOpen(false);
        message.success('退租已发起，请到退房结算完成定损与收退结算');
        onSuccess?.();
        // 跳转退房结算页办理结算（定损/终表读数/收退）
        if (result.checkoutId) {
          void navigate(`/checkouts/${result.checkoutId}`);
        }
      },
      onError: showError,
    },
  });

  /** 组装退租发起 DTO（initiateOnly：结算信息在退房结算页办理时提交） */
  const onTerminate = (values: TerminateForm) => {
    terminateMutation.mutate({
      id: leaseId,
      data: {
        initiateOnly: true,
        terminationReason: values.terminationReason,
        ...(values.terminateDate
          ? { terminateDate: values.terminateDate.format('YYYY-MM-DD') }
          : {}),
      },
    });
  };

  return (
    <>
      <Button danger onClick={() => setOpen(true)}>
        退租
      </Button>
      <Modal
        title="发起退租"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => {
          if (lease) terminateForm.submit();
        }}
        okButtonProps={{ disabled: !lease }}
        confirmLoading={terminateMutation.isPending}
        destroyOnHidden
        okText="✓ 确认退租"
      >
        {loading || !lease ? (
          <div style={{ padding: 32, textAlign: 'center' }}>
            <Spin />
          </div>
        ) : (
          <>
            <Typography.Paragraph type="secondary">
              确认退租后合同进入「待退房」（停止自动出账，由退租流程接管），并生成「待结算」验收单；
              在办理结算完成时租约终止、房间释放。定损、终表读数与押金收退请到退房结算页办理。
              未付的周期账单保持不变，退租后走正常收款。
            </Typography.Paragraph>
            <Typography.Paragraph>
              原始签约到期日：{formatDate(lease.signedEndDate)}
              ；责任判断到期日：{formatDate(liabilityEndDate)}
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
              {formatAmount(
                (lease.deposits ?? []).reduce(
                  (sum, d) =>
                    sum + (d.paidAmount - d.refundedAmount - d.deductedAmount),
                  0,
                ),
              )}{' '}
              元（结算时全额计入结算账单轧差，扣减在结算中体现）。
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
            </Form>
          </>
        )}
      </Modal>
    </>
  );
}
