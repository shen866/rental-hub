import {
  apartmentsControllerGetById,
  masterLeasesControllerList,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { OperationError } from '../../components/business';
import { Button, Card, Drawer, Grid, Pager } from '../../components/ui';
import { money } from '../../lib/money';
import { useRead } from '../../auth/useRead';
import Takeover from '../apartments/Takeover';
import { ContractDetail } from './ContractDetail';

/** 新签和接管共用公寓开业入口。 */
export function Contracts({ id }: { id: string }) {
  const { can } = useScope();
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
  const list = useRead(id, ['contracts', page], (r) =>
    masterLeasesControllerList({ page, pageSize: 20 }, r),
  );
  const apt = useRead(
    id,
    ['profile'],
    (r) => apartmentsControllerGetById(id, r),
    can(id, 'apartment:view') && can(id, 'master_lease:manage'),
  );
  const canStart =
    apt.data &&
    (!apt.data.currentMasterLeaseId ||
      list.data?.items.some(
        (m) => m.performanceStatus === 'AWAITING_TAKEOVER',
      )) &&
    (apt.data.currentMasterLeaseId || can(id, 'landlord:view'));
  return (
    <>
      <OperationError error={list.error ?? apt.error} />
      {canStart && (
        <Button appearance="link" onClick={() => choose('new')}>
          签约与接管
        </Button>
      )}
      <Grid>
        {list.data?.items.map((m) => (
          <Card stack key={m.id}>
            <h3>
              {m.landlord?.name} ·{' '}
              {
                {
                  OPERATING: '经营中',
                  AWAITING_TAKEOVER: '待接管',
                  ENDED: '已结束',
                }[m.performanceStatus]
              }
            </h3>
            <span>
              {m.startDate.slice(0, 10)} 至 {m.endDate?.slice(0, 10)} ·{' '}
              {money(m.rentAmount)}
            </span>
            <Button appearance="link" onClick={() => choose(m.id)}>
              合同与押金
            </Button>
          </Card>
        ))}
      </Grid>
      {list.data && (
        <Pager page={page} onPageChange={go} total={list.data.total} />
      )}
      {item === 'new'
        ? canStart &&
          apt.data && (
            <Takeover apartment={apt.data} onClose={() => choose('')} />
          )
        : item && (
            <Drawer title="拿房合同" onClose={() => choose('')}>
              <ContractDetail removed={() => choose('')} id={id} item={item} />
            </Drawer>
          )}
    </>
  );
}
