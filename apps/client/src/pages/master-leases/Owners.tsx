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
import { OperatingAction } from '../../components/business';
import {
  Button,
  Card,
  Drawer,
  SearchField,
  TextInput,
} from '../../components/ui';
import { PortfolioRows } from '../../components/business/PortfolioRows';
import { read } from '../../lib/operations';

/** 房东资料修改沿用同一房东，不替换合同归属。 */
export function Owners() {
  const { can, label } = useScope();
  const [params] = useSearchParams();
  const ownerId = params.get('owner');
  const apt = params.get('apt');
  const [keyword, search] = useState('');
  const [editing, edit] = useState<{ id: string; owner?: Landlord }>();
  const owner = editing?.owner;
  /** 从房东关联链接进入时仅查询指定公寓的档案。 */
  async function load(r: RequestInit, page: number, pageSize: number) {
    if (ownerId && apt && !keyword) {
      const { data } = await landlordsControllerGetById(ownerId, r);
      return { items: data ? [data] : [], total: data ? 1 : 0 };
    }
    return (
      await landlordsControllerList(
        { page, pageSize, keyword: keyword || undefined },
        r,
      )
    ).data;
  }
  return (
    <>
      <SearchField
        aria-label="搜索房东"
        placeholder="搜索房东"
        value={keyword}
        onChange={search}
      />
      <PortfolioRows
        apt={apt}
        queryKey={['owners', keyword, ownerId]}
        paged
        load={load}
        compare={(a, b) =>
          b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)
        }
        action={{
          title: '新建房东',
          permission: 'landlord:manage',
          open: (id) => edit({ id }),
        }}
      >
        {(id, o, apartment) => (
          <Card stack key={o.id}>
            <small>{apartment}</small>
            <h3>
              {o.name} · {o.phone}
            </h3>
            <span>
              {o.bankName} {o.bankAccount} {o.note}
            </span>
            {can(id, 'landlord:manage') && (
              <Button appearance="link" onClick={() => edit({ id, owner: o })}>
                编辑档案
              </Button>
            )}
          </Card>
        )}
      </PortfolioRows>
      {editing && (
        <Drawer
          title={label(editing.id) + ' · 房东档案'}
          onClose={() => edit(undefined)}
        >
          <OperatingAction
            id={editing.id}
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
