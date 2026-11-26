import { App, Button, Modal, Popconfirm } from 'antd';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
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
        await queryClient.invalidateQueries();
        void navigate(`/checkouts/${result.data.checkoutId}`);
      },
      onError: showError,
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
        <p>
          约定退租日 {terminateDate}
          。请先结清历史周期账单，再登记验收和本次收退。
        </p>
        <OriginalLeaseInfo lease={lease} />
        <TenantSettleForm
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
