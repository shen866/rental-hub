import { usePermission } from '../../auth/AuthContext';
import { useSearchParams } from 'react-router-dom';
import { Select, Tabs } from 'antd';
import { useState } from 'react';
import { useApartmentsControllerListOptions } from '@rental-hub/api-client';
import { DICTIONARY_PAGE_SIZE } from '../../constants/pagination';
import { PageCard, PageHeader } from '../../components';
import DisbursementFlowsTab from './DisbursementFlowsTab';
import PaymentFlowsTab from './PaymentFlowsTab';

/** 收支流水页：收款记录与付款记录合并展示，Tabs 切换方向，各自筛选、分页与冲正。 */
export default function FlowListPage() {
  const [params, setParams] = useSearchParams();
  const has = usePermission();
  const canViewApartments = has('apartment:view');
  const [selectedApartment, setSelectedApartment] = useState<string>();
  const apartmentId = canViewApartments ? selectedApartment : undefined;
  const [keyword, setKeyword] = useState('');
  const apartments = useApartmentsControllerListOptions(
    { pageSize: DICTIONARY_PAGE_SIZE, keyword: keyword || undefined },
    { query: { enabled: canViewApartments } },
  );
  const tab =
    !has('bill:view') ||
    (has('expense:view') && params.get('tab') === 'disbursements')
      ? 'disbursements'
      : 'payments';
  return (
    <>
      <PageHeader
        title="收支流水"
        sub="全部收款与付款流水，可按方向切换查看，按公寓、收付方式与时间段筛选核对金额。"
      />
      <PageCard>
        <Tabs
          tabBarExtraContent={
            canViewApartments && (
              <Select<string>
                aria-label="筛选公寓"
                placeholder="全部公寓"
                allowClear
                showSearch={{ filterOption: false, onSearch: setKeyword }}
                style={{ width: 180 }}
                value={apartmentId}
                onChange={setSelectedApartment}
                onOpenChange={(open) => {
                  if (open) setKeyword('');
                }}
                loading={apartments.isFetching}
                options={apartments.data?.data.items.map(({ id, name }) => ({
                  value: id,
                  label: name,
                }))}
              />
            )
          }
          activeKey={tab}
          onChange={(key) => {
            const next = new URLSearchParams(params);
            if (key === 'payments') next.delete('tab');
            else next.set('tab', key);
            setParams(next);
          }}
          items={[
            {
              key: 'payments',
              label: '收款流水',
              children: <PaymentFlowsTab apartmentId={apartmentId} />,
            },
            {
              key: 'disbursements',
              label: '付款流水',
              children: <DisbursementFlowsTab apartmentId={apartmentId} />,
            },
          ].filter((item) =>
            has(item.key === 'payments' ? 'bill:view' : 'expense:view'),
          )}
        />
      </PageCard>
    </>
  );
}
