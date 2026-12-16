import { UserAddOutline } from 'antd-mobile-icons';
import { Button, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getLandlordsControllerListQueryKey,
  useLandlordsControllerCreate,
  useLandlordsControllerList,
} from '@rental-hub/api-client';
import { useAuth } from '../../../../../auth/AuthContext';
import { hasPermission } from '../../../../../lib/permissions';
import { maskPhone, getErrorMessage } from '../../../../../lib/format';
import EntityPicker from '../../../../../components/EntityPicker/EntityPicker';
import PersonFormPopup from '../../../../people/PersonFormPopup';

/** 选择房东或通过独立档案表单新增，保存后自动带回合同。 */
export default function MasterLeaseLandlordField({
  value = [],
  onChange,
}: {
  value?: string[];
  onChange?: (value: string[]) => void;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const landlords = useLandlordsControllerList({ pageSize: 1000 });
  const create = useLandlordsControllerCreate({
    mutation: {
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });
  const options = (landlords.data?.data.items ?? []).map((landlord) => ({
    label: `${landlord.name} · ${maskPhone(landlord.phone)}`,
    searchText: landlord.phone,
    value: landlord.id,
  }));
  const created = create.data?.status === 201 ? create.data.data : undefined;
  if (created && !options.some((option) => option.value === created.id)) {
    options.push({
      label: `${created.name} · ${maskPhone(created.phone)}`,
      searchText: created.phone,
      value: created.id,
    });
  }

  return (
    <div className="flex items-center gap-2 [&>:first-child]:flex-1">
      <EntityPicker
        title="房东"
        placeholder="选择房东"
        options={options}
        value={value}
        onChange={onChange}
        loading={landlords.isLoading}
        error={landlords.error}
        onRetry={() => void landlords.refetch()}
      />
      {hasPermission(user, 'landlord:manage') && (
        <Button
          size="small"
          className="brand-foreground"
          color="primary"
          fill="none"
          onClick={() => setCreating(true)}
        >
          <UserAddOutline aria-hidden="true" />
          新增房东
        </Button>
      )}
      <PersonFormPopup
        kind="landlords"
        canManage={hasPermission(user, 'landlord:manage')}
        person={null}
        visible={creating}
        pending={create.isPending}
        onClose={() => {
          if (!create.isPending) setCreating(false);
        }}
        onSubmit={async (fields) => {
          if (create.isPending) return;
          const result = await create.mutateAsync({
            data: {
              ...fields,
              name: fields.name.trim(),
              phone: fields.phone.trim(),
            },
          });
          if (result.status !== 201) return;
          onChange?.([result.data.id]);
          setCreating(false);
          await queryClient.invalidateQueries({
            queryKey: getLandlordsControllerListQueryKey(),
          });
        }}
      />
    </div>
  );
}
