import { useState } from 'react';
import { Button, Card, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  useTenantsControllerUpdate,
  type Tenant,
} from '@rental-hub/api-client';
import DescriptionList from '../../../../components/DescriptionList/DescriptionList';
import { getErrorMessage } from '../../../../lib/format';
import PersonFormPopup from '../../../people/PersonFormPopup';
import cardStyles from '../../../../styles/card.module.css';

/** 在合同内查看租客资料，补录后同步刷新关联租约。 */
export default function LeaseTenantProfile({
  tenant,
  canManage,
}: {
  tenant: Tenant;
  canManage: boolean;
}) {
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const update = useTenantsControllerUpdate({
    mutation: {
      onSuccess: async () => {
        await client.invalidateQueries();
        setEditing(false);
      },
      onError: (error) => Toast.show(getErrorMessage(error)),
    },
  });
  return (
    <Card
      className={cardStyles.card}
      headerClassName={cardStyles.sectionHeading}
      title={<h2>租客信息</h2>}
      extra={
        canManage && (
          <Button
            size="small"
            fill="none"
            color="primary"
            onClick={() => setEditing(true)}
          >
            编辑租客资料
          </Button>
        )
      }
    >
      <DescriptionList
        items={[
          { label: '姓名', value: tenant.name || '待补录' },
          { label: '手机号', value: tenant.phone || '待补录' },
          { label: '证件号码', value: tenant.idNumber || '未填写' },
          { label: '紧急联系人', value: tenant.emergencyContact || '未填写' },
          { label: '备注', value: tenant.note || '—' },
        ]}
      />
      {canManage && (
        <PersonFormPopup
          kind="tenants"
          canManage
          person={tenant}
          visible={editing}
          pending={update.isPending}
          onClose={() => setEditing(false)}
          onSubmit={async (data) => {
            await update.mutateAsync({ id: tenant.id, data });
          }}
        />
      )}
    </Card>
  );
}
