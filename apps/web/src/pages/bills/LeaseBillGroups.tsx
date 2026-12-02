import { CollectMoneyOutline } from 'antd-mobile-icons';
import {
  Input,
  Selector,
  Button,
  InfiniteScroll,
  ActionSheet,
  Form,
  Popup,
  Toast,
} from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import {
  getBillsControllerLeaseGroupsQueryKey,
  invalidateBillQueries,
  billsControllerLeaseGroups,
  useLeasePaymentsControllerRecordLeasePayment,
  type LeaseBillGroupDto,
  type RecordPaymentDtoMethod,
} from '@rental-hub/api-client';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import useCardList from '../../hooks/useCardList';
import AsyncContent from '../../components/AsyncContent';
import { formatMoney, getErrorMessage } from '../../lib/format';
import { paymentMethodLabels } from '../../lib/labels';
import LeaseBillGroupCard from './LeaseBillGroupCard';
import { buildBillShareText } from './bill-share';
import fieldStyles from '../../styles/fields.module.css';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';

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
        await invalidateBillQueries(client, 'payment');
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

  const openGroupActions = (group: LeaseBillGroupDto) => {
    const canCollect = !overdue && group.collectibleRemaining > 0;
    let nextAction: (() => void) | undefined;
    ActionSheet.show({
      extra: `${group.apartmentName} ${group.roomNo} · ${group.tenantName}`,
      cancelText: '取消',
      closeOnAction: true,
      actions: [
        {
          key: 'share',
          text: '转发账单',
          disabled: group.pendingCount > 0 || group.collectibleRemaining <= 0,
        },
        ...(canCollect ? [{ key: 'collect', text: '合并收款' }] : []),
      ],
      onAction: ({ key }) => {
        nextAction =
          key === 'collect'
            ? () => {
                requestId.current = crypto.randomUUID();
                setTarget(group);
              }
            : () => void shareBill(group);
      },
      afterClose: () => nextAction?.(),
    });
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
            {groups.map((group) => (
              <LeaseBillGroupCard
                key={group.leaseId}
                group={group}
                onOpen={
                  canManage && !mutation.isPending
                    ? () => openGroupActions(group)
                    : undefined
                }
              />
            ))}
          </div>
        </AsyncContent>
        {total > 0 && !!query.data?.data.items.length && (
          <InfiniteScroll
            key={query.listKey}
            hasMore={query.hasNextPage}
            loadMore={query.loadMore}
          />
        )}
      </div>
      <Popup
        visible={target !== null}
        onClose={() => setTarget(null)}
        onMaskClick={() => setTarget(null)}
        bodyClassName={`${popupStyles.bottomSheetBody}`}
        destroyOnClose
      >
        {target && (
          <SheetFormLayout title="租约合并收款" onClose={() => setTarget(null)}>
            <p className={popupStyles.popupSubtitle}>
              {target.apartmentName} · {target.roomNo} · {target.tenantName}
              <br />
              可收 {formatMoney(target.collectibleRemaining)}
              ，按账期自动分摊；超出应收的金额会留作预收款。
            </p>
            <SheetForm
              key={target.leaseId}
              initialValues={{
                amount: String(target.collectibleRemaining),
                method: ['WECHAT'],
              }}
              onFinish={submit}
              submitAction={
                <Button
                  size="small"
                  color="primary"
                  type="submit"
                  loading={mutation.isPending}
                  disabled={mutation.isPending}
                >
                  <CollectMoneyOutline aria-hidden="true" />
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
                  className={fieldStyles.fieldInput}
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
                  className={fieldStyles.fieldSelector}
                  columns={3}
                  options={Object.entries(paymentMethodLabels).map(
                    ([value, label]) => ({ value, label }),
                  )}
                />
              </Form.Item>
              <Form.Item name="note" label="备注">
                <Input className={fieldStyles.fieldInput} placeholder="可选" />
              </Form.Item>
            </SheetForm>
          </SheetFormLayout>
        )}
      </Popup>
    </>
  );
}
