import { BillAdjustmentButton, BillHistory } from './BillAdjustmentButton';
import { App, Button, Descriptions, Drawer, Space, Table, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  BillItemCategory,
  BillSource,
  BillStatus,
  useBillsControllerRemove,
  useBillsControllerRetryBilling,
  useBillsControllerVoid,
} from '@rental-hub/api-client';
import type { Bill, Payment } from '@rental-hub/api-client';
import {
  ConfirmButton,
  EnumStatusTag,
  FlowReversalTag,
  MoneyText,
  StatusTag,
} from '../../components';
import RefundButton from '../../components/RefundButton';
import {
  BILL_SOURCE,
  BILL_STATUS,
  PAYMENT_METHOD,
  enumLabel,
} from '../../constants/enums';
import {
  billRemaining,
  depositBillName,
  isOverdueBill,
  isUnsettled,
  overdueDays,
} from '../../lib/bill';
import { flowAmountTone, isReversibleFlow } from '../../lib/flow';
import { formatAmount, formatDate, formatDateTime } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

/** 账单明细抽屉：账单详情 + 收款流水（冲正入口）+ 低频操作（退付/读数补录/重新出账/核销/作废/删除/期初核实） */
export function BillDetailDrawer({
  bill,
  onClose,
  onRefresh,
  onEditReading,
  onWriteOff,
  onVerify,
  onReverse,
}: {
  bill: Bill | null;
  onClose: () => void;
  onRefresh: () => void;
  onEditReading: (bill: Bill) => void;
  onWriteOff: (bill: Bill) => void;
  onVerify: (bill: Bill) => void;
  onReverse: (payment: Payment) => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();

  const retryMutation = useBillsControllerRetryBilling({
    mutation: {
      onSuccess: () => {
        message.success('已重新出账');
        onRefresh();
      },
      onError: showError,
    },
  });
  const voidMutation = useBillsControllerVoid({
    mutation: {
      onSuccess: () => {
        message.success('账单已作废');
        onRefresh();
      },
      onError: showError,
    },
  });
  const removeMutation = useBillsControllerRemove({
    mutation: {
      onSuccess: () => {
        message.success('账单已删除');
        onRefresh();
      },
      onError: showError,
    },
  });

  const remaining = bill ? billRemaining(bill) : 0;
  const hasUtility = bill
    ? (bill.items ?? []).some((i) => i.category === BillItemCategory.UTILITY)
    : false;
  // 已有收退款流水（或期初已收）的账单不能作废/删除：作废只清应收却留已收，删除更会抹掉流水证据
  const hasCashFlow = bill
    ? (bill.payments ?? []).length > 0 || bill.paidAmount !== 0
    : false;
  const canVoid = bill
    ? (isUnsettled(bill) ||
        (bill.status === BillStatus.PAID &&
          bill.totalAmount === 0 &&
          bill.paidAmount === 0)) &&
      !hasCashFlow
    : false;
  const canRemove = bill
    ? (bill.status === BillStatus.PAID || bill.status === BillStatus.VOID) &&
      bill.totalAmount === 0 &&
      !hasCashFlow
    : false;

  const paymentColumns: ColumnsType<Payment> = [
    {
      title: '收款时间',
      dataIndex: 'paidAt',
      key: 'paidAt',
      width: 150,
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '实收金额',
      dataIndex: 'amount',
      key: 'amount',
      align: 'right',
      render: (value: number, record) => (
        <Space size={4}>
          <MoneyText value={value} tone={flowAmountTone(value, 'green')} />
          <FlowReversalTag
            reversalOfId={record.reversalOfId}
            reversedAt={record.reversedAt}
          />
        </Space>
      ),
    },
    {
      title: '方式',
      dataIndex: 'method',
      key: 'method',
      width: 90,
      render: (value: string) => (
        <EnumStatusTag map={PAYMENT_METHOD} value={value} />
      ),
    },
    {
      title: '备注',
      dataIndex: 'note',
      key: 'note',
      ellipsis: true,
      render: (value: string | null) => value || '-',
    },
    {
      title: '操作',
      key: 'action',
      width: 70,
      render: (_, record) =>
        isReversibleFlow(record) ? (
          <Button
            type="link"
            size="small"
            danger
            onClick={() => onReverse(record)}
          >
            冲正
          </Button>
        ) : (
          '-'
        ),
    },
  ];

  return (
    <Drawer
      title="账单明细"
      open={bill !== null}
      onClose={onClose}
      styles={{ wrapper: { width: 460 } }}
      extra={
        bill && (
          <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
            {bill.source === BillSource.PERIODIC &&
              bill.status !== BillStatus.VOID &&
              bill.status !== BillStatus.WRITTEN_OFF &&
              bill.status !== BillStatus.UNVERIFIED && (
                <BillAdjustmentButton bill={bill} onSuccess={onRefresh} />
              )}
            {bill.status === BillStatus.UNVERIFIED && (
              <Tooltip title="核实该历史账单截至数据截止日前一日的累计已收">
                <Button
                  type="primary"
                  size="small"
                  onClick={() => {
                    onVerify(bill);
                    onClose();
                  }}
                >
                  核实期初已收
                </Button>
              </Tooltip>
            )}
            {(bill.source === BillSource.SETTLEMENT ||
              bill.status === BillStatus.REFUND_PENDING) &&
              remaining < 0 && (
                <RefundButton
                  billId={bill.id}
                  onSuccess={() => {
                    onClose();
                    onRefresh();
                  }}
                />
              )}
            {hasUtility && isUnsettled(bill) && (
              <>
                <Tooltip title="这张账单还没有水电读数，补录后才能算出金额">
                  <Button
                    size="small"
                    onClick={() => {
                      onEditReading(bill);
                      onClose();
                    }}
                  >
                    读数补录
                  </Button>
                </Tooltip>
                <Tooltip title="抄表读数更新后，按新读数重新计算这张账单">
                  <span>
                    <ConfirmButton
                      title="按已有抄表读数重新计算水电金额？"
                      onConfirm={() => retryMutation.mutate({ id: bill.id })}
                    >
                      重新出账
                    </ConfirmButton>
                  </span>
                </Tooltip>
              </>
            )}
            {bill.status === BillStatus.UNPAID && remaining > 0 && (
              <Tooltip title="确认这笔钱收不回来了，核销后不再计入待收">
                <Button
                  size="small"
                  onClick={() => {
                    onWriteOff(bill);
                    onClose();
                  }}
                >
                  核销
                </Button>
              </Tooltip>
            )}
            {canVoid && (
              <ConfirmButton
                title="确认作废该账单？"
                description="作废后不可恢复，条目金额将清零。"
                danger
                onConfirm={() => voidMutation.mutate({ id: bill.id })}
              >
                作废
              </ConfirmButton>
            )}
            {canRemove && (
              <ConfirmButton
                title="确认删除该账单？"
                description="仅零额的已结清/已作废账单可删除。"
                danger
                onConfirm={() => removeMutation.mutate({ id: bill.id })}
              >
                删除
              </ConfirmButton>
            )}
          </div>
        )
      }
    >
      {bill && (
        <Descriptions column={1} bordered size="small">
          <Descriptions.Item label="房间">
            {bill.lease?.room?.apartment?.name ?? ''}{' '}
            {bill.lease?.room?.roomNo ?? ''}
          </Descriptions.Item>
          <Descriptions.Item label="租客">
            {bill.lease?.tenant?.name ?? ''}
          </Descriptions.Item>
          <Descriptions.Item label="出账日 / 截止日">
            {formatDate(bill.billingDate)} ~ {formatDate(bill.dueDate)}
          </Descriptions.Item>
          <Descriptions.Item label="来源">
            {bill.source === BillSource.DEPOSIT
              ? (depositBillName(bill) ?? enumLabel(BILL_SOURCE, bill.source))
              : enumLabel(BILL_SOURCE, bill.source)}
          </Descriptions.Item>
          <Descriptions.Item label="状态">
            <div
              style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}
            >
              <EnumStatusTag map={BILL_STATUS} value={bill.status} />
              {isOverdueBill(bill) && (
                <StatusTag tone="red">逾期 {overdueDays(bill)} 天</StatusTag>
              )}
            </div>
          </Descriptions.Item>
          <Descriptions.Item label="应收金额">
            {formatAmount(bill.totalAmount)}
          </Descriptions.Item>
          <Descriptions.Item label="已收">
            {formatAmount(bill.paidAmount)}
          </Descriptions.Item>
          {bill.source === BillSource.HISTORY && (
            <Descriptions.Item label="期初已收">
              {formatAmount(bill.openingPaidAmount)}
            </Descriptions.Item>
          )}
          {bill.historicalRef && (
            <Descriptions.Item label="来源账单编号">
              {bill.historicalRef}
            </Descriptions.Item>
          )}
          <Descriptions.Item
            label={remaining < 0 ? '待退付（净退付余额）' : '待收'}
          >
            <MoneyText
              value={Math.abs(remaining)}
              tone={remaining > 0 ? 'red' : 'green'}
            />
          </Descriptions.Item>
        </Descriptions>
      )}

      {bill && (
        <div style={{ marginTop: 20 }}>
          <div style={{ marginBottom: 8, fontWeight: 600 }}>收款流水</div>
          <Table<Payment>
            rowKey="id"
            size="small"
            dataSource={bill.payments ?? []}
            columns={paymentColumns}
            pagination={false}
            locale={{ emptyText: '该账单暂无收款流水' }}
          />
        </div>
      )}
      {bill && <BillHistory billId={bill.id} />}
    </Drawer>
  );
}
