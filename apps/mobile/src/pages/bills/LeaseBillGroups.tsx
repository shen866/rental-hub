import { receivableName } from '@rental-hub/api-client';
import useCardList from '../../hooks/useCardList';
import CardListLoader from '../../components/CardListLoader';
import { Button, Form, Popup, Toast } from 'antd-mobile';
import { Input, Selector } from '../../components/FieldControls';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import {
  getBillsControllerLeaseGroupsQueryKey,
  billsControllerLeaseGroups,
  useLeasePaymentsControllerRecordLeasePayment,
  type LeaseBillGroupDto,
  type RecordPaymentDtoMethod,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import EntityCard from '../../components/EntityCard';
import EntityMetrics from '../../components/EntityMetrics';
import StatusTag from '../../components/StatusTag';
import { formatDate, formatMoney, getErrorMessage } from '../../lib/format';
import { billStatusLabels, paymentMethodLabels } from '../../lib/labels';
import { buildBillShareText } from '../../lib/bill-share';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';
import recordStyles from '../../styles/record.module.css';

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
  const [target, setTarget] = useState<LeaseBillGroupDto | null>(null);
  const autoCollectHandled = useRef(false);
  const client = useQueryClient();
  const requestId = useRef(crypto.randomUUID());
  const query = useCardList(
    billsControllerLeaseGroups,
    getBillsControllerLeaseGroupsQueryKey,
    {
      keyword: keyword || undefined,
      leaseId,
      overdue: overdue || undefined,
      pageSize: PAGE_SIZE,
    },
    { query: { enabled: true } },
  );
  const groups = query.data?.data.items ?? [];
  const total = query.data?.data.total ?? 0;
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
      <div className={layoutStyles.listContent}>
        <div className={layoutStyles.pageTitle}>
          <strong>按租约汇总</strong>
        </div>
        <p className={layoutStyles.emptyHint}>
          汇总所有未结账单；待抄表账单暂不计入可收金额，收款按账期从早到晚自动分摊。
        </p>
        {overdue && (
          <p className={layoutStyles.emptyHint}>
            当前只汇总逾期账单。租约收款会按该租约全部账单的账期分摊，因此逾期筛选下暂不提供合并收款。
          </p>
        )}
        <AsyncContent
          loading={query.isLoading}
          error={query.isFetchNextPageError ? null : query.error}
          empty={!groups.length}
          onRetry={() => void query.refetch()}
        >
          <div className={layoutStyles.entityList}>
            {groups.map((group) => {
              const canCollect =
                canManage && !overdue && group.collectibleRemaining > 0;
              const openCollection = () => {
                requestId.current = crypto.randomUUID();
                setTarget(group);
              };
              return (
                <EntityCard
                  key={group.leaseId}
                  entityType="bill"
                  title={`${group.apartmentName} · ${group.roomNo}`}
                  subtitle={`${group.tenantName} · ${group.unsettled.length} 笔未结账单`}
                  status={
                    group.hasOverdue && (
                      <StatusTag
                        status="EXPIRED"
                        label={`逾期 ${group.maxOverdueDays} 天`}
                      />
                    )
                  }
                  {...(canCollect && !mutation.isPending
                    ? {
                        ariaLabel: `合并收款 ${group.apartmentName} ${group.roomNo} ${group.tenantName}`,
                        opensDialog: true,
                        onClick: openCollection,
                      }
                    : { onClick: undefined })}
                  actions={
                    canManage && (
                      <>
                        <Button
                          size="small"
                          disabled={
                            group.pendingCount > 0 ||
                            group.collectibleRemaining <= 0
                          }
                          onClick={() => void shareBill(group)}
                        >
                          转发账单
                        </Button>
                        {canCollect && (
                          <Button
                            size="small"
                            color="primary"
                            loading={
                              mutation.isPending &&
                              target?.leaseId === group.leaseId
                            }
                            disabled={mutation.isPending}
                            onClick={openCollection}
                          >
                            合并收款
                          </Button>
                        )}
                      </>
                    )
                  }
                >
                  <EntityMetrics
                    items={[
                      {
                        label: '待收',
                        value: formatMoney(group.totalRemaining),
                      },
                      {
                        label: '可收',
                        value: formatMoney(group.collectibleRemaining),
                      },
                      {
                        label: '最早截止',
                        value: formatDate(group.earliestDueDate),
                      },
                    ]}
                  />
                  {group.pendingCount > 0 && (
                    <div className={recordStyles.recordRowDescription}>
                      {group.pendingCount} 笔待抄表
                    </div>
                  )}
                  <div className={recordStyles.recordList}>
                    {group.unsettled.map((bill) => (
                      <div
                        className={recordStyles.recordRowDescription}
                        key={bill.id}
                      >
                        {receivableName(bill)} ·{' '}
                        {billStatusLabels[bill.status] ?? bill.status} ·{' '}
                        {formatMoney(bill.confirmedAmount - bill.paidAmount)}
                      </div>
                    ))}
                  </div>
                </EntityCard>
              );
            })}
          </div>
        </AsyncContent>
        {total > 0 && <CardListLoader query={query} />}
      </div>
      <Popup
        visible={target !== null}
        onClose={() => setTarget(null)}
        onMaskClick={() => setTarget(null)}
        bodyClassName={`${popupStyles.bottomSheetBody}`}
        showCloseButton
        destroyOnClose
      >
        {target && (
          <div className={popupStyles.formPopup}>
            <h2 className={popupStyles.popupTitle}>租约合并收款</h2>
            <p className={popupStyles.popupSubtitle}>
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
