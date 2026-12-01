import { usePermission } from '../../auth/AuthContext';
import { useState } from 'react';
import {
  canAdjustBillAmount,
  canCreateBillDifference,
  isBillAmountLocked,
} from '@rental-hub/api-client';
import { BillDifferenceButton } from './BillDifferenceButton';
import { BillRelatedBills } from './BillRelatedBills';
import {
  billClassification,
  billTitle,
  billBillingPeriodName,
  billBillingMonth,
} from '@rental-hub/api-client';
import { BillAdjustmentButton } from './BillAdjustmentButton';
import { BillHistory } from './BillHistory';
import { BillVoidButton } from './BillVoidButton';
import { App, Button, Descriptions, Drawer, Space, Tooltip } from 'antd';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';
import {
  BillCategory,
  BillSource,
  BillStatus,
  useBillsControllerRetryBilling,
  useBillsControllerGetById,
} from '@rental-hub/api-client';
import type { Bill, Payment } from '@rental-hub/api-client';
import {
  ConfirmButton,
  EnumStatusTag,
  MoneyText,
  ResizableTable,
  StatusTag,
  type ResizableColumnType,
} from '../../components';
import FlowReversalTag from '../flows/FlowReversalTag';
import RefundButton from './RefundButton';
import {
  BILL_SOURCE,
  BILL_STATUS,
  PAYMENT_METHOD,
  enumLabel,
} from '../../constants/enums';
import {
  billName,
  billRemaining,
  isOverdueBill,
  isRefundDueBill,
  isUnsettled,
  overdueDays,
  pendingReadingReason,
} from './bill';
import { flowAmountTone, isReversibleFlow } from '../flows/flow';
import { formatAmount, formatDate, formatDateTime } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

