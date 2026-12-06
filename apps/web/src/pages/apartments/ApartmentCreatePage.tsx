import { FullScreenTask } from '../../components/ResponsivePopup/ResponsivePopup';
import { AddOutline } from 'antd-mobile-icons';
import { Form, Button, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import usePageBack from '../../hooks/usePageBack';
import {
  getApartmentsControllerListQueryKey,
  useApartmentsControllerCreate,
} from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';

import ApartmentFields, { type ApartmentFormValues } from './ApartmentFields';

/** 创建待评估公寓。 */
export default function ApartmentCreatePage() {
  const navigate = useNavigate();
  const goBack = usePageBack();
  const { user } = useAuth();
  const cache = useQueryClient();
  const mutation = useApartmentsControllerCreate({
    mutation: {
      onSuccess: (response) => {
        if (response.status !== 201) return;
        Toast.show({ icon: 'success', content: '公寓已创建' });
        void cache.invalidateQueries({
          queryKey: getApartmentsControllerListQueryKey(),
        });
        void navigate(
          hasPermission(user, 'apartment:view')
            ? `/apartments/${response.data.id}?tab=contracts`
            : '/apartments?status=PREPARING',
          { replace: true },
        );
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });

  if (!hasPermission(user, 'apartment:manage'))
    return <p>当前账号没有创建公寓的权限。</p>;
  return (
    <FullScreenTask
      label="开始承包"
      visible
      onClose={mutation.isPending ? undefined : () => goBack('/apartments')}
    >
      <Form
        layout="vertical"
        className="standard-form"
        onFinish={(values: ApartmentFormValues) =>
          mutation.mutate({
            data: {
              name: values.name.trim(),
              address: values.address.trim(),
              defaultWaterUnitPrice: values.defaultWaterUnitPrice
                ? Number(values.defaultWaterUnitPrice)
                : undefined,
              defaultPowerUnitPrice: values.defaultPowerUnitPrice
                ? Number(values.defaultPowerUnitPrice)
                : undefined,
            },
          })
        }
        footer={
          <Button
            size="small"
            color="primary"
            type="submit"
            loading={mutation.isPending}
            disabled={mutation.isPending}
          >
            <AddOutline aria-hidden="true" />
            创建
          </Button>
        }
      >
        <ApartmentFields grouped />
      </Form>
    </FullScreenTask>
  );
}
