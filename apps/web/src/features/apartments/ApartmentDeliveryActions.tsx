import { Button, Selector, Toast } from 'antd-mobile';
import {
  useApartmentsControllerDeliver,
  useApartmentsControllerUpdateOperationStatus,
  type Apartment,
} from '@rental-hub/api-client';
import { errorMessage } from '../../lib/format';
import { PERMISSIONS, usePermission } from '../../auth/permissions';

/** 按公寓交付状态提供真实交付确认及正常经营/装修切换。 */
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
  const updateOperation = useApartmentsControllerUpdateOperationStatus({
    mutation: {
      onSuccess() {
        Toast.show('经营状态已更新');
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
    apartment.status === 'PENDING_DELIVERY' ||
    apartment.status === 'DELIVERY_OVERDUE'
  ) {
    return (
      <div className="apartment-delivery-actions">
        <Button
          color="primary"
          loading={deliver.isPending}
          onClick={() => deliver.mutate({ id: apartment.id })}
        >
          确认已交付
        </Button>
      </div>
    );
  }

  if (apartment.status !== 'DELIVERED') return null;

  return (
    <div className="apartment-delivery-actions">
      <Selector
        className="soft-selector"
        options={[
          { label: '正常经营', value: 'NORMAL' },
          { label: '装修中', value: 'RENOVATING' },
        ]}
        value={[apartment.operationStatus]}
        onChange={(value) => {
          const operationStatus = value[0];
          if (
            operationStatus &&
            operationStatus !== apartment.operationStatus
          ) {
            updateOperation.mutate({
              id: apartment.id,
              data: { operationStatus },
            });
          }
        }}
      />
    </div>
  );
}
