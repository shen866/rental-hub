import { useDirectoryReturn } from '../../hooks/useDirectoryReturn';
import { panelTitles } from './leasePanels';
import type {
  WorkspaceLeasesQueryDtoView,
  WorkspaceLeasesQueryDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { searchInputClasses } from '@rental-hub/ui/styles';

import CashRecovery from '../bills/CashRecovery';

import { TaskDrawer } from '../../components/business';
import { Choice, SearchField, StickyToolbar } from '@rental-hub/ui';
import { DepositLedger, filters, type LedgerPanel } from './DepositLedger';
import { FilteredList } from './FilteredList';
import LeaseDetails, { type LeaseSelection } from './LeaseDetails';
import {
  LeaseDirectory,
  directories,
  type DirectoryKey,
  type DirectoryFilter,
} from './LeaseDirectory';
import { LeaseList } from './LeaseList';
import { LeaseReminder } from './LeaseReminder';
import { views } from './leaseViews';
import { useLeasePanels } from './useLeasePanels';
import { useLeaseRows } from './useLeaseRows';

const statusOptions = [
  { value: 'OCCUPIED', label: '在租合约' },
  { value: 'ALL', label: '全部状态' },
  { value: 'PENDING_MOVE_IN', label: '待入住' },
  { value: 'IN_EFFECT', label: '履约中' },
  { value: 'ENDING_SOON', label: '即将到期' },
  { value: 'PENDING_CHECKOUT', label: '待退房' },
  { value: 'EXPIRED', label: '已到期' },
  { value: 'ENDED', label: '已结束' },
] as const;

/** 列表只承担定位。房源和台账也通过同一详情抽屉办理业务。 */
export default function LeasesPage() {
  const returnToDirectory = useDirectoryReturn();
  const { scope, can, label } = useScope();

  const [params, setParams] = useSearchParams();
  const locationState: unknown = useLocation().state;
  const from =
    params.get('lease') && params.get('apt')
      ? {
          id: params.get('lease'),
          apartmentId: params.get('apt'),
          history: false,
        }
      : (locationState as (LeaseSelection & { history?: boolean }) | null);
  const [detail, setDetail] = useState<LeaseSelection | undefined>(() =>
    from?.id && can(from.apartmentId, 'lease:view') ? from : undefined,
  );
  const { panel, trail, labels, back, task, setPanel, setTrail } =
    useLeasePanels(detail && from?.history ? ['history'] : []);
  const [status, setStatus] = useState('OCCUPIED');
  const [selectedApartment, setApartment] = useState('');
  const [order, sort] = useState<WorkspaceLeasesQueryDto['sortBy'] | ''>('');
  const [period, filterStart] = useState<
    WorkspaceLeasesQueryDto['startPeriod'] | ''
  >('');
  const [keyword, search] = useState('');
  const view =
    (
      Object.keys({ ...filters, ...views }) as WorkspaceLeasesQueryDtoView[]
    ).find((k) => params.get('view') === k) ?? 'OCCUPIED';
  const ledger = view in filters;

  const [filter, update] = useState<DirectoryFilter>({
    apt: '',
    range: 'all',
    keyword: '',
  });
  const [ledgerFilter, setLedgerFilter] = useState({ apt: '', keyword: '' });
  const [records, openRecords] = useState<LedgerPanel>();
  const directory =
    records ??
    (Object.keys(directories) as DirectoryKey[]).find(
      (k) => params.get('view') === k,
    );
  const apartments = scope.apartments.filter((a) =>
    can(a.apartmentId, 'lease:view'),
  );
  const apartmentId =
    apartments.find((a) => a.apartmentId === selectedApartment)?.apartmentId ??
    '';
  const selectedStatus =
    statusOptions.find((option) => option.value === status) ?? statusOptions[0];
  const query = useLeaseRows(selectedStatus.value, keyword, apartmentId, true, {
    sortBy: order || undefined,
    startPeriod: period || undefined,
  });
  const page = query.data?.pages[0];
  function change(key: WorkspaceLeasesQueryDtoView) {
    openRecords(undefined);
    update({ apt: '', range: 'all', keyword: '' });
    const next = new URLSearchParams(params);
    next.delete('item');
    next.delete('lease');
    if (key === 'OCCUPIED') next.delete('view');
    else next.set('view', key);
    setParams(next, { replace: true, state: null });
  }
  function select(row: LeaseSelection, deposit = false) {
    setTrail(deposit ? ['deposit'] : []);

    setDetail(row);
  }
  function close() {
    if (params.has('lease')) {
      params.delete('lease');
      setParams(params, { replace: true });
    }
    setDetail(undefined);
    setPanel('home');
    void query.refetch();
  }
  return (
    <>
      {!!apartments.length && (
        <StickyToolbar className="tw:flex tw:flex-wrap tw:items-center tw:min-w-0 tw:when-hidden:hidden tw:gap-x-2.5 tw:gap-y-1">
          <div className="tw:flex tw:min-w-0 tw:grow tw:basis-full tw:md:basis-auto">
            <SearchField
              aria-label="查找租约"
              value={keyword}
              placeholder="租客、完整手机号或房号"
              onChange={search}
              className={searchInputClasses}
            />
          </div>
          {apartments.length > 1 && (
            <Choice
              compact
              label="筛选公寓"
              value={apartmentId}
              onChange={setApartment}
              options={[
                { value: '', label: '不限公寓' },
                ...apartments.map((a) => ({
                  value: a.apartmentId,
                  label: label(a.apartmentId),
                })),
              ]}
            />
          )}
          <Choice
            compact
            label="筛选状态"
            value={status}
            onChange={setStatus}
            options={statusOptions}
          />
          <Choice
            compact
            label="租约排序"
            value={order ?? ''}
            onChange={(value) =>
              sort(value === 'ROOM' || value === 'SIGNED' ? value : '')
            }
            options={[
              { value: '', label: '默认排序' },
              { value: 'ROOM', label: '房号升序' },
              { value: 'SIGNED', label: '签约时间倒序' },
            ]}
          />
          <Choice
            compact
            label="起租日期"
            value={period ?? ''}
            onChange={(value) =>
              filterStart(value === 'WEEK' || value === 'MONTH' ? value : '')
            }
            options={[
              { value: '', label: '不限起租日' },
              { value: 'WEEK', label: '本周起租' },
              { value: 'MONTH', label: '本月起租' },
            ]}
          />
        </StickyToolbar>
      )}
      {page &&
        page.scopeCount > 0 &&
        !keyword.trim() &&
        !query.data.pages.some((p) => p.partial) &&
        !query.error && (
          <LeaseReminder
            expiring={page?.expiringSoon}
            checkouts={page?.plannedCheckouts}
            open={() => change('URGENT')}
          />
        )}
      {scope.apartments.map((member) => (
        <CashRecovery key={member.membershipId} member={member} />
      ))}
      <LeaseList
        reset={
          keyword.trim() ||
          apartmentId ||
          period ||
          order ||
          status !== 'OCCUPIED'
            ? () => {
                search('');
                setApartment('');
                setStatus('OCCUPIED');
                sort('');
                filterStart('');
              }
            : undefined
        }
        query={query}
        title={status === 'ALL' ? views.ALL : selectedStatus.label}
        select={select}
      />
      {detail && page ? (
        <TaskDrawer
          grouped={[
            'home',
            'deposit',
            'depositHistory',
            'incidental',
            'checkout',
            'transfer',
            'handover',
            'schedule',
            'renew',
            'settlement',
          ].includes(panel)}
          progress={labels ? { steps: labels, current: 0 } : undefined}
          title={panelTitles[panel]}
          onBack={
            (directory || ledger) && trail.length === 1
              ? () => (task.previous.current ? back() : task.leave(close))
              : panel !== 'home'
                ? back
                : view !== 'OCCUPIED' || directory
                  ? close
                  : undefined
          }
          onClose={() =>
            task.leave(() => {
              close();
              if (directory !== 'archive' && directory !== 'CHECKOUT')
                change('OCCUPIED');
            })
          }
        >
          <LeaseDetails
            removed={close}
            key={detail.apartmentId + detail.id}
            row={detail}
            panel={panel}
            task={task}
            back={back}
            setPanel={setPanel}
            openRelated={(id) =>
              select({ id, apartmentId: detail.apartmentId })
            }
            today={page.businessDay}
          />
        </TaskDrawer>
      ) : (
        (directory || view !== 'OCCUPIED') && (
          <TaskDrawer
            grouped
            bodyClassName={ledger && !directory ? 'tw:p-0' : undefined}
            title={
              directory
                ? directories[directory]
                : ledger
                  ? '押金台账'
                  : views[view as keyof typeof views]
            }
            onClose={returnToDirectory ?? (() => change('OCCUPIED'))}
            onBack={
              records
                ? () => {
                    openRecords(undefined);
                    update({ apt: '', range: 'all', keyword: '' });
                  }
                : undefined
            }
          >
            {directory ? (
              page && (
                <LeaseDirectory
                  key={directory}
                  filter={filter}
                  update={update}
                  view={directory}
                  today={page.businessDay}
                  select={(row, panel) => {
                    setTrail(panel ? [panel] : []);
                    setDetail(row);
                  }}
                />
              )
            ) : ledger ? (
              <DepositLedger
                filter={ledgerFilter}
                update={setLedgerFilter}
                view={view as keyof typeof filters}
                change={change}
                select={(row) => select(row, true)}
                open={openRecords}
              />
            ) : (
              <FilteredList
                apartmentId={apartmentId}
                view={view as keyof typeof views}
                change={change}
                select={select}
              />
            )}
          </TaskDrawer>
        )
      )}
    </>
  );
}
