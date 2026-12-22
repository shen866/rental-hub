import type { WorkspaceLeasesQueryDtoView } from '@rental-hub/api-client';
import { useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { searchInputClasses } from '../../components/ui/styles';

import CashRecovery from '../bills/CashRecovery';

import { TaskDrawer } from '../../components/business';
import { SearchField, StickyToolbar } from '../../components/ui';
import { DepositLedger, filters, type LedgerPanel } from './DepositLedger';
import { DepositLink } from './DepositLink';
import { FilteredList } from './FilteredList';
import LeaseDetails, { type LeaseSelection } from './LeaseDetails';
import {
  LeaseDirectory,
  directories,
  type DirectoryKey,
} from './LeaseDirectory';
import { LeaseList } from './LeaseList';
import { LeaseReminder } from './LeaseReminder';
import { views } from './leaseViews';
import { useLeasePanels } from './useLeasePanels';
import { useLeaseRows } from './useLeaseRows';

/** 列表只承担定位。房源和台账也通过同一详情抽屉办理业务。 */
export default function LeasesPage() {
  const { scope, can } = useScope();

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
  const { panel, trail, labels, back, setPanel, setTrail } = useLeasePanels(
    detail && from?.history ? ['办理记录'] : [],
  );
  const [keyword, search] = useState('');
  const view =
    (
      Object.keys({ ...filters, ...views }) as WorkspaceLeasesQueryDtoView[]
    ).find((k) => params.get('view') === k) ?? 'OCCUPIED';
  const ledger = view in filters;

  const [filter, update] = useState({ apt: '', range: '全部', keyword: '' });
  const [records, openRecords] = useState<LedgerPanel>();
  const directory = records
    ? records === '房东与钥匙押金'
      ? 'extraBonds'
      : 'bondLog'
    : (Object.keys(directories) as DirectoryKey[]).find(
        (k) => params.get('view') === k,
      );
  const query = useLeaseRows('OCCUPIED', keyword);
  const page = query.data?.pages[0];
  function change(key: WorkspaceLeasesQueryDtoView) {
    openRecords(undefined);
    update({ apt: '', range: '全部', keyword: '' });
    const next = new URLSearchParams(params);
    next.delete('item');
    next.delete('lease');
    if (key === 'OCCUPIED') next.delete('view');
    else next.set('view', key);
    setParams(next, { replace: true, state: null });
  }
  function select(row: LeaseSelection, deposit = false) {
    setTrail(deposit ? ['押金详情'] : []);

    setDetail(row);
  }
  function close() {
    if (params.has('lease')) {
      params.delete('lease');
      setParams(params, { replace: true });
    }
    setDetail(undefined);
    setPanel('租约详情');
    void query.refetch();
  }
  return (
    <>
      <StickyToolbar className="tw:flex tw:min-w-0 tw:when-hidden:hidden tw:gap-2.5">
        <SearchField
          aria-label="查找租约"
          value={keyword}
          placeholder="搜索租客、公寓或房号"
          onChange={search}
          className={searchInputClasses}
        />
        {scope.apartments.some((a) => can(a.apartmentId, 'deposit:view')) && (
          <DepositLink open={() => change('DEPOSITS')} />
        )}
      </StickyToolbar>
      <LeaseReminder
        expiring={page?.expiringSoon}
        checkouts={page?.plannedCheckouts}
        open={() => change('URGENT')}
      />
      {scope.apartments.map((member) => (
        <CashRecovery key={member.membershipId} member={member} />
      ))}
      <LeaseList query={query} title="在租合约" select={select} />
      {detail && page ? (
        <TaskDrawer
          grouped={['租约详情', '押金详情', '押金记录', '临时收费'].includes(
            panel,
          )}
          progress={labels ? { steps: labels, current: 0 } : undefined}
          title={panel}
          onBack={
            (directory || ledger) && trail.length === 1
              ? close
              : panel !== '租约详情'
                ? back
                : view !== 'OCCUPIED' || directory
                  ? close
                  : undefined
          }
          onClose={() => {
            close();
            change('OCCUPIED');
          }}
        >
          <LeaseDetails
            key={detail.apartmentId + detail.id}
            row={detail}
            panel={panel}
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
            progress={
              directory === 'CHECKOUT'
                ? {
                    steps: [
                      { id: 'lease', label: '选择租约' },
                      { id: 'settlement', label: '交接结算' },
                      { id: 'review', label: '核对结算' },
                    ],
                    current: 0,
                  }
                : undefined
            }
            title={
              directory
                ? directories[directory]
                : ledger
                  ? '押金台账'
                  : views[view as keyof typeof views]
            }
            onClose={() => change('OCCUPIED')}
            onBack={
              records
                ? () => {
                    openRecords(undefined);
                    update({ apt: '', range: '全部', keyword: '' });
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
                view={view as keyof typeof filters}
                change={change}
                select={(row) => select(row, true)}
                open={openRecords}
              />
            ) : (
              <FilteredList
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
