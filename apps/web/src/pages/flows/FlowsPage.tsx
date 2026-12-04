import usePopupTarget from '../../hooks/usePopupTarget';
import ResponsivePopup from '../../components/ResponsivePopup/ResponsivePopup';
import { UndoOutline } from 'antd-mobile-icons';
import {
  TextArea,
  Tabs,
  Button,
  Card,
  InfiniteScroll,
  Dialog,
  Form,
  Toast,
} from 'antd-mobile';
import { useSearchParams } from 'react-router-dom';
import { Fragment, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  invalidateBillQueries,
  useDisbursementsControllerReverse,
  usePaymentsControllerReverse,
  type Disbursement,
  type Payment,
} from '@rental-hub/api-client';
import SheetForm from '../../components/SheetForm';
import tabStyles from '../../styles/page-tabs.module.css';
import DetailPageLayout from '../../components/DetailPageLayout/DetailPageLayout';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import {
  getErrorMessage,
  formatDateTime,
  formatDate,
  formatMoney,
} from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import FlowFilterPanel, { type FlowFilters } from './FlowFilterPanel';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import styles from './FlowRecord.module.css';
import FlowRecord from './FlowRecord';
import useFlowList, { type FlowKind } from './useFlowList';
import cardStyles from '../../styles/card.module.css';
import fieldStyles from '../../styles/fields.module.css';
import layoutStyles from '../../styles/layout.module.css';
import metricStyles from '../../styles/metric.module.css';
import popupStyles from '../../styles/popup.module.css';

/** 查询收支流水并对允许的流水执行整笔冲正。 */
export default function FlowsPage() {
  const desktop = useDesktopLayout();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState<FlowFilters>({});
  const [target, setTarget] = useState<Payment | Disbursement | null>(null);
  const [reverseTarget, reverseTransition] = usePopupTarget(target);

  const canViewPayments = hasPermission(user, 'bill:view');
  const canViewDisbursements = hasPermission(user, 'expense:view');

  const tab = params.get('tab');
  const kind: FlowKind | undefined =
    (tab === 'payments' && canViewPayments) ||
    (tab === 'disbursements' && canViewDisbursements)
      ? tab
      : undefined;

  const list = useFlowList(
    filters,
    kind,
    canViewPayments,
    canViewDisbursements,
  );

  const reversePayment = usePaymentsControllerReverse({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '收款记录已撤销' });
        setTarget(null);
        await invalidateBillQueries(queryClient, 'payment');
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const reverseDisbursement = useDisbursementsControllerReverse({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '付款记录已撤销' });
        setTarget(null);
        await queryClient.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });

  const canReversePayments = hasPermission(user, 'payment:refund');
  const canReverseDisbursements = hasPermission(user, 'disbursement:correct');
  const pending = reversePayment.isPending || reverseDisbursement.isPending;

  const submit = (values: { note: string }) => {
    if (!target) return;
    if ('lease' in target) {
      reversePayment.mutate({ id: target.id, data: values });
    } else {
      reverseDisbursement.mutate({ id: target.id, data: values });
    }
  };

  const records = list.items.map((item, index) => {
    const previous = list.items[index - 1];
    const date = formatDate(item.paidAt);
    return (
      <Fragment
        key={`${'lease' in item ? 'payments' : 'disbursements'}:${item.id}`}
      >
        {!desktop && (!previous || date !== formatDate(previous.paidAt)) && (
          <h3 className={styles.dayHeading}>
            <time dateTime={date}>{date}</time>
          </h3>
        )}
        <FlowRecord
          item={item}
          desktop={desktop}
          canReverse={
            'lease' in item ? canReversePayments : canReverseDisbursements
          }
          onReverse={() => setTarget(item)}
        />
      </Fragment>
    );
  });
  if (!canViewPayments && !canViewDisbursements) {
    return (
      <DetailPageLayout title="收支流水" back="/more">
        <Card className={cardStyles.card}>
          <p className={layoutStyles.emptyHint}>
            当前账号没有查看资金流水的权限。
          </p>
        </Card>
      </DetailPageLayout>
    );
  }

  return (
    <DetailPageLayout title="收支流水" back="/more">
      <div className={layoutStyles.listContent}>
        <div
          className={desktop ? cardStyles.sectionHeading : styles.mobileToolbar}
        >
          <div>
            <h2>{desktop ? '流水明细' : '交易记录'}</h2>
            {!list.loading && !list.error && (
              <span className={metricStyles.metricLabel}>
                共 {list.total} 笔
              </span>
            )}
          </div>
          <FlowFilterPanel filters={filters} onApply={setFilters} />
        </div>
        {canViewPayments && canViewDisbursements && (
          <Tabs
            className={tabStyles.contentTabs}
            activeKey={kind ?? 'all'}
            aria-label="收支类型"
            onChange={(value) =>
              setParams(value === 'all' ? {} : { tab: value }, {
                replace: true,
              })
            }
          >
            <Tabs.Tab
              className={tabStyles.tabItem}
              key="all"
              title="全部收支"
            />
            <Tabs.Tab
              className={tabStyles.tabItem}
              key="payments"
              title="收款"
            />
            <Tabs.Tab
              className={tabStyles.tabItem}
              key="disbursements"
              title="付款"
            />
          </Tabs>
        )}
        <AsyncContent
          loading={list.loading}
          error={list.error}
          empty={!list.items.length}
          onRetry={() => void list.refetch()}
        >
          {desktop ? (
            <div className={styles.tableFrame}>
              <table className={styles.table}>
                <caption>收支流水明细</caption>
                <thead>
                  <tr>
                    {['收支类型', '关联业务', '支付时间', '金额', '操作'].map(
                      (label) => (
                        <th key={label} scope="col">
                          {label}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>{records}</tbody>
              </table>
            </div>
          ) : (
            <div className={styles.journal}>{records}</div>
          )}
        </AsyncContent>
        {!list.loading && !list.error && list.items.length > 0 && (
          <InfiniteScroll
            key={list.loader.listKey}
            hasMore={list.loader.hasNextPage}
            loadMore={list.loader.loadMore}
          />
        )}
      </div>
      {reverseTarget && (
        <ResponsivePopup
          {...reverseTransition}
          formLayout
          label="撤销记录"
          onClose={() => setTarget(null)}
        >
          <p className={popupStyles.popupSubtitle}>
            将撤销 {formatDateTime(reverseTarget.paidAt)} 的
            {'lease' in reverseTarget ? '收款' : '付款'}{' '}
            {formatMoney(reverseTarget.amount)}
            。系统会保留原记录，并新增一笔同金额的负数记录来抵消它。
          </p>
          <SheetForm
            onFinish={(values: { note: string }) => {
              void Dialog.confirm({
                content: '确定撤销整笔记录？',
                confirmText: '撤销记录',
              }).then((confirmed) => {
                if (confirmed) submit(values);
              });
            }}
            submitAction={
              <Button
                size="small"
                color="danger"
                type="submit"
                loading={pending}
                disabled={pending}
              >
                <UndoOutline aria-hidden="true" />
                确认撤销
              </Button>
            }
          >
            <Form.Item
              name="note"
              label="撤销原因"
              rules={[{ required: true }, { max: 200 }]}
            >
              <TextArea
                rows={3}
                showCount
                className={fieldStyles.fieldTextarea}
                placeholder="请填写原因"
              />
            </Form.Item>
          </SheetForm>
        </ResponsivePopup>
      )}
    </DetailPageLayout>
  );
}
