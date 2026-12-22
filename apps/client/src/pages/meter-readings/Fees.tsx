import {
  feeTypesControllerCreate,
  feeTypesControllerManagement,
  feeTypesControllerRename,
  type FeeOptionDto,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import {
  Notice,
  OperatingAction,
  OperationError,
} from '../../components/business';
import { Card, Disclosure } from '../../components/ui';
import { read, useRead } from '../../lib/operations';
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
export function Fees({ id }: { id: string }) {
  const { can } = useScope();
  const edit = can(id, 'settings:manage');
  const list = useRead(id, ['fees'], feeTypesControllerManagement, edit);
  return (
    <>
      {edit && (
        <OperatingAction
          title="添加费用类型"
          id={id}
          run={(f, r) => feeTypesControllerCreate(fields(f), r)}
        >
          <FeeDefaults />
        </OperatingAction>
      )}
      <OperationError error={list.error} />
      {list.data?.map((t) => (
        <Card stack key={t.id}>
          <strong>
            {t.name} · {t.enabled ? '已启用' : '已停用'}
          </strong>
          <span>
            {t.cycle === 'MONTHLY' ? '每月' : '按次'} ·{' '}
            {t.defaultPrice == null ? '未设单价' : t.defaultPrice + ' 元'}/
            {t.unit}
          </span>
          {edit && (
            <Disclosure summary="管理费用">
              <OperatingAction
                title="保存费用设置"
                id={id}
                run={(f, r) => feeTypesControllerRename(t.id, fields(f), r)}
              >
                <FeeDefaults item={t} />
              </OperatingAction>
            </Disclosure>
          )}
        </Card>
      ))}
      {!list.data?.length && !list.isPending && (
        <Notice message="暂无费用类型" />
      )}
    </>
  );
}
