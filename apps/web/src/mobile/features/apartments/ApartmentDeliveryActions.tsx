import { Button, Toast } from 'antd-mobile';
import {
  useApartmentsControllerDeliver,
  type Apartment,
} from '@rental-hub/api-client';
import { errorMessage } from '../../lib/format';
import { PERMISSIONS, usePermission } from '../../auth/permissions';

/** 按公寓交付状态提供交付确认。 */
export default function ApartmentDeliveryActions({
  apartment,
  onSaved,
}: {
  apartment: Apartment;
  onSaved: () => void;
}) {
  const deliver = useApartmentsControllerDeliver({
    mutation: {
      onSuccess() {
        Toast.show('已确认公寓交付');
        onSaved();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const can = usePermission();
  if (!can(PERMISSIONS.apartmentManage)) return null;
  if (
    apartment.status !== 'PENDING_DELIVERY' &&
    apartment.status !== 'DELIVERY_OVERDUE'
  ) {
    return null;
  }

  return (
    <footer className="bottom-action">
      <Button
        block
        color="primary"
        loading={deliver.isPending}
        onClick={() => deliver.mutate({ id: apartment.id })}
      >
        确认已交付
      </Button>
    </footer>
  );
}
