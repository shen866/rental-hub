import {
  apartmentsControllerGetById,
  masterLeasesControllerList,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApartmentLabel } from '../../auth/useApartmentLabel';
import { useScope } from '../../auth/useScope';
import { Notice } from '../../components/business';
import {
  Button,
  Card,
  Drawer,
  Grid,
  Pager,
  LoadingState,
} from '../../components/ui';
import { allPages } from '../../lib/allPages';
import { money } from '../../lib/money';
import { useRead } from '../../auth/useRead';
import Takeover from '../apartments/Takeover';
import { ContractDetail } from './ContractDetail';

/** 新签和接管共用公寓开业入口。 */
export function Contracts({ id }: { id: string }) {
  const { can } = useScope();
  const apartmentName = useApartmentLabel(id);
  const [page, go] = useState(1);
  const [params, setParams] = useSearchParams();
  const [localItem, setLocalItem] = useState('');
  const standalone = params.get('apt') === id;
  const item = standalone ? params.get('item') : localItem;
  function choose(value: string) {
    if (!standalone) return setLocalItem(value);
    if (value) params.set('item', value);
    else params.delete('item');
    setParams(params, { replace: true });
  }
  const list = useRead(id, ['contract-board'], async (r) => ({
    data: await allPages((page, pageSize) =>
      masterLeasesControllerList({ page, pageSize }, r),
    ),
  }));
  const active =
    list.data?.filter((m) => m.performanceStatus !== 'ENDED') ?? [];
  const history =
    list.data?.filter((m) => m.performanceStatus === 'ENDED') ?? [];
  const pageSize = 20;
  const current = Math.min(
    page,
    Math.max(1, Math.ceil(history.length / pageSize)),
  );
  const groups = [
    { title: '当前合同', items: active },
    {
      title: '历史合同',
      items: history.slice((current - 1) * pageSize, current * pageSize),
    },
  ];
  const apt = useRead(
    id,
    ['profile'],
    (r) => apartmentsControllerGetById(id, r),
    can(id, 'apartment:view') && can(id, 'master_lease:manage'),
  );
  const expired = active.some(
    (m) => m.id === apt.data?.currentMasterLeaseId && m.status === 'EXPIRED',
  );
  const canStart =
    apt.data &&
    (!apt.data.currentMasterLeaseId ||
      (expired && can(id, 'landlord:view')) ||
      active.some((m) => m.performanceStatus === 'AWAITING_TAKEOVER')) &&
    (apt.data.currentMasterLeaseId || can(id, 'landlord:view'));
  return (
    <>
      {list.error ? (
        <Notice
          error={list.error}
          busy={list.isFetching}
          retry={() => void list.refetch()}
        />
      ) : (
        apt.error && (
          <Notice
            error={apt.error}
            busy={apt.isFetching}
            retry={() => void apt.refetch()}
          />
        )
      )}
      {canStart && (
        <Button appearance="link" onClick={() => choose('new')}>
          签约与接管
        </Button>
      )}
      {list.isPending && <LoadingState>正在读取合同…</LoadingState>}
      {list.data &&
        groups.map(({ title, items }) => (
          <Grid key={title}>
            <h3>{title}</h3>
            {!items.length && <small>暂无{title}</small>}
            {items.map((m) => (
              <Card stack key={m.id}>
                <h3>
                  {m.landlord?.name ?? '房东未登记'} ·{' '}
                  {
                    {
                      OPERATING: '经营中',
                      AWAITING_TAKEOVER: '待接管',
                      ENDED: '已结束',
                    }[m.performanceStatus]
                  }
                </h3>
                <span>
                  {m.startDate.slice(0, 10)} 至{' '}
                  {m.endDate?.slice(0, 10) || '未设到期日'} ·{' '}
                  {money(m.rentAmount)}
                </span>
                <Button appearance="link" onClick={() => choose(m.id)}>
                  合同与押金
                </Button>
              </Card>
            ))}
          </Grid>
        ))}
      {history.length > pageSize && (
        <Pager
          page={current}
          size={pageSize}
          onPageChange={go}
          total={history.length}
        />
      )}
      {item === 'new'
        ? canStart &&
          apt.data && (
            <Takeover
              apartment={apt.data}
              replaceExpired={expired}
              onClose={() => choose('')}
            />
          )
        : item && (
            <Drawer
              size="large"
              title={apartmentName + ' · 拿房合同'}
              onClose={() => choose('')}
            >
              <ContractDetail removed={() => choose('')} id={id} item={item} />
            </Drawer>
          )}
    </>
  );
}
