import usePopupTarget from '../../../hooks/usePopupTarget';
import ResponsivePopup from '../../../components/ResponsivePopup/ResponsivePopup';
import { CollectMoneyOutline } from 'antd-mobile-icons';
import {
  TextArea,
  ActionSheet,
  Button,
  Dialog,
  Form,
  Toast,
} from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  invalidateBillQueries,
  canCreateBillDifference,
  billVoidConfirmation,
  useBillsControllerRetryBilling,
  useBillsControllerVoid,
  useBillsControllerWriteOff,
} from '@rental-hub/api-client';
import type { BillDetailResponseDto } from '@rental-hub/api-client';
import { useState } from 'react';
import SheetForm from '../../../components/SheetForm';
import { getErrorMessage } from '../../../lib/format';
import MeterReadingPopup from './MeterReadingPopup';
import FeeReceiptPopup from './FeeReceiptPopup';
import BillRefundPopup from './BillRefundPopup';
import { useNavigate } from 'react-router-dom';
import BillAdjustmentPopup from './BillAdjustmentPopup';

interface Props {
  bill: BillDetailResponseDto;
  canManage: boolean;
  canAdjust: boolean;
  canCollect: boolean;
  canMeter: boolean;
  canRefund: boolean;
  canVoid: boolean;
  canWriteOff: boolean;
  action: 'meter' | 'refund' | null;
  onAction: (action: 'meter' | 'refund' | null) => void;
}

