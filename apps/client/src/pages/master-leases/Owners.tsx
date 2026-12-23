import {
  landlordsControllerGetById,
  landlordsControllerList,
  type Landlord,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useScope } from '../../auth/useScope';

import { Button, Card, SearchField } from '../../components/ui';
import { PortfolioRows } from '../../components/business/PortfolioRows';
import { OwnerEditor } from './OwnerEditor';

/** 房东资料修改沿用同一房东，不替换合同归属。 */
export function Owners() {
  const { can } = useScope();
  const [params] = useSearchParams();
  const ownerId = params.get('owner');
  const apt = params.get('apt');
  const [keyword, search] = useState('');
  const [editing, edit] = useState<{ id: string; owner?: Landlord }>();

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
          title: '新增房东',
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
        <OwnerEditor
          {...editing}
          close={() => edit(undefined)}
          done={() => edit(undefined)}
        />
      )}
    </>
  );
}
