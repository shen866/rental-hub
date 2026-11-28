import CheckoutBills from '../checkouts/components/CheckoutBills';
import { App, Button, Modal, Popconfirm } from 'antd';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  getLeasesControllerPrepareCheckoutBillsUrl,
  leasesControllerPrepareCheckoutBills,
  useLeasesControllerCancelCheckout,
  useLeasesControllerSaveInspection,
  type LeaseDetailResponseDto,
  useLeasesControllerSettleCheckoutPlan,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';
import TenantSettleForm from '../checkouts/components/TenantSettleForm';
import OriginalLeaseInfo from '../checkouts/components/OriginalLeaseInfo';

/** 已登记退租的租约可取消，或在约定日期起办理现场结算。 */
export default function LeaseCheckoutPlanActions({
  lease,
  terminateDate,
}: {
  lease: LeaseDetailResponseDto;
  terminateDate: string;
}) {
  const [open, setOpen] = useState(false);
  const { message } = App.useApp();
  const navigate = useNavigate();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  const checkoutBillsUrl = getLeasesControllerPrepareCheckoutBillsUrl(lease.id);
  const bills = useQuery({
    queryKey: [checkoutBillsUrl],
    queryFn: () => leasesControllerPrepareCheckoutBills(lease.id),
    enabled: open,
    staleTime: 0,
  });
  const businessToday = new Date().toLocaleDateString('en-CA', {
    timeZone: 'Asia/Shanghai',
  });
  const cancel = useLeasesControllerCancelCheckout({
    mutation: {
      onSuccess: async () => {
        message.success('退租已取消');
        await queryClient.invalidateQueries();
      },
      onError: showError,
    },
  });
  const save = useLeasesControllerSaveInspection({
    mutation: {
      onSuccess: async () => {
        message.success('验收记录已保存');
        await queryClient.invalidateQueries();
      },
      onError: showError,
    },
  });
  const settle = useLeasesControllerSettleCheckoutPlan({
    mutation: {
      onSuccess: async (result) => {
        setOpen(false);
        message.success('退租结算已完成');
        await queryClient.invalidateQueries({
          predicate: ({ queryKey }) => queryKey[0] !== checkoutBillsUrl,
        });
        void navigate(`/checkouts/${result.data.checkoutId}`);
      },
      onError: (error) => {
        showError(error);
        void bills.refetch();
      },
    },
  });

  return (
    <>
      <Button
        type="primary"
        disabled={terminateDate > businessToday || cancel.isPending}
        onClick={() => setOpen(true)}
      >
        办理退租结算
      </Button>
      <Popconfirm
        title="确认取消退租？"
        okText="取消退租"
        cancelText="返回"
        onConfirm={() => cancel.mutate({ id: lease.id })}
      >
        <Button danger loading={cancel.isPending}>
          取消退租
        </Button>
      </Popconfirm>
      <Modal
        title="办理退租结算"
        open={open}
        footer={null}
        width={760}
        destroyOnHidden
        onCancel={() => setOpen(false)}
      >
        <p>约定退租日 {terminateDate}</p>
        <OriginalLeaseInfo lease={lease} />
        <CheckoutBills
          bills={bills.data?.data}
          loading={bills.isFetching}
          error={bills.error}
          onRetry={() => void bills.refetch()}
        />
        <TenantSettleForm
          canSettle={
            bills.isSuccess && !bills.isFetching && bills.data.data.length === 0
          }
          inspection={lease.checkoutPlan?.inspection}
          onSaveInspection={(data) => save.mutate({ id: lease.id, data })}
          saving={save.isPending}
          leaseStartDate={lease.startDate}
          terminateDate={terminateDate}
          confirmLoading={settle.isPending}
          onSubmit={(data) => settle.mutate({ id: lease.id, data })}
        />
      </Modal>
    </>
  );
}
