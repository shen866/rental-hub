import {
  landlordsControllerCreate,
  landlordsControllerGetById,
  landlordsControllerList,
  landlordsControllerUpdate,
  type Landlord,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { OperatingAction, OperationError } from '../../components/business';
import {
  Button,
  Card,
  Drawer,
  Grid,
  Pager,
  SearchField,
  TextInput,
} from '../../components/ui';
import { read, useRead } from '../../lib/operations';

/** 房东资料修改沿用同一房东，不替换合同归属。 */
export function Owners({ id }: { id: string }) {
  const { can } = useScope();
  const [params] = useSearchParams();
  const ownerId = params.get('owner');
  const [page, go] = useState(1);
  const [keyword, search] = useState('');
  const [editing, edit] = useState<Landlord | 'new'>();
  const list = useRead(id, ['owners', keyword, page, ownerId], async (r) => {
    if (ownerId && !keyword) {
      const { data } = await landlordsControllerGetById(ownerId, r);
      return { data: { items: data ? [data] : [], total: data ? 1 : 0 } };
    }
    return landlordsControllerList(
      { page, pageSize: 20, keyword: keyword || undefined },
      r,
    );
  });
  const owner = editing === 'new' ? undefined : editing;
  return (
    <>
      <SearchField
        aria-label="搜索房东"
        placeholder="搜索房东"
        value={keyword}
        onChange={(value) => {
          search(value);
          go(1);
        }}
      />
      {can(id, 'landlord:manage') && (
        <Button appearance="link" onClick={() => edit('new')}>
          新建房东
        </Button>
      )}
      <OperationError error={list.error} />
      <Grid>
        {list.data?.items.map((o) => (
          <Card stack key={o.id}>
            <h3>
              {o.name} · {o.phone}
            </h3>
            <span>
              {o.bankName} {o.bankAccount} {o.note}
            </span>
            {can(id, 'landlord:manage') && (
              <Button appearance="link" onClick={() => edit(o)}>
                编辑档案
              </Button>
            )}
          </Card>
        ))}
      </Grid>
      {list.data && (
        <Pager page={page} total={list.data.total} onPageChange={go} />
      )}
      {editing && (
        <Drawer title="房东档案" onClose={() => edit(undefined)}>
          <OperatingAction
            id={id}
            title="保存房东"
            done={() => edit(undefined)}
            run={(f, r) => {
              const data = {
                name: read(f, 'name'),
                phone: read(f, 'phone'),
                idNumber: read(f, 'idNumber'),
                bankName: read(f, 'bankName'),
                bankAccount: read(f, 'bankAccount'),
                note: read(f, 'note'),
              };
              return owner
                ? landlordsControllerUpdate(owner.id, data, r)
                : landlordsControllerCreate(data, r);
            }}
          >
            {(
              [
                ['name', '姓名'],
                ['phone', '手机'],
                ['idNumber', '证件号码'],
                ['bankName', '开户行'],
                ['bankAccount', '银行账号'],
                ['note', '备注'],
              ] as const
            ).map(([key, label]) => (
              <TextInput
                key={key}
                label={label}
                name={key}
                required={key === 'name' || key === 'phone'}
                defaultValue={owner?.[key] ?? ''}
              />
            ))}
          </OperatingAction>
        </Drawer>
      )}
    </>
  );
}
