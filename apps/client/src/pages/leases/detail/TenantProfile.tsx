import {
  tenantsControllerRemove,
  type LeaseDetailResponseDto,
} from '@rental-hub/api-client';
import { DeleteRecord } from '../../../components/business';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useScope } from '../../../auth/useScope';
import { ActionGrid, Card, Drawer, Info } from '../../../components/ui';
import { TenantEditor } from './TenantEditor';
import { optionalTenantFields } from './tenantFields';

const fields = [
  ['name', '姓名'],
  ['phone', '手机号'],
  ...optionalTenantFields,
] as const;

/** 租客页签使用当前租约的详情快照。 */
export function TenantProfile({
  removed,
  lease,
  manage,
  apartmentId,
  changed,
  loading,
}: {
  removed: () => void;
  lease: LeaseDetailResponseDto;
  manage: boolean;
  apartmentId: string;
  changed: () => Promise<void>;
  loading: boolean;
}) {
  const { label: apartmentLabel } = useScope();
  const { tenant } = lease;
  const [editing, edit] = useState(false);
  const close = () => edit(false);
  const subject =
    apartmentLabel(apartmentId) +
    ' · ' +
    (tenant.name || '未登记姓名') +
    ' · ' +
    lease.room.roomNo;
  return (
    <>
      <Card>
        <Info label="公寓与房间">
          {apartmentLabel(apartmentId)} · {lease.room.roomNo}
        </Info>
        {fields.map(([key, label]) => (
          <Info key={key} label={label}>
            {tenant[key] || '未填写'}
          </Info>
        ))}
      </Card>
      {manage && (
        <>
          <ActionGrid
            items={[
              {
                id: 'edit',
                icon: 'EditS',
                label: '编辑档案',
                disabled: loading,
                onClick: () => edit(true),
              },
            ]}
          />
          {editing &&
            createPortal(
              <Drawer
                grouped
                title="编辑档案"
                onBack={close}
                onClose={close}
                busy={loading}
              >
                <div className="tw:grid tw:gap-md tw:wrap-anywhere">
                  <div className="tw:text-caption tw:text-secondary">
                    {subject}
                  </div>
                  <TenantEditor
                    tenant={tenant}
                    apartmentId={apartmentId}
                    changed={changed}
                    loading={loading}
                    close={close}
                  />
                </div>
              </Drawer>,
              document.body,
            )}
        </>
      )}
      <DeleteRecord
        apartmentId={apartmentId}
        title="删除租客"
        disabled={loading}
        subject={
          (tenant.name ?? '未登记姓名') +
          ' · ' +
          (tenant.phone || lease.room.roomNo)
        }
        target={tenant.id}
        impact="将清除该租客在本公寓的全部租约，包括其他房间、续租及换房合同，以及关联预订、抄表、账单、收付款、押金和结算记录。"
        remove={(r) => tenantsControllerRemove(tenant.id, r)}
        done={removed}
      />
    </>
  );
}
