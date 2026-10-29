import { Button, Toast } from 'antd-mobile';
import { AddOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useMasterLeasesControllerActivate,
  useMasterLeasesControllerList,
} from '@rental-hub/api-client';
import { ListState, Metric, Status } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { PERMISSIONS, usePermission } from '../../auth/permissions';
import { date, errorMessage, money, statusText } from '../../lib/format';
import MasterLeaseForm from './MasterLeaseForm';
import ModuleLayout from './ModuleLayout';

/** 展示拿房合同台账，支持新签约及将草稿合同激活。 */
export default function MasterLeasesPage() {
  const navigate = useNavigate();
  const [createOpen, setCreateOpen] = useState(false);
  const [activatingId, setActivatingId] = useState('');
  const { refresh } = useRentalData();
  const query = useMasterLeasesControllerList({ pageSize: 100 });
  const activate = useMasterLeasesControllerActivate({
    mutation: {
      onSuccess() {
        Toast.show('拿房合同已激活');
        setActivatingId('');
        void refresh();
      },
      onError(error) {
        setActivatingId('');
        Toast.show(errorMessage(error));
      },
    },
  });
  const leases = query.data?.data.items ?? [];
  const can = usePermission();

  return (
    <ModuleLayout title="拿房合同" eyebrow="MASTER LEASE">
      {can(PERMISSIONS.masterLeaseManage) && (
        <Button block color="primary" onClick={() => setCreateOpen(true)}>
          <AddOutline /> 新建拿房合同
        </Button>
      )}
      <div className="master-summary">
        <Metric label="合同总数" value={`${leases.length} 份`} />
        <Metric
          label="生效合同"
          value={`${leases.filter((item) => item.status === 'ACTIVE').length} 份`}
        />
        <Metric
          label="房东押金"
          value={money(
            leases.reduce((sum, item) => sum + item.depositAmount, 0),
          )}
        />
      </div>
      <section className="master-list">
        <ListState
          loading={query.isLoading}
          error={query.error}
          onRetry={() => void query.refetch()}
          empty={!leases.length}
        />
        {leases.map((lease) => (
          <div className="master-row" key={lease.id}>
            <div>
              <Status>{statusText(lease.status)}</Status>
              <span>{lease.id.slice(0, 8)}</span>
            </div>
            <h3>{lease.apartment.name}拿房合同</h3>
            <p>
              房东 {lease.landlord.name} · {date(lease.endDate)} 到期
            </p>
            <div className="master-money">
              <span>
                周期租金 <b>{money(lease.rentAmount)}</b>
              </span>
              <span>
                押金 <b>{money(lease.depositAmount)}</b>
              </span>
            </div>
            <Button
              fill="none"
              size="small"
              onClick={() => void navigate(`/master-leases/${lease.id}`)}
            >
              合同详情与生命周期
            </Button>
            {can(PERMISSIONS.masterLeaseManage) && lease.status === 'DRAFT' && (
              <div className="master-lease-actions">
                <span>草稿尚未计入履约合同</span>
                <Button
                  color="primary"
                  size="small"
                  loading={activate.isPending && activatingId === lease.id}
                  onClick={() => {
                    setActivatingId(lease.id);
                    activate.mutate({ id: lease.id });
                  }}
                >
                  激活合同
                </Button>
              </div>
            )}
          </div>
        ))}
      </section>
      <MasterLeaseForm
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={() => {
          void refresh();
        }}
      />
    </ModuleLayout>
  );
}
