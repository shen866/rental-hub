import { ApartmentData } from '../apartments/ApartmentData';
import { UtilityMeter } from '../expenses/UtilityMeter';
import type {
  WorkspaceCardDto,
  WorkspaceRoomDto,
} from '@rental-hub/api-client';
import {
  apartmentsControllerGetById,
  masterLeasesControllerList,
} from '@rental-hub/api-client';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { Notice, SummaryActions } from '../../components/business';
import { ActionGrid, Drawer, Flex, type Action } from '../../components/ui';
import { allPages } from '../../lib/allPages';
import { useRead } from '../../lib/operations';
import { adminDrawerClasses } from '../../styles/drawerLayouts';
import { ApartmentEditor } from '../apartments/ApartmentEditor';
import { ContractDetail } from '../master-leases/ContractDetail';
import { Fees } from '../meter-readings/Fees';
import { ApartmentSummary } from './ApartmentSummary';

/** 从楼栋标题进入，所有后续操作都绑定这栋公寓。 */
export function ApartmentPanel({
  id,
  name,
  rooms,
  close,
  manage,
  overview,
  children,
  summary,
}: {
  id: string;
  name: string;
  rooms: WorkspaceRoomDto[];
  close: () => void;
  manage: () => void;
  children?: ReactNode;
  summary?: WorkspaceCardDto;
  overview: () => void;
}) {
  const { can } = useScope();
  const navigate = useNavigate();
  const profile = useRead(
    id,
    ['profile'],
    (r) => apartmentsControllerGetById(id, r),
    can(id, 'apartment:view'),
  );
  const contracts = useRead(
    id,
    ['current-contract'],
    async (r) => ({
      data: await allPages((page, pageSize) =>
        masterLeasesControllerList({ page, pageSize }, r),
      ),
    }),
    can(id, 'master_lease:view'),
  );
  const current = contracts.data?.find((m) => m.performanceStatus !== 'ENDED');

  const [data, showData] = useState(false);
  const [meter, showMeter] = useState(false);
  const [contract, inspect] = useState('');
  const [editing, setEditing] = useState(false);
  const [configuring, configure] = useState(false);
  const utilities = can(id, 'apartment:manage') && can(id, 'apartment:view');
  const fees = can(id, 'settings:manage');
  const meterContract = profile.data?.currentMasterLeaseId ?? current?.id;
  if (data && utilities)
    return <ApartmentData key={id} id={id} close={() => showData(false)} />;
  if (meter && meterContract)
    return (
      <UtilityMeter
        id={id}
        contract={meterContract}
        close={() => showMeter(false)}
      />
    );
  if (contract && can(id, 'master_lease:view'))
    return (
      <Drawer
        title="拿房合同"
        className={adminDrawerClasses}
        grouped
        onBack={() => inspect('')}
        onClose={close}
      >
        <ContractDetail removed={() => inspect('')} id={id} item={contract} />
      </Drawer>
    );
  const canEdit = utilities && profile.data && profile.data.status !== 'CLOSED';
  if (editing && canEdit)
    return (
      <Drawer
        grouped
        title="编辑档案"
        onBack={() => setEditing(false)}
        onClose={close}
      >
        <ApartmentEditor id={id} apartment={profile.data} />
      </Drawer>
    );
  if (configuring)
    return (
      <Drawer
        title="公寓配置"
        grouped
        onBack={() => configure(false)}
        onClose={close}
      >
        <Flex direction="column" gap="card-gap">
          <h2>{name}</h2>
          {utilities &&
            (profile.error ? (
              <Notice
                error={profile.error}
                busy={profile.isFetching}
                retry={() => void profile.refetch()}
              />
            ) : !profile.data ? (
              <Notice message="正在读取档案…" />
            ) : profile.data.status === 'CLOSED' ? (
              <Notice message="该公寓已关闭" />
            ) : (
              <ApartmentEditor id={id} apartment={profile.data} utilitiesOnly />
            ))}
          {fees && (
            <>
              <h3>附加费</h3>
              <Fees id={id} />
            </>
          )}
        </Flex>
      </Drawer>
    );
  const vacant =
    summary?.vacant ??
    rooms.filter((r) => r.days[0].occupancy === 'VACANT').length;
  const go = (path: string) => () => void navigate(path + '?apt=' + id);
  const items: Action[] = can(id, 'room:view')
    ? [
        {
          label: '房间速览',
          id: 'Grid',
          icon: 'Grid',
          onClick: overview,
        },
      ]
    : [];
  if (can(id, 'room:manage') && can(id, 'room:view'))
    items.push({
      label: '房间管理',
      id: 'Manage',
      icon: 'Manage',
      onClick: manage,
    });
  if (can(id, 'master_lease:view'))
    items.push({
      label: '拿房合同',
      id: 'Landlord',
      icon: 'Landlord',
      onClick: current ? () => inspect(current.id) : go('/contracts'),
    });
  if (utilities)
    items.push({
      id: 'data',
      icon: 'Manage',
      label: '数据管理',
      onClick: () => showData(true),
    });
  if (meterContract && can(id, 'expense:view'))
    items.push({
      id: 'meter',
      label: '公寓总表',
      icon: 'Meter',
      onClick: () => showMeter(true),
    });
  if (can(id, 'user:manage'))
    items.push({
      label: '成员与岗位',
      id: 'Team',
      icon: 'Team',
      onClick: () => void navigate('/apartments/' + id + '/team'),
    });
  if (can(id, 'import:manage'))
    items.push({
      label: '数据迁移',
      id: 'Upload',
      icon: 'Upload',
      onClick: go('/imports'),
    });
  if (utilities || fees)
    items.push({
      label: '公寓配置',
      id: 'Config',
      icon: 'Config',
      onClick: () => configure(true),
    });
  const actions = (
    <SummaryActions
      name="公寓"
      view={can(id, 'apartment:view') ? go('/apartments') : null}
      edit={canEdit ? () => setEditing(true) : undefined}
    />
  );
  return (
    <Drawer title={name} grouped onClose={close}>
      <div>
        {!summary || summary.rooms != null ? (
          <ApartmentSummary
            actions={actions}
            place={profile.data?.address || name}
            total={summary?.rooms ?? rooms.length}
            occupied={
              summary?.occupiedRooms ??
              rooms.filter((r) => r.days[0].occupancy === 'OCCUPIED').length
            }
            vacant={vacant}
            floors={
              profile.data?.floors ??
              (rooms.length
                ? new Set(rooms.map((r) => r.floor)).size
                : undefined)
            }
          />
        ) : (
          <div className="tw:flex tw:items-center tw:gap-sm tw:rounded-card tw:bg-apt tw:text-inverse tw:p-card-pad">
            <h3 className="tw:wrap-anywhere">{name}</h3>
            {actions}
          </div>
        )}
      </div>
      {children}
      <ActionGrid items={items} />
    </Drawer>
  );
}
