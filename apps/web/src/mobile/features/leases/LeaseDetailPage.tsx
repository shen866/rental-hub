import { Button } from 'antd-mobile';
import { PlayOutline } from 'antd-mobile-icons';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  useLeasesControllerGetById,
  type TerminateLeaseResultDto,
} from '@rental-hub/api-client';
import { ListState, SectionTitle, Status } from '../../components/UI';
import HeaderIconButton from '../../components/HeaderIconButton';
import { useHeaderAction } from '../../components/AppHeaderContext';
import { useRentalData } from '../../data/RentalDataContext';
import { date, money, statusText } from '../../lib/format';
import PaymentSheet from '../bills/PaymentSheet';
import { Can, PERMISSIONS, usePermission } from '../../auth/permissions';
import LeaseBillsPopup from './LeaseBillsPopup';
import LeaseContracts from './LeaseContracts';
import LeaseEditForm from './LeaseEditForm';
import RenewLeaseForm from './RenewLeaseForm';
import TerminationForm from './TerminationForm';
import TransferLeaseForm from './TransferLeaseForm';
import TerminationResult from './TerminationResult';
import './leases.css';

const rentCycleText = (rentCycle: string) =>
  ({ MONTHLY: '月付', QUARTERLY: '季付', YEARLY: '年付' })[rentCycle] ??
  rentCycle;

