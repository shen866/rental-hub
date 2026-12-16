import Form from '../../components/Form';
import FullPageTaskLayout from '../../components/FullPageTaskLayout';
import { AddOutline } from 'antd-mobile-icons';
import { Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useBusinessNavigate } from '../../lib/businessRoutes';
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
  const navigate = useBusinessNavigate();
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
        if (hasPermission(user, 'apartment:view')) {
          void navigate(`/apartments/${response.data.id}?section=contracts`, {
            replace: true,
          });
        } else {
          void navigate('/apartments?status=PREPARING', {
            replace: true,
            state: { returnToParent: true },
          });
        }
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });

  if (!hasPermission(user, 'apartment:manage'))
    return (
      <FullPageTaskLayout
        routePage
        label="开始承包"
        visible
        onClose={() => goBack('/apartments')}
      >
        <p>当前账号没有创建公寓的权限。</p>
      </FullPageTaskLayout>
    );
  return (
    <FullPageTaskLayout
      routePage
      label="开始承包"
      visible
      onClose={mutation.isPending ? undefined : () => goBack('/apartments')}
    >
      <Form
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
          <Form.Submit
            size="small"
            color="primary"

            loading={mutation.isPending}
            disabled={mutation.isPending}
          >
            <AddOutline aria-hidden="true" />
            创建
          </Form.Submit>
        }
      >
        <ApartmentFields grouped />
      </Form>
    </FullPageTaskLayout>
  );
}
