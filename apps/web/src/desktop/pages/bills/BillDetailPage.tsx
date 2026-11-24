import { Alert, Button, Descriptions, Skeleton } from 'antd';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { billTitle, useBillsControllerGetById } from '@rental-hub/api-client';
import { DetailHeader, EnumStatusTag, PageCard } from '../../components';
import { BILL_STATUS } from '../../constants/enums';
import { formatAmount, formatDate } from '../../lib/format';
import { BillHistory } from './BillHistory';

/** 从待办或书签定位单笔账单，核对金额后进入对应租约办理收款。 */
export default function BillDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const query = useBillsControllerGetById(id);
  const bill = query.data?.data;
  if (query.isLoading) return <Skeleton active />;
  if (!bill)
    return (
      <Alert
        type="error"
        title="无法加载该账单"
        action={<Button onClick={() => void query.refetch()}>重试</Button>}
      />
    );
  return (
    <>
      <DetailHeader
        title={billTitle(bill)}
        sub={bill.ref}
        tags={<EnumStatusTag map={BILL_STATUS} value={bill.status} />}
        onBack={() => void navigate('/bills')}
        actions={
          <Button
            onClick={() => void navigate('/bills?leaseId=' + bill.leaseId)}
          >
            查看该租约账单
          </Button>
        }
      />
      <PageCard title="账单明细">
        <Descriptions
          items={[
            {
              key: 'period',
              label: '费用期间',
              children:
                formatDate(bill.periodStart) +
                ' 至 ' +
                formatDate(bill.periodEnd),
            },
            {
              key: 'due',
              label: '应收截止日',
              children: formatDate(bill.dueDate),
            },
            {
              key: 'lease',
              label: '关联租约',
              children: <Link to={'/leases/' + bill.leaseId}>查看租约</Link>,
            },
            {
              key: 'confirmed',
              label: '已确认应收',
              children: formatAmount(bill.confirmedAmount),
            },
            {
              key: 'paid',
              label: '已结金额',
              children: formatAmount(bill.paidAmount),
            },
            {
              key: 'remaining',
              label: '可收金额',
              children: formatAmount(bill.collectibleAmount),
            },
          ]}
        />
      </PageCard>
      <PageCard title="变更记录">
        <BillHistory billId={id} />
      </PageCard>
    </>
  );
}
