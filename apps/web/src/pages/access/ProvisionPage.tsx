import { useEffect, useRef, useState } from 'react';
import { Button, Toast } from 'antd-mobile';
import { DownOutline } from 'antd-mobile-icons';
import { useBeforeUnload } from 'react-router-dom';
import {
  useAccountAccessControllerSelf,
  useAccountAccessControllerProvision,
} from '@rental-hub/api-client';
import FullPageTaskLayout from '../../components/FullPageTaskLayout';
import usePageBack from '../../hooks/usePageBack';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import Form from '../../components/Form';
import ApartmentRateFields from '../apartments/ApartmentRateFields';
import ApartmentFields, {
  type ApartmentFormValues,
} from '../apartments/ApartmentFields';
import { formatMoney, getErrorMessage } from '../../lib/format';
import useEnterApartment from './useEnterApartment';

/** 创建成功后只重试进入，不重复提交建寓表单。 */
export default function ProvisionPage() {
  const back = usePageBack();
  const [form] = Form.useForm<ApartmentFormValues>();
  const [ratesOpen, setRatesOpen] = useState(false);
  const leaving = useRef(false);
  const submitting = useRef(false);
  const requestId = useRef('');
  const water = Form.useWatch<string>('defaultWaterUnitPrice', form);
  const power = Form.useWatch<string>('defaultPowerUnitPrice', form);
  const self = useAccountAccessControllerSelf();
  const enter = useEnterApartment();
  const create = useAccountAccessControllerProvision({
    mutation: {
      onSuccess: ({ data }) => enter.open(data.apartmentId),
      onError: (error) => {
        submitting.current = false;
        Toast.show(getErrorMessage(error));
      },
    },
  });
  const busy = create.isPending || enter.isPending;
  const quota = self.data?.data;
  const atLimit =
    quota && quota.apartments >= 0 && quota.owned >= quota.apartments;

  const summary =
    [
      water && '水 ' + formatMoney(Number(water)) + '/吨',
      power && '电 ' + formatMoney(Number(power)) + '/度',
    ]
      .filter(Boolean)
      .join(' · ') || '未设置';

  useBeforeUnload((event) => {
    if (!create.data && form.isFieldsTouched()) {
      event.preventDefault();
      event.returnValue = true;
    }
  });

  // 同一文档内的浏览器后退不触发 beforeunload。页内返回已由抽屉确认。
  useEffect(() => {
    if (create.data || !('navigation' in window)) return;
    const navigation = window.navigation;
    if (!(navigation instanceof EventTarget)) return;
    /** 仅拦截浏览器允许取消的历史跳转，保留当前表单。 */
    function guardTraversal(event: Event) {
      if (
        !event.cancelable ||
        !('navigationType' in event) ||
        event.navigationType !== 'traverse' ||
        leaving.current ||
        !form.isFieldsTouched()
      )
        return;
      if (busy || !window.confirm('已填写的内容尚未保存，放弃本次修改？'))
        event.preventDefault();
    }
    navigation.addEventListener('navigate', guardTraversal);
    return () => navigation.removeEventListener('navigate', guardTraversal);
  }, [busy, create.data, form]);

  function close() {
    leaving.current = true;
    back('/my-apartments');
  }

  /** 收起前校验，防止隐藏错误或把无效单价显示在摘要中。 */
  async function toggleRates() {
    if (!ratesOpen) return setRatesOpen(true);
    try {
      await form.validateFields([
        'defaultWaterUnitPrice',
        'defaultPowerUnitPrice',
      ]);
      setRatesOpen(false);
    } catch {
      // 字段原位展示校验错误，保持展开。
    }
  }

  /** 相同输入重试时复用请求标识，修改字段后重新分配。 */
  function submit(values: ApartmentFormValues) {
    // 连续提交可能早于 isPending 的下一次渲染。
    if (submitting.current) return;
    submitting.current = true;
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
      key={create.data?.data.apartmentId}
      routePage
      visible
      label="新建公寓"
      onClose={busy ? undefined : close}
    >
      {(cancel) => (
        <AsyncContent
          loading={!create.data && self.isLoading}
          error={!create.data && self.error}
          onRetry={() => void self.refetch()}
        >
          {create.data ? (
            <Button
              block
              loading={busy}
              disabled={busy}
              onClick={() => enter.open(create.data.data.apartmentId)}
            >
              公寓已创建，进入工作台
            </Button>
          ) : atLimit ? (
            <p>已达到公寓数量上限，请联系系统管理员。</p>
          ) : (
            <Form
              form={form}
              onValuesChange={() => {
                requestId.current = '';
              }}
              onFinish={submit}
              footer={
                <>
                  <p className="m-0 text-center text-ui-meta text-muted">
                    创建后，你将成为该公寓的所有者。
                  </p>
                  <div className="grid grid-cols-[1fr_2fr] gap-3">
                    <Button type="button" disabled={busy} onClick={cancel}>
                      取消
                    </Button>
                    <Form.Submit color="primary" loading={busy} disabled={busy}>
                      创建公寓
                    </Form.Submit>
                  </div>
                </>
              }
            >
              <ApartmentFields
                namePlaceholder="例如：阳光公寓"
                addressPlaceholder="请输入详细地址"
              />
              <button
                type="button"
                aria-expanded={ratesOpen}
                disabled={busy}
                className="mt-2 flex w-full cursor-pointer items-center gap-2 border-0 border-t border-solid border-line bg-transparent px-4 py-4 text-left text-ink"
                onClick={() => void toggleRates()}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-ui-body font-semibold">
                      默认水电单价
                    </span>
                    {!ratesOpen && (
                      <span className="text-ui-meta text-muted tabular-nums">
                        {summary}
                      </span>
                    )}
                  </span>
                  <span className="text-ui-meta text-muted">
                    用于新签租约，可稍后设置
                  </span>
                </span>
                <DownOutline
                  aria-hidden="true"
                  className={ratesOpen ? 'rotate-180' : undefined}
                />
              </button>
              <div hidden={!ratesOpen}>
                <div className="form-field-pair">
                  <ApartmentRateFields />
                </div>
              </div>
            </Form>
          )}
        </AsyncContent>
      )}
    </FullPageTaskLayout>
  );
}
