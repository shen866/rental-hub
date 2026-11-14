import { Button, Form, Input, Popup, Selector, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import {
  getBillsControllerLeaseGroupsQueryKey,
  useBillsControllerLeaseGroups,
  useLeasePaymentsControllerRecordLeasePayment,
  type LeaseBillGroupDto,
  type RecordPaymentDtoMethod,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import EntityCard from '../../components/EntityCard';
import Section from '../../components/Section';
import { formatDate, formatMoney, getErrorMessage } from '../../lib/format';
import { billStatusLabels, paymentMethodLabels } from '../../lib/labels';
import { buildBillShareText } from '../../lib/bill-share';

interface PaymentForm {
  amount: string;
  method: RecordPaymentDtoMethod[];
  note?: string;
}

const PAGE_SIZE = 20;

/** 按租约合并展示未结账单，并支持收款后按账期自动分摊。 */
export default function LeaseBillGroups({
  keyword,
  overdue,
  canManage,
  leaseId,
  autoCollect,
}: {
  keyword: string;
  overdue: boolean;
  canManage: boolean;
  leaseId?: string;
  autoCollect: boolean;
}) {
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<LeaseBillGroupDto | null>(null);
  const autoCollectHandled = useRef(false);
  const client = useQueryClient();
  const requestId = useRef(crypto.randomUUID());
  const query = useBillsControllerLeaseGroups(
    {
      keyword: keyword || undefined,
      leaseId,
      overdue: overdue || undefined,
      page,
      pageSize: PAGE_SIZE,
    },
    { query: { enabled: true } },
  );
  const groups = query.data?.data.items ?? [];
  const total = query.data?.data.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  useEffect(() => setPage(1), [keyword, overdue]);
  useEffect(() => {
    if (
      !autoCollect ||
      overdue ||
      autoCollectHandled.current ||
      query.isLoading ||
      !leaseId
    )
      return;
    autoCollectHandled.current = true;
    const group = groups.find((item) => item.leaseId === leaseId);
    if (group?.collectibleRemaining > 0 && canManage) {
      requestId.current = crypto.randomUUID();
      setTarget(group);
    }
  }, [autoCollect, canManage, groups, leaseId, overdue, query.isLoading]);
  const mutation = useLeasePaymentsControllerRecordLeasePayment({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '收款成功，已按账期自动分摊' });
        setTarget(null);
        requestId.current = crypto.randomUUID();
        await Promise.all([
          client.invalidateQueries({
            queryKey: getBillsControllerLeaseGroupsQueryKey(),
          }),
          client.invalidateQueries(),
        ]);
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const submit = (values: PaymentForm) => {
    if (!target) return;
    mutation.mutate({
      id: target.leaseId,
      data: {
        requestId: requestId.current,
        amount: Number(values.amount),
        method: values.method[0],
        note: values.note?.trim() || undefined,
      },
    });
  };

  const shareBill = async (group: LeaseBillGroupDto) => {
    const text = buildBillShareText(group);
    try {
      if (navigator.share) {
        await navigator.share({ title: '租金账单', text });
        return;
      }
      await navigator.clipboard.writeText(text);
      Toast.show({ icon: 'success', content: '账单已复制，可粘贴到微信' });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      Toast.show({ icon: 'fail', content: '分享失败，请检查浏览器权限' });
    }
  };

  return (
    <>
      <Section title="按租约汇总">
        <p className="empty-hint">
          汇总所有未结账单；待抄表账单暂不计入可收金额，收款按账期从早到晚自动分摊。
        </p>
        {overdue && (
          <p className="empty-hint">
            当前只汇总逾期账单。租约收款会按该租约全部账单的账期分摊，因此逾期筛选下暂不提供合并收款。
          </p>
        )}
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!groups.length}
          onRetry={() => void query.refetch()}
        >
          <div className="record-list">
            {groups.map((group) => (
              <EntityCard
                key={group.leaseId}
                title={`${group.apartmentName} · ${group.roomNo}`}
                subtitle={`${group.tenantName} · ${group.unsettled.length} 笔未结账单`}
                ariaLabel={`${group.apartmentName} ${group.roomNo} ${group.tenantName} 待收汇总`}
                status={
                  group.hasOverdue
                    ? `逾期 ${group.maxOverdueDays} 天`
                    : undefined
                }
                onClick={() => {
                  if (
                    !mutation.isPending &&
                    canManage &&
                    !overdue &&
                    group.collectibleRemaining > 0
                  ) {
                    requestId.current = crypto.randomUUID();
                    setTarget(group);
                  }
                }}
              >
                <div className="record-row-description">
                  待收 {formatMoney(group.totalRemaining)} · 可收{' '}
                  {formatMoney(group.collectibleRemaining)}
                  {group.pendingCount > 0
                    ? ` · ${group.pendingCount} 笔待抄表`
                    : ''}
                </div>
                {group.earliestDueDate && (
                  <div className="record-row-description">
                    最早截止 {formatDate(group.earliestDueDate)}
                  </div>
                )}
                {canManage && (
                  <Button
                    size="small"
                    disabled={
                      group.pendingCount > 0 || group.collectibleRemaining <= 0
                    }
                    onClick={(event) => {
                      event.stopPropagation();
                      void shareBill(group);
                    }}
                  >
                    转发账单
                  </Button>
                )}
                <div className="record-list">
                  {group.unsettled.map((bill) => (
                    <div className="record-row-description" key={bill.id}>
                      {bill.name ?? bill.ref} ·{' '}
                      {billStatusLabels[bill.status] ?? bill.status} ·{' '}
                      {formatMoney(bill.confirmedAmount - bill.paidAmount)}
                    </div>
                  ))}
                </div>
                {canManage && !overdue && group.collectibleRemaining > 0 && (
                  <Button
                    size="small"
                    color="primary"
                    loading={
                      mutation.isPending && target?.leaseId === group.leaseId
                    }
                    disabled={mutation.isPending}
                    onClick={() => {
                      requestId.current = crypto.randomUUID();
                      setTarget(group);
                    }}
                  >
                    合并收款
                  </Button>
                )}
              </EntityCard>
            ))}
          </div>
        </AsyncContent>
        {total > 0 && (
          <div className="inline-actions popup-section">
            <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>
              上一页
            </Button>
            <span>
              {page} / {pageCount} 页，共 {total} 条
            </span>
            <Button
              disabled={page >= pageCount}
              onClick={() => setPage(page + 1)}
            >
              下一页
            </Button>
          </div>
        )}
      </Section>
      <Popup
        visible={target !== null}
        onClose={() => setTarget(null)}
        onMaskClick={() => setTarget(null)}
        bodyClassName="bottom-sheet-body"
        showCloseButton
        destroyOnClose
      >
        {target && (
          <div className="form-popup">
            <h2 className="popup-title">租约合并收款</h2>
            <p className="popup-subtitle">
              {target.apartmentName} · {target.roomNo} · {target.tenantName}
              <br />
              可收 {formatMoney(target.collectibleRemaining)}
              ，按账期自动分摊；超出应收的金额会留作预收款。
            </p>
            <Form
              key={target.leaseId}
              initialValues={{
                amount: String(target.collectibleRemaining),
                method: ['WECHAT'],
              }}
              onFinish={submit}
              footer={
                <Button
                  block
                  color="primary"
                  type="submit"
                  loading={mutation.isPending}
                  disabled={mutation.isPending}
                >
                  确认收款
                </Button>
              }
            >
              <Form.Item
                name="amount"
                label="收款金额（元）"
                rules={[{ required: true }]}
              >
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0.01}
                  step={0.01}
                />
              </Form.Item>
              <Form.Item
                name="method"
                label="支付方式"
                rules={[{ required: true }]}
              >
                <Selector
                  className="mobile-selector"
                  options={Object.entries(paymentMethodLabels).map(
                    ([value, label]) => ({ value, label }),
                  )}
                />
              </Form.Item>
              <Form.Item name="note" label="备注">
                <Input placeholder="可选" />
              </Form.Item>
            </Form>
          </div>
        )}
      </Popup>
    </>
  );
}
