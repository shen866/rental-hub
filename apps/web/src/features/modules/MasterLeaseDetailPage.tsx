import { Button, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useMasterLeasesControllerActivate,
  useMasterLeasesControllerGetById,
  useMasterLeasesControllerGetDeposit,
  useMasterLeasesControllerGetLatestTerminationTask,
} from '@rental-hub/api-client';
import { Can, PERMISSIONS, usePermission } from '../../auth/permissions';
import {
  DetailHeader,
  ListState,
  SectionTitle,
  Status,
} from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { date, errorMessage, money, statusText } from '../../lib/format';
import RenewMasterLeaseForm from './RenewMasterLeaseForm';
import TerminateMasterLeaseForm from './TerminateMasterLeaseForm';
import TerminationTaskPanel from './TerminationTaskPanel';

/** 拿房合同详情承载续租、终止、清退任务、押金与关联应付入口。 */
export default function MasterLeaseDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { refresh } = useRentalData();
  const can = usePermission();
  const [renewOpen, setRenewOpen] = useState(false);
  const [terminate, setTerminate] = useState<'normal' | 'force' | null>(null);
  const [taskId, setTaskId] = useState('');
  const query = useMasterLeasesControllerGetById(id);
  const lease = query.data?.data || undefined;
  const deposit = useMasterLeasesControllerGetDeposit(id, {
    query: { enabled: can(PERMISSIONS.depositView) },
  });
  const latestTask = useMasterLeasesControllerGetLatestTerminationTask(id, {
    query: { enabled: lease?.status === 'TERMINATING' },
  });
  const activeTaskId = taskId || latestTask.data?.data?.taskId || '';
  const activate = useMasterLeasesControllerActivate({
    mutation: {
      onSuccess() {
        Toast.show('合同已激活');
        void query.refetch();
        void refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const changed = () => {
    void query.refetch();
    void deposit.refetch();
    void latestTask.refetch();
    void refresh();
  };
  if (!lease)
    return (
      <div className="page">
        <DetailHeader title="拿房合同" />
        <ListState
          loading={query.isLoading}
          error={query.error}
          empty={!query.isLoading}
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  const active = lease.status === 'ACTIVE';
  const depositValue = deposit.data?.data || undefined;
  return (
    <div className="page detail-page">
      <DetailHeader title="拿房合同" />
      <section className="detail-hero">
        <Status>{statusText(lease.status)}</Status>
        <h1>{lease.apartment.name}</h1>
        <p>
          房东 {lease.landlord.name} · {date(lease.startDate)} 至{' '}
          {date(lease.endDate)}
        </p>
      </section>
      <Can permission={PERMISSIONS.masterLeaseManage}>
        <div className="room-list-actions">
          {lease.status === 'DRAFT' && (
            <Button
              loading={activate.isPending}
              onClick={() => activate.mutate({ id })}
            >
              激活
            </Button>
          )}
          {active && (
            <>
              <Button onClick={() => setRenewOpen(true)}>续租</Button>
              <Button onClick={() => setTerminate('normal')}>终止</Button>
              <Button
                color="danger"
                fill="none"
                onClick={() => setTerminate('force')}
              >
                强制清退
              </Button>
            </>
          )}
        </div>
      </Can>
      <section className="fact-section">
        <SectionTitle title="合同条款" />
        <div>
          <span>周期租金</span>
          <b>
            {money(lease.rentAmount)} / {lease.rentCycle}
          </b>
        </div>
        <div>
          <span>押金</span>
          <b>{money(lease.depositAmount)}</b>
        </div>
        <div>
          <span>水电方式</span>
          <b>
            {lease.utilityBillingMode === 'LANDLORD_BILL'
              ? '房东直缴'
              : `抄表 ${lease.waterUnitPrice} / ${lease.powerUnitPrice}`}
          </b>
        </div>
        <div>
          <span>免租天数</span>
          <b>{lease.freeRentDays} 天</b>
        </div>
        <div>
          <span>递增档位</span>
          <b>
            {lease.escalations.length
              ? lease.escalations
                  .map(
                    (item) =>
                      `第${item.startCycle}期 +${item.value}${item.type === 'RATE' ? '%' : '元'}`,
                  )
                  .join('；')
              : '无'}
          </b>
        </div>
      </section>
      <section className="settlement-preview">
        <div>
          <span>押金已付</span>
          <b>{money(depositValue?.paidAmount ?? 0)}</b>
        </div>
        <div>
          <span>押金可用</span>
          <b>
            {money(
              (depositValue?.paidAmount ?? 0) -
                (depositValue?.deductedAmount ?? 0) -
                (depositValue?.refundedAmount ?? 0),
            )}
          </b>
        </div>
      </section>
      <div className="room-list-actions">
        <Button onClick={() => void navigate(`/expenses?masterLeaseId=${id}`)}>
          关联应付
        </Button>
        {lease.utilityBillingMode !== 'LANDLORD_BILL' && (
          <Button
            onClick={() =>
              void navigate(`/meter-readings?tab=master&masterLeaseId=${id}`)
            }
          >
            总表抄表
          </Button>
        )}
      </div>
      {activeTaskId && (
        <TerminationTaskPanel taskId={activeTaskId} onSettled={changed} />
      )}
      <RenewMasterLeaseForm
        lease={lease}
        open={renewOpen}
        onClose={() => setRenewOpen(false)}
        onSaved={changed}
      />
      <TerminateMasterLeaseForm
        leaseId={id}
        force={terminate === 'force'}
        open={!!terminate}
        onClose={() => setTerminate(null)}
        onSaved={changed}
        onTask={setTaskId}
      />
    </div>
  );
}