/** 仅展示当前账单状态允许的操作。 */
export default function BillActions({
  bill,
  canManage,
  canAdjust,
  canCollect,
  canMeter,
  canRefund,
  canVoid,
  canWriteOff,
  action,
  onAction,
}: Props) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [moreOpen, setMoreOpen] = useState(false);
  const [writingOff, setWritingOff] = useState(false);
  const [receipt, setReceipt] = useState<'recovery' | 'reduction'>();
  const [adjusting, setAdjusting] = useState(false);
  const [refundOpen, refundTransition] = usePopupTarget(action === 'refund');
  const retryBilling = useBillsControllerRetryBilling({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '已重新出账' });
        await invalidateBillQueries(queryClient);
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const voidMutation = useBillsControllerVoid({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '费用已作废' });
        await invalidateBillQueries(queryClient);
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const writeOffMutation = useBillsControllerWriteOff({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '费用尾款已核销' });
        setWritingOff(false);
        await invalidateBillQueries(queryClient);
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const collectible =
    ['UNPAID', 'PARTIAL', 'PENDING'].includes(bill.status) &&
    bill.totalAmount > 0 &&
    bill.collectibleAmount > 0;
  const refundable =
    bill.refundAvailable > 0 &&
    (bill.status === 'REFUND_PENDING' ||
      (['SETTLEMENT', 'EXTRA'].includes(bill.source) && bill.totalAmount < 0));
  const voidable =
    bill.paidAmount === 0 &&
    !bill.adjustmentBills.some((item) => item.status !== 'VOID') &&
    ((bill.adjustmentType && bill.status === 'REFUND_PENDING') ||
      bill.status === 'UNPAID' ||
      bill.status === 'PENDING' ||
      (bill.status === 'PAID' && bill.totalAmount === 0));
  const writeOffable =
    ['UNPAID', 'PARTIAL'].includes(bill.status) &&
    bill.confirmedAmount > bill.paidAmount;
  const hasUtility = bill.category === 'UTILITY';
  const canRetryBilling =
    canManage &&
    bill.source !== 'HISTORY' &&
    hasUtility &&
    bill.status === 'PENDING';
  const adjustable = canAdjust && canCreateBillDifference(bill);
  const voidConfirmation = billVoidConfirmation(bill);

  const meter = canMeter && bill.status === 'PENDING';
  const collect = canCollect && collectible && !!bill.statementId;
  const refund = canRefund && refundable;

  async function handleRetry() {
    if (
      await Dialog.confirm({
        content: '按已有读数确认这项水电费用并出账？',
      })
    ) {
      retryBilling.mutate({ id: bill.id });
    }
  }

  /** 作废前列明对当前账单的影响，并等待服务端完成操作。 */
  function handleVoid() {
    void Dialog.confirm({
      title: voidConfirmation.title,
      content: (
        <div className="flex flex-col gap-3">
          {voidConfirmation.effects.map((effect) => (
            <p key={effect}>{effect}</p>
          ))}
        </div>
      ),
      confirmText: '确认作废',
      cancelText: '取消',
      onConfirm: async () => {
        await voidMutation.mutateAsync({ id: bill.id });
      },
    });
  }

  const canRecover = canCollect && bill.recoverableAmount > 0;
  const moreActions = [
    ...(adjustable && collect && bill.collectibleAmount > 0.01
      ? [
          {
            key: 'reduced-payment',
            text: '减免并收款',
            onClick: () => setReceipt('reduction'),
          },
        ]
      : []),
    ...(adjustable
      ? [
          {
            key: 'adjust',
            text: '开具差额调整单',
            onClick: () => setAdjusting(true),
          },
        ]
      : []),
    ...(canRetryBilling
      ? [
          {
            key: 'retry',
            text: '重新出账',
            disabled: retryBilling.isPending,
            onClick: () => void handleRetry(),
          },
        ]
      : []),
    ...(canWriteOff && writeOffable
      ? [
          {
            key: 'writeOff',
            text: '核销尾款',
            danger: true,
            onClick: () => setWritingOff(true),
          },
        ]
      : []),
    ...(canVoid && voidable
      ? [
          {
            key: 'void',
            text: '作废费用',
            danger: true,
            disabled: voidMutation.isPending,
            onClick: handleVoid,
          },
        ]
      : []),
  ];
  return (
    <>
      {(moreActions.length > 0 || meter || collect || canRecover || refund) && (
        <div
          className="sticky bottom-0 z-1
          [padding:var(--space-8)_var(--space-12)_max(var(--space-8),env(safe-area-inset-bottom))] flex
          flex-wrap justify-end items-center gap-2 bg-surface border border-solid border-line rounded-ui-card"
        >
          {moreActions.length > 0 && (
            <Button size="small" onClick={() => setMoreOpen(true)}>
              更多操作
            </Button>
          )}
          {meter && (
            <Button
              size="small"
              color="primary"
              onClick={() => onAction('meter')}
            >
              录入水电读数
            </Button>
          )}
          {collect && (
            <Button
              size="small"
              color="primary"
              fill={meter ? 'outline' : 'solid'}
              onClick={() =>
                void navigate(
                  `/leases/${bill.leaseId}/collect?statementId=${bill.statementId}`,
                )
              }
            >
              登记收款
            </Button>
          )}
          {canRecover && (
            <Button
              size="small"
              color="primary"
              onClick={() => setReceipt('recovery')}
            >
              登记追缴
            </Button>
          )}
          {refund && (
            <Button
              size="small"
              color="primary"
              onClick={() => onAction('refund')}
            >
              登记退付
            </Button>
          )}
        </div>
      )}
      <ActionSheet
        visible={moreOpen}
        actions={moreActions}
        cancelText="取消"
        closeOnAction
        onClose={() => setMoreOpen(false)}
      />
      {canMeter && (
        <MeterReadingPopup
          bill={bill}
          visible={action === 'meter'}
          onClose={() => onAction(null)}
        />
      )}
      <ResponsivePopup
        visible={writingOff}
        formLayout
        label="核销费用尾款"
        onClose={() => setWritingOff(false)}
      >
        <p className="text-muted text-ui-secondary leading-ui-body [margin:-4px_0_var(--space-16)]">
          请确认这笔未收余额已无法收回，并填写原因。
        </p>
        <SheetForm
          onFinish={(values: { note: string }) =>
            writeOffMutation.mutate({
              id: bill.id,
              data: { note: values.note.trim() },
            })
          }
          submitAction={
            <Button
              size="small"
              color="danger"
              type="submit"
              loading={writeOffMutation.isPending}
              disabled={writeOffMutation.isPending}
            >
              <CollectMoneyOutline aria-hidden="true" />
              确认核销
            </Button>
          }
        >
          <Form.Item
            name="note"
            label="核销原因"
            rules={[{ required: true, whitespace: true }]}
          >
            <TextArea
              rows={3}
              showCount
              className="field-textarea"
              placeholder="请说明尾款无法收回的原因"
              maxLength={500}
            />
          </Form.Item>
        </SheetForm>
      </ResponsivePopup>
      {receipt && (
        <FeeReceiptPopup
          bill={bill}
          recovery={receipt === 'recovery'}
          onClose={() => setReceipt(undefined)}
        />
      )}
      {refundOpen && canRefund && (
        <BillRefundPopup
          bill={bill}
          {...refundTransition}
          onClose={() => onAction(null)}
        />
      )}
      {adjustable && (
        <BillAdjustmentPopup
          bill={bill}
          visible={adjusting}
          onClose={() => setAdjusting(false)}
        />
      )}
    </>
  );
}
