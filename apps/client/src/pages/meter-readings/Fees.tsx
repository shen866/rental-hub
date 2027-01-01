import {
  feeTypesControllerCreate,
  feeTypesControllerManagement,
  feeTypesControllerRename,
  feeTypesControllerRemove,
  type FeeOptionDto,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useApartmentLabel } from '../../auth/useApartmentLabel';
import { useScope } from '../../auth/useScope';
import { PortfolioRows } from '../../components/business/PortfolioRows';
import { OperatingAction } from '../../components/business';
import { Button, Card, Drawer, Flex, Tag } from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';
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
  const { can } = useScope();
  const apartmentName = useApartmentLabel(apt);
  const [editing, edit] = useState<{ item?: FeeOptionDto }>();
  const close = () => edit(undefined);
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
          open: () => edit({}),
        }}
      >
        {(id, t) => (
          <Card stack key={t.id}>
            <Flex align="center" justify="space-between" gap="sm">
              <h3 className="tw:min-w-0 tw:wrap-anywhere">{t.name}</h3>
              <Tag tone={t.enabled ? 'success' : 'neutral'}>
                {t.enabled ? '已启用' : '已停用'}
              </Tag>
            </Flex>
            <span>
              {t.cycle === 'MONTHLY' ? '每月' : '按次'} ·{' '}
              {t.defaultPrice == null
                ? '未设单价（按' + t.unit + '计）'
                : t.defaultPrice + ' 元/' + t.unit}
            </span>
            {can(id, 'settings:manage') && (
              <Flex align="center" gap="sm">
                <Button appearance="link" onClick={() => edit({ item: t })}>
                  编辑费用类型
                </Button>
                <OperatingAction
                  inline
                  id={id}
                  title="删除费用类型"
                  confirm={
                    '确认删除“' +
                    t.name +
                    '”？删除后新收费不能再选用，已签合同保持不变。'
                  }
                  run={(_, request) => feeTypesControllerRemove(t.id, request)}
                />
              </Flex>
            )}
          </Card>
        )}
      </PortfolioRows>
      {editing && can(apt, 'settings:manage') && (
        <Drawer
          grouped
          title={editing.item ? '编辑费用类型' : '添加费用类型'}
          onClose={close}
        >
          <OperatingAction
            id={apt}
            title={editing.item ? '保存费用设置' : '添加费用类型'}
            done={close}
            run={(f, r) =>
              editing.item
                ? feeTypesControllerRename(editing.item.id, fields(f), r)
                : feeTypesControllerCreate(fields(f), r)
            }
          >
            <Card stack>
              <strong className="tw:wrap-anywhere">
                所属公寓 · {apartmentName}
              </strong>
              {editing.item && (
                <small className="tw:wrap-anywhere">
                  原费用名称 · {editing.item.name}
                </small>
              )}
              <small>设置只影响后续选择，已签租约保留原费用约定。</small>
            </Card>
            <Card stack>
              <FeeDefaults item={editing.item} />
            </Card>
          </OperatingAction>
        </Drawer>
      )}
    </>
  );
}
