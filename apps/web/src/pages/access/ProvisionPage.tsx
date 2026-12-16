import { useRef } from 'react';
import { Button, Dialog, Toast } from 'antd-mobile';
import {
  useAccountAccessControllerSelf,
  useAccountAccessControllerProvision,
} from '@rental-hub/api-client';
import FullPageTaskLayout from '../../components/FullPageTaskLayout';
import usePageBack from '../../hooks/usePageBack';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import Form from '../../components/Form';
import ApartmentFields, {
  type ApartmentFormValues,
} from '../apartments/ApartmentFields';
import { getErrorMessage } from '../../lib/format';
import useEnterApartment from './useEnterApartment';

/** 创建成功后只重试进入，不重复提交建寓表单。 */
export default function ProvisionPage() {
  const back = usePageBack();
  const requestId = useRef('');
  const self = useAccountAccessControllerSelf();
  const enter = useEnterApartment();
  const create = useAccountAccessControllerProvision({
    mutation: {
      onSuccess: ({ data }) => enter.open(data.apartmentId),
      onError: (error) => Toast.show(getErrorMessage(error)),
    },
  });
  const busy = create.isPending || enter.isPending;
  /** 确认名称和地址后为本次输入分配幂等键。 */
  async function submit(values: ApartmentFormValues) {
    if (
      busy ||
      !(await Dialog.confirm({
        title: '创建公寓？',
        content: values.name + ' · ' + values.address,
        confirmText: '创建公寓',
      }))
    )
      return;
    requestId.current ||= crypto.randomUUID();
    create.mutate({
      data: {
        name: values.name.trim(),
        address: values.address.trim(),
        requestId: requestId.current,
        defaultWaterUnitPrice: values.defaultWaterUnitPrice
          ? Number(values.defaultWaterUnitPrice)
          : undefined,
        defaultPowerUnitPrice: values.defaultPowerUnitPrice
          ? Number(values.defaultPowerUnitPrice)
          : undefined,
      },
    });
  }
  return (
    <FullPageTaskLayout
      routePage
      visible
      label="新建公寓"
      onClose={busy ? undefined : () => back('/my-apartments')}
    >
      <AsyncContent
        loading={self.isLoading}
        error={self.error}
        onRetry={() => void self.refetch()}
      >
        {!create.data &&
        self.data &&
        self.data.data.apartments >= 0 &&
        self.data.data.owned >= self.data.data.apartments ? (
          <p>已达到公寓数量上限，请联系系统管理员。</p>
        ) : create.data ? (
          <Button
            block
            loading={busy}
            disabled={busy}
            onClick={() => enter.open(create.data.data.apartmentId)}
          >
            公寓已创建，进入工作台
          </Button>
        ) : (
          <>
            <p className="supporting-text">
              创建后你将成为这套公寓的所有者。进入工作台后可建房、登记拿房合同或迁入经营数据。
            </p>
            <Form
              className="card-frame bg-surface overflow-hidden"
              onValuesChange={() => {
                requestId.current = '';
              }}
              onFinish={(values: ApartmentFormValues) => void submit(values)}
              footer={
                <Form.Submit
                  block
                  color="primary"
                  loading={busy}
                  disabled={busy}
                >
                  创建公寓
                </Form.Submit>
              }
            >
              <ApartmentFields grouped />
            </Form>
          </>
        )}
      </AsyncContent>
    </FullPageTaskLayout>
  );
}