/** 账单明细抽屉：账单详情 + 收款流水（只读，冲正深链到收支流水页）+ 低频操作（退付/读数补录/重新出账/核销/作废/删除/期初核实） */
export function BillDetailDrawer({
  bill: selectedBill,
  onClose,
  onRefresh,
  onWriteOff,
}: {
  bill: Bill | null;
  onClose: () => void;
  onRefresh: () => void;
  onWriteOff: (bill: Bill) => void;
}) {
  const has = usePermission();
  const [relatedSelection, setRelatedSelection] = useState<{
    parentId: string;
    id: string;
  } | null>(null);
  const relatedBillId =
    relatedSelection?.parentId === selectedBill?.id
      ? relatedSelection?.id
      : null;
  const detailQuery = useBillsControllerGetById(
    relatedBillId ?? selectedBill?.id ?? '',
    {
      query: { enabled: Boolean(selectedBill) },
    },
  );
  const detail = detailQuery.data?.data || undefined;
  const bill = selectedBill
    ? relatedBillId && !detail
      ? null
      : { ...selectedBill, ...detail }
    : null;
  const close = () => {
    setRelatedSelection(null);
    onClose();
  };
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const navigate = useNavigate();

  const retryMutation = useBillsControllerRetryBilling({
    mutation: {
      onSuccess: () => {
        message.success('已重新出账');
        onRefresh();
        close();
      },
      onError: showError,
    },
  });
  const remaining = bill ? billRemaining(bill) : 0;
  const hasUtility = bill ? bill.category === BillCategory.UTILITY : false;
  // 已有收退款流水（或期初已收）的账单不能作废/删除：作废只清应收却留已收，删除更会抹掉流水证据
  const hasCashFlow = bill
    ? (bill.payments ?? []).length > 0 || bill.paidAmount !== 0
    : false;
  const canVoid = bill
    ? (isUnsettled(bill) ||
        (bill.totalAmount === 0 && bill.paidAmount === 0)) &&
      !hasCashFlow &&
      !detail?.adjustmentBills.some((item) => item.status !== 'VOID')
    : false;

  const paymentColumns: ResizableColumnType<Payment>[] = [
    {
      title: '收款时间',
      dataIndex: 'paidAt',
      key: 'paidAt',
      width: 150,
      minWidth: 130,
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '实收金额',
      dataIndex: 'amount',
      key: 'amount',
      width: 130,
      minWidth: 110,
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
      minWidth: 90,
      render: (value: string) => (
        <EnumStatusTag map={PAYMENT_METHOD} value={value} />
      ),
    },
    {
      title: '备注',
      dataIndex: 'note',
      key: 'note',
      width: 180,
      minWidth: 120,
      ellipsis: true,
      render: (value: string | null) => value || '-',
    },
    {
      title: '操作',
      key: 'action',
      width: 90,
      minWidth: 80,
      render: (_, record) =>
        has('payment:refund') && isReversibleFlow(record) ? (
          <Button
            type="link"
            size="small"
            danger
            onClick={() => {
              close();
              // 冲正统一在收支流水页执行：带流水对象跳转，自动打开冲正弹窗
              void navigate(`/payments?reverse=${record.id}`, {
                state: { reversePayment: record },
              });
            }}
          >
            去冲正
          </Button>
        ) : (
          '-'
        ),
    },
  ];

  return (
    <Drawer
      title={bill ? billTitle(bill) : '账单明细'}
      open={selectedBill !== null}
      loading={detailQuery.isLoading}
      onClose={close}
      styles={{ wrapper: { width: 640 } }}
      extra={
        bill && (
          <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
            {has('bill:adjust') && canAdjustBillAmount(bill) && (
              <BillAdjustmentButton bill={bill} onSuccess={onRefresh} />
            )}
            {has('bill:adjust') && canCreateBillDifference(bill) && (
              <BillDifferenceButton bill={bill} />
            )}
            {isRefundDueBill(bill) && (
              <RefundButton billId={bill.id} onSuccess={close} />
            )}
            {hasUtility && isUnsettled(bill) && !isBillAmountLocked(bill) && (
              <>
                {has(
                  pendingReadingReason(bill) === 'INVALID_READING'
                    ? 'bill:adjust'
                    : 'meter:record',
                ) && (
                  <Tooltip
                    title={
                      pendingReadingReason(bill) === 'INVALID_READING'
                        ? '这张账单水电读数异常（本期小于上期），去抄表台更正读数后自动重算金额'
                        : '这张账单还没有水电读数，去抄表台补录后自动重算金额'
                    }
                  >
                    <Button
                      size="small"
                      onClick={() => {
                        close();
                        // 读数录入统一在抄表台执行：带租约与账期月份跳转，自动预填补录弹窗
                        void navigate(
                          `/meter-readings?leaseId=${bill.leaseId}&month=${dayjs(bill.billingCycleStart).format('YYYY-MM')}`,
                        );
                      }}
                    >
                      {pendingReadingReason(bill) === 'INVALID_READING'
                        ? '读数更正'
                        : '读数补录'}
                    </Button>
                  </Tooltip>
                )}
                {has('bill:manage') && (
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
                )}
              </>
            )}
            {(bill.status === BillStatus.UNPAID ||
              bill.status === BillStatus.PARTIAL) &&
              has('bill:write_off') &&
              remaining > 0 && (
                <Tooltip title="确认这笔钱收不回来了，核销后不再计入待收">
                  <Button
                    size="small"
                    onClick={() => {
                      onWriteOff(bill);
                      close();
                    }}
                  >
                    核销
                  </Button>
                </Tooltip>
              )}
            {has('bill:void') && canVoid && (
              <BillVoidButton
                bill={bill}
                onVoided={() => {
                  onRefresh();
                  close();
                }}
              />
            )}
          </div>
        )
      }
    >
      {bill && (
        <Descriptions column={1} bordered size="small">
          <Descriptions.Item label="编号">{bill.ref}</Descriptions.Item>
          <Descriptions.Item label="账期">
            {billBillingMonth(bill).slice(0, 4)}年 ·{' '}
            {billBillingPeriodName(bill)}
          </Descriptions.Item>
          <Descriptions.Item label="账单名称">
            {billName(bill)}
          </Descriptions.Item>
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
          <Descriptions.Item label="账单分类">
            {billClassification(bill)}
          </Descriptions.Item>
          <Descriptions.Item label="账单来源">
            {bill.adjustmentType
              ? '差额调整单'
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
          <Descriptions.Item label="计费区间">
            {formatDate(bill.periodStart)} ~ {formatDate(bill.periodEnd)}
          </Descriptions.Item>
          <Descriptions.Item label="金额确认">
            {bill.confirmation === 'CONFIRMED'
              ? '已确认'
              : (bill.confirmationReason ?? '待抄表')}
          </Descriptions.Item>
          <Descriptions.Item label="账单抵扣">
            {formatAmount(bill.settlementOffsetAmount)}
          </Descriptions.Item>
          <Descriptions.Item label="应收金额">
            <Descriptions.Item label="金额锁定">
              {isBillAmountLocked(bill)
                ? '已锁定，通过关联差额单处理调整'
                : '未锁定'}
            </Descriptions.Item>
            {bill.note && (
              <Descriptions.Item label="备注">{bill.note}</Descriptions.Item>
            )}
            {bill.totalAmount === null
              ? '待确认'
              : formatAmount(bill.totalAmount)}
          </Descriptions.Item>
          <Descriptions.Item label="已结金额">
            {formatAmount(bill.paidAmount)}
          </Descriptions.Item>
          {bill.source === BillSource.HISTORY && (
            <Descriptions.Item label="导入时已收">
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
          <ResizableTable<Payment>
            rowKey="id"
            size="small"
            dataSource={bill.payments ?? []}
            columns={paymentColumns}
            scroll={{ x: 'max-content' }}
            pagination={false}
            locale={{ emptyText: '该账单暂无收款流水' }}
          />
        </div>
      )}
      {bill && <BillHistory billId={bill.id} />}
      {selectedBill && detail && (
        <BillRelatedBills
          detail={detail}
          onSelect={(id) => {
            if (selectedBill)
              setRelatedSelection({ parentId: selectedBill.id, id });
          }}
        />
      )}
    </Drawer>
  );
}
