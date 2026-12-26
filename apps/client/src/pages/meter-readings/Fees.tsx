import {
  feeTypesControllerCreate,
  feeTypesControllerManagement,
  feeTypesControllerRename,
  type FeeOptionDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { PortfolioRows } from '../../components/business/PortfolioRows';
import { OperatingAction } from '../../components/business';
import { Card, Disclosure, Drawer } from '../../components/ui';
import { read } from '../../lib/read';
import { FeeDefaults } from './FeeDefaults';

function fields(f: FormData) {
  return {
    name: read(f, 'name'),
    unit: read(f, 'unit'),
    defaultPrice: read(f, 'price') ? Number(read(f, 'price')) : null,
    cycle: read(f, 'cycle') as FeeOptionDto['cycle'],
    enabled: f.has('enabled'),
  };
}
/** 已签费用保留原约名称，设置仅影响后续选择。 */
export function Fees({ id: apt }: { id: string }) {
  const { can, label } = useScope();
  const [creating, create] = useState<string>();
  return (
    <>
      <PortfolioRows
        apt={apt}
        apartmentShown
        queryKey={['fees']}
        load={async (request) => {
          const { data } = await feeTypesControllerManagement(request);
          return { items: data, total: data.length };
        }}
        compare={(a, b) =>
          a.name.localeCompare(b.name, 'zh-CN', { numeric: true })
        }
        action={{
          title: '添加费用类型',
          permission: 'settings:manage',
          open: create,
        }}
      >
        {(id, t) => (
          <Card stack key={t.id}>
            <strong>
              {t.name} · {t.enabled ? '已启用' : '已停用'}
            </strong>
            <span>
              {t.cycle === 'MONTHLY' ? '每月' : '按次'} ·{' '}
              {t.defaultPrice == null
                ? '未设单价（按' + t.unit + '计）'
                : t.defaultPrice + ' 元/' + t.unit}
            </span>
            {can(id, 'settings:manage') && (
              <Disclosure summary="管理费用">
                <OperatingAction
                  inline
                  title="保存费用设置"
                  id={id}
                  run={(f, r) => feeTypesControllerRename(t.id, fields(f), r)}
                >
                  <FeeDefaults item={t} />
                </OperatingAction>
              </Disclosure>
            )}
          </Card>
        )}
      </PortfolioRows>
      {creating && (
        <Drawer
          title={label(creating) + ' · 添加费用类型'}
          onClose={() => create(undefined)}
        >
          <OperatingAction
            id={creating}
            title="添加费用类型"
            done={() => create(undefined)}
            run={(f, r) => feeTypesControllerCreate(fields(f), r)}
          >
            <FeeDefaults />
          </OperatingAction>
        </Drawer>
      )}
    </>
  );
}
