import {
  outboxControllerReplay,
  type WorkspaceCardDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import { read } from '@rental-hub/frontend/read';
import {
  OperatingAction,
  Notice,
  SummaryActions,
} from '../../components/business';
import {
  ActionGrid,
  TextInput,
  Drawer,
  LoadingState,
  useSuccess,
  type Action,
} from '@rental-hub/ui';
import { adminDrawerClasses } from '../../styles/drawerLayouts';
import { ContractDetail } from '../master-leases/ContractDetail';
import { UtilityMeter } from '../expenses/UtilityMeter';
import AddRooms from '../rooms/AddRooms';
import Preferences from '../settings/Preferences';
import { ApartmentSummary } from './ApartmentSummary';
import { ApartmentFacts } from './ApartmentFacts';
import { ApartmentEditor } from './ApartmentEditor';
import { ApartmentData } from './ApartmentData';
import Takeover from './Takeover';
import { useApartmentDetail } from './useApartmentDetail';

type Task =
  | 'takeover'
  | 'edit'
  | 'rates'
  | 'contract'
  | 'meter'
  | 'data'
  | 'replay'
  | 'create'
  | 'settings';

/** 公寓管理使用整页，工作台与房源使用抽屉。办理任务只绑定打开详情时的公寓。 */
export function ApartmentDetail({
  id,
  name,
  summary,
  close,
  manage,
  overview,
}: {
  id: string;
  name: string;
  summary?: WorkspaceCardDto;
  close?: () => void;
  manage?: () => void;
  overview?: () => void;
}) {
  const { scope, can } = useScope();
  const { profile, metrics, card, lease, leaseQuery, contractId } =
    useApartmentDetail(id, summary);
  const [task, open] = useState<Task>();
  const back = () => open(undefined);
  const navigate = useNavigate();
  const client = useQueryClient();
  const success = useSuccess();
  const a = profile.data;
  const status = a?.status ?? card?.status;
  const admin = can(id, 'apartment:view') && can(id, 'apartment:manage');
  const editable = admin && status !== 'CLOSED';
  const rooms = can(id, 'room:view');
  const canChangeRooms = can(id, 'room:manage') && status !== 'CLOSED';
  const createRooms = a && canChangeRooms;
  const manageRooms =
    rooms && canChangeRooms && (!can(id, 'apartment:view') || !!a);
  const replaceExpired =
    !!a?.currentMasterLeaseId &&
    lease?.id === a.currentMasterLeaseId &&
    lease.status === 'EXPIRED' &&
    can(id, 'landlord:view');
  const takeover =
    a &&
    (a.status === 'PREPARING' || replaceExpired) &&
    can(id, 'master_lease:manage') &&
    (a.currentMasterLeaseId || can(id, 'landlord:view'));
  const canMeter = contractId && can(id, 'expense:view');
  const settings = can(id, 'settings:manage');
  const seeContract = can(id, 'master_lease:view');
  const go = (path: string, view?: string) => () => {
    const params = new URLSearchParams({ apt: id });
    if (view) params.set('view', view);
    if (!close) params.set('from', 'apartment');
    void navigate(path + '?' + params.toString());
  };
  const operations: Action[] = [];
  const administration: Action[] = [];
  if (takeover)
    operations.push({
      id: 'takeover',
      label: replaceExpired
        ? '另签接管'
        : a.currentMasterLeaseId
          ? '确认接管'
          : '签约接管',
      icon: 'Handover',
      primary: true,
      onClick: () => open('takeover'),
    });
  if (rooms)
    operations.push({
      id: 'rooms',
      label: '房间速览',
      icon: 'Grid',
      primary: !takeover && status === 'OPERATING',
      onClick: overview ?? go('/rooms'),
    });
  if (createRooms)
    operations.push({
      id: 'create',
      label: '新增房间',
      icon: 'NewDoor',
      onClick: () => open('create'),
    });
  if (manageRooms)
    operations.push({
      id: 'manage',
      label: '房间管理',
      icon: 'Manage',
      onClick: manage ?? go('/rooms', 'manage'),
    });
  if (canMeter)
    operations.push({
      id: 'meter',
      label: '公寓总表',
      icon: 'Meter',
      onClick: () => open('meter'),
    });
  if (seeContract)
    administration.push({
      id: 'contract',
      label: '拿房合同',
      icon: 'Landlord',
      onClick: contractId ? () => open('contract') : go('/contracts'),
    });
  if (settings)
    administration.push({
      id: 'settings',
      label: '经营设置',
      icon: 'Config',
      onClick: () => open('settings'),
    });
  if (editable && a)
    administration.push({
      id: 'rates',
      label: '水电单价',
      icon: 'Meter',
      onClick: () => open('rates'),
    });
  if (settings)
    administration.push({
      id: 'fees',
      label: '费用类型',
      icon: 'Tag',
      onClick: go('/fees'),
    });
  if (can(id, 'user:manage'))
    administration.push({
      id: 'team',
      label: '成员与岗位',
      icon: 'Team',
      onClick: () =>
        void navigate('/apartments/' + id + '/team', {
          state: { fromApartmentDetail: true },
        }),
    });
  if (can(id, 'import:manage'))
    administration.push({
      id: 'import',
      label: '数据迁移',
      icon: 'Upload',
      onClick: go('/imports'),
    });
  if (can(id, 'outbox:replay'))
    administration.push({
      id: 'replay',
      label: '重放失败事件',
      icon: 'Reset',
      onClick: () => open('replay'),
    });
  if (admin)
    administration.push({
      id: 'data',
      label: '数据管理',
      icon: 'Manage',
      onClick: () => open('data'),
    });

  const content = (
    <div
      className={
        close
          ? 'tw:grid tw:gap-lg'
          : 'tw:grid tw:gap-lg tw:desktop:grid-cols-2 tw:desktop:gap-xl tw:max-w-256 tw:mx-auto'
      }
    >
      <div className="tw:grid tw:grid-cols-1 tw:gap-card-gap tw:content-start">
        <ApartmentSummary
          name={a?.name ?? card?.apartmentName ?? name}
          address={
            a?.addressDetail ??
            a?.address ??
            (card?.address
              ? scope.apartments.find((m) => m.apartmentId === id)
                  ?.addressDetail
              : undefined)
          }
          status={status}
          floors={a?.floors ?? undefined}
          total={card?.rooms}
          occupied={card?.occupiedRooms}
          vacant={card?.vacant}
          actions={
            editable &&
            a && (
              <SummaryActions
                name="公寓"
                view={null}
                editLabel="编辑档案"
                edit={() => open('edit')}
              />
            )
          }
        />
        {profile.isLoading && <LoadingState>正在读取档案…</LoadingState>}
        {profile.error && (
          <Notice error={profile.error} retry={() => void profile.refetch()} />
        )}
        {metrics.isLoading && <LoadingState>正在读取经营概况…</LoadingState>}
        {metrics.error && (
          <Notice error={metrics.error} retry={() => void metrics.refetch()} />
        )}
        <ApartmentFacts apartment={a} card={card} lease={lease} />
        {leaseQuery.error && (
          <Notice
            error={leaseQuery.error}
            retry={() => void leaseQuery.refetch()}
          />
        )}
      </div>
      {(operations.length > 0 || administration.length > 0) && (
        <div className="tw:grid tw:grid-cols-1 tw:gap-lg tw:content-start">
          {operations.length > 0 && (
            <section>
              <h3>业务办理</h3>
              <ActionGrid gapBefore="sm" items={operations} />
            </section>
          )}
          {administration.length > 0 && (
            <section>
              <h3>公寓管理</h3>
              <ActionGrid
                gapBefore="sm"
                secondary={operations.length > 0}
                items={administration}
              />
            </section>
          )}
        </div>
      )}
    </div>
  );
  const taskView = () => {
    if (task === 'takeover' && takeover)
      return (
        <Takeover
          replaceExpired={replaceExpired}
          apartment={a}
          onClose={back}
        />
      );
    if (task === 'replay' && can(id, 'outbox:replay'))
      return (
        <Drawer
          title={name + ' · 重放失败事件'}
          onBack={back}
          onClose={close ?? back}
        >
          <OperatingAction
            id={id}
            title="提交重放申请"
            confirm={'确认将' + name + '的这条事件重新加入投递队列？'}
            done={back}
            run={(f, r) => outboxControllerReplay(read(f, 'event').trim(), r)}
          >
            <p>
              仅用于已耗尽自动重试次数的事件。请向运维人员核对事件编号。提交成功后系统会重新尝试投递。
            </p>
            <TextInput
              label="事件编号"
              name="event"
              autoComplete="off"
              required
              pattern="[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"
            />
          </OperatingAction>
        </Drawer>
      );
    if (task === 'data' && admin) return <ApartmentData id={id} close={back} />;
    if (task === 'meter' && canMeter)
      return <UtilityMeter id={id} contract={contractId} close={back} />;
    if (task === 'contract' && contractId && seeContract)
      return (
        <Drawer
          size="large"
          title={name + ' · 拿房合同'}
          grouped
          className={adminDrawerClasses}
          onBack={back}
          onClose={close ?? back}
        >
          <ContractDetail id={id} item={contractId} removed={back} />
        </Drawer>
      );
    if (task === 'settings' && settings)
      return (
        <Drawer
          size="large"
          title="经营设置"
          grouped
          onBack={back}
          onClose={close ?? back}
        >
          <h3 className="tw:mb-md">{name}</h3>
          <Preferences id={id} onSaved={back} />
        </Drawer>
      );
    if ((task === 'edit' || task === 'rates') && editable && a)
      return (
        <Drawer
          title={task === 'edit' ? '编辑档案' : '设置水电单价'}
          grouped
          onBack={back}
          onClose={close ?? back}
        >
          {task === 'rates' && <h3 className="tw:mb-md">{name}</h3>}
          <ApartmentEditor
            id={id}
            apartment={a}
            utilitiesOnly={task === 'rates'}
            onSaved={back}
          />
        </Drawer>
      );
    if (task === 'create' && createRooms)
      return (
        <Drawer
          size="large"
          title="新增房间"
          grouped
          className={adminDrawerClasses}
          onBack={back}
          onClose={close ?? back}
        >
          <AddRooms
            id={id}
            rooms={a.rooms}
            saved={async (message) => {
              success(message);
              back();
              await client.invalidateQueries({ queryKey: scope.queryKey });
            }}
          />
        </Drawer>
      );
  };
  const active = taskView();
  if (close)
    return (
      active ?? (
        <Drawer size="large" title="公寓详情" grouped onClose={close}>
          {content}
        </Drawer>
      )
    );
  return (
    <>
      {content}
      {active}
    </>
  );
}