/** 按路由 ID 加载租约详情，并办理激活、收款和退租。 */
export default function LeaseDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { bills, checkouts, pendingByLease, refresh } = useRentalData();
  const [paying, setPaying] = useState(false);
  const [billsOpen, setBillsOpen] = useState(false);
  const [contractsOpen, setContractsOpen] = useState(false);
  const [editingOpen, setEditingOpen] = useState(false);
  const [renewOpen, setRenewOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [terminationOpen, setTerminationOpen] = useState(false);
  const [settlement, setSettlement] = useState<TerminateLeaseResultDto | null>(
    null,
  );
  const leaseQuery = useLeasesControllerGetById(id ?? '', {
    query: { enabled: Boolean(id) },
  });
  const lease = leaseQuery.data?.data;
  const can = usePermission();
  const headerAction = useMemo(
    () =>
      lease &&
      can(PERMISSIONS.leaseManage) &&
      lease.status === 'PENDING_PAYMENT' ? (
        <HeaderIconButton
          label="登记首期款"
          icon={<PlayOutline />}
          onClick={() => setPaying(true)}
        />
      ) : null,
    [can, lease],
  );
  useHeaderAction(headerAction);

  if (leaseQuery.isLoading) {
    return (
      <div className="page detail-page">
        <ListState loading />
      </div>
    );
  }
  if (!lease) {
    return (
      <div className="page detail-page">
        <ListState
          error={leaseQuery.error}
          onRetry={() => void leaseQuery.refetch()}
        />
        {!leaseQuery.isError && <p className="empty-note">未找到该租约</p>}
      </div>
    );
  }

  const pending =
    pendingByLease.find((item) => item.leaseId === lease.id)?.pending ?? 0;
  const bill = bills.find(
    (item) => item.leaseId === lease.id && item.status === 'UNPAID',
  );
  const canTerminate = lease.status === 'ACTIVE' || lease.status === 'EXPIRED';
  const checkout = checkouts.find((item) => item.leaseId === lease.id);

  return (
    <div className="page detail-page">
      <section className="tenant-hero">
        <div className="avatar small">{lease.tenant.name.slice(0, 1)}</div>
        <div>
          <h1>{lease.tenant.name}</h1>
          <p>{lease.tenant.phone}</p>
        </div>
        <Status>{statusText(lease.status)}</Status>
      </section>
      <section className="lease-facts">
        <h2>
          {lease.room.apartment.name} · {lease.room.roomNo}
        </h2>
        <div className="fact-grid">
          <div>
            <span>起租日期</span>
            <b>{date(lease.startDate)}</b>
          </div>
          <div>
            <span>到期日期</span>
            <b>{date(lease.endDate)}</b>
          </div>
          <div>
            <span>每期租金</span>
            <b>{money(lease.rentAmount)}</b>
          </div>
          <div>
            <span>租客押金</span>
            <b>{money(lease.depositAmount + lease.keyDepositAmount)}</b>
          </div>
          <div>
            <span>付款方式</span>
            <b>{rentCycleText(lease.rentCycle)}</b>
          </div>
          <div>
            <span>水电计价</span>
            <b>
              {lease.waterUnitPrice} / {lease.powerUnitPrice}
            </b>
          </div>
        </div>
      </section>
      <Can permission={PERMISSIONS.leaseManage}>
        {!['TERMINATING', 'TERMINATED', 'RENEWED'].includes(lease.status) && (
          <div className="room-list-actions">
            <Button size="small" onClick={() => setEditingOpen(true)}>
              编辑条款
            </Button>
            {lease.status === 'ACTIVE' && (
              <Button size="small" onClick={() => setRenewOpen(true)}>
                续租
              </Button>
            )}
          </div>
        )}
        {canTerminate && (
          <div className="room-list-actions">
            <Button color="primary" onClick={() => setTransferOpen(true)}>
              同租客换房
            </Button>
            <Button color="primary" onClick={() => setTerminationOpen(true)}>
              发起退租
            </Button>
          </div>
        )}
      </Can>
      {pending > 0 && (
        <section className="pending-strip">
          <div>
            <span>当前待收</span>
            <strong>{money(pending)}</strong>
          </div>
          <Button
            color="primary"
            size="small"
            disabled={!bill}
            onClick={() => setPaying(true)}
          >
            去收款
          </Button>
        </section>
      )}
      <section className="lease-actions">
        <Button fill="none" onClick={() => setBillsOpen(true)}>
          <span>¥</span>
          <b>关联账单</b>
          <small>查看收款与费用</small>
        </Button>
        <Button fill="none" onClick={() => setContractsOpen(true)}>
          <span>▤</span>
          <b>合同资料</b>
          <small>{lease.contracts.length} 份合同照片</small>
        </Button>
        <Button
          fill="none"
          disabled={!checkout}
          onClick={() => void navigate(`/checkouts/${checkout?.id}`)}
        >
          <span>⇥</span>
          <b>退租验收</b>
          <small>
            {checkout ? '查看验收与押金退付' : '发起退租后生成验收单'}
          </small>
        </Button>
        <Button fill="none" onClick={() => void navigate('/meter-readings')}>
          <span>⌁</span>
          <b>抄表记录</b>
          <small>分表水电读数</small>
        </Button>
      </section>
      {settlement && <TerminationResult result={settlement} />}
      <section className="fee-section">
        <SectionTitle title="费用约定" />
        <div>
          <span>水费</span>
          <b>¥ {lease.waterUnitPrice} / 吨</b>
        </div>
        <div>
          <span>电费</span>
          <b>¥ {lease.powerUnitPrice} / 度</b>
        </div>
        {lease.fees.map((fee) => (
          <div key={fee.id}>
            <span>{fee.name}</span>
            <b>{money(fee.amount)}</b>
          </div>
        ))}
      </section>
      <section className="fact-section">
        <SectionTitle title="租约资料" />
        <div>
          <span>租约编号</span>
          <b>{lease.ref}</b>
        </div>
        <div>
          <span>合同照片</span>
          <Button
            fill="none"
            size="mini"
            onClick={() => setContractsOpen(true)}
          >
            {lease.contracts.length} 份
          </Button>
        </div>
        <div>
          <span>自动续租</span>
          <b>{lease.autoRenew ? '已开启' : '未开启'}</b>
        </div>
        <div>
          <span>创建时间</span>
          <b>{date(lease.createdAt)}</b>
        </div>
      </section>
      <PaymentSheet
        bill={paying && bill ? bill : null}
        onClose={() => setPaying(false)}
      />
      <LeaseBillsPopup
        leaseId={lease.id}
        open={billsOpen}
        onClose={() => setBillsOpen(false)}
      />
      <LeaseContracts
        leaseId={lease.id}
        contracts={lease.contracts}
        open={contractsOpen}
        onClose={() => setContractsOpen(false)}
        onChanged={() => {
          void leaseQuery.refetch();
          void refresh();
        }}
      />
      <LeaseEditForm
        lease={lease}
        open={editingOpen}
        onClose={() => setEditingOpen(false)}
        onSaved={() => {
          void leaseQuery.refetch();
          void refresh();
        }}
      />
      <RenewLeaseForm
        lease={lease}
        open={renewOpen}
        onClose={() => setRenewOpen(false)}
        onSaved={(newId) => {
          void refresh();
          if (newId) void navigate(`/leases/${newId}`);
        }}
      />
      <TransferLeaseForm
        lease={lease}
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        onSaved={(newId) => {
          if (newId) void navigate(`/leases/${newId}`);
        }}
      />
      <TerminationForm
        lease={lease}
        open={terminationOpen}
        onClose={() => setTerminationOpen(false)}
        onSettled={setSettlement}
      />
    </div>
  );
}
