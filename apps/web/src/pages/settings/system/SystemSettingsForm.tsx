import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Input, Switch, Toast } from 'antd-mobile';
import { CheckOutline } from 'antd-mobile-icons';
import {
  getRemindersControllerListQueryKey,
  getSystemSettingsControllerGetQueryKey,
  useSystemSettingsControllerGet,
  useSystemSettingsControllerUpdate,
} from '@rental-hub/api-client';
import Form from '../../../components/Form';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import { BUSINESS_TIME_ZONE, getErrorMessage } from '../../../lib/format';

interface SettingsValues {
  meterReadingReminderDays: string;
  skipWorkOrderAcceptance: boolean;
}

/** 使用同一份表单值保存所有业务配置，成功后刷新配置和待办。 */
export default function SystemSettingsForm() {
  const [changes, setChanges] = useState<Partial<SettingsValues>>({});
  const [revision, setRevision] = useState(0);
  const queryClient = useQueryClient();
  const query = useSystemSettingsControllerGet();
  const settings = query.data?.data;
  const update = useSystemSettingsControllerUpdate({
    mutation: {
      onSuccess: async (response) => {
        queryClient.setQueryData(
          getSystemSettingsControllerGetQueryKey(),
          response,
        );
        setChanges({});
        setRevision((value) => value + 1);
        Toast.show({ icon: 'success', content: '系统设置已保存' });
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: getSystemSettingsControllerGetQueryKey(),
          }),
          queryClient.invalidateQueries({
            queryKey: getRemindersControllerListQueryKey(),
          }),
        ]);
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });

  const submit = () => {
    update.mutate({
      data: {
        ...changes,
        meterReadingReminderDays:
          changes.meterReadingReminderDays === undefined
            ? undefined
            : Number(changes.meterReadingReminderDays),
      },
    });
  };

  return (
    <AsyncContent
      loading={query.isLoading}
      error={query.error}
      onRetry={() => void query.refetch()}
    >
      {settings && (
        <Form
          key={revision}
          onValuesChange={(changed: Partial<SettingsValues>) =>
            setChanges((previous) => ({ ...previous, ...changed }))
          }
          className="card-frame bg-surface py-3"
          disabled={update.isPending}
          initialValues={{
            meterReadingReminderDays: String(settings.meterReadingReminderDays),
            skipWorkOrderAcceptance: settings.skipWorkOrderAcceptance,
          }}
          onFinish={submit}
          footer={
            <Form.Submit
              size="middle"
              block
              color="primary"

              loading={update.isPending}
              disabled={update.isPending}
            >
              <CheckOutline aria-hidden="true" />
              保存配置
            </Form.Submit>
          }
        >
          <Form.Section title="日期与时间">
            <Form.Item label="业务时区">
              {BUSINESS_TIME_ZONE}（北京时间）
            </Form.Item>
          </Form.Section>
          <Form.Section title="抄表提醒">
            <Form.Item
              name="meterReadingReminderDays"
              label="提前提醒天数"
              description="可提前 0 至 30 天将抄表任务加入待办。设为 0 时，从截止日当天开始提醒。"
              rules={[
                { required: true, message: '请输入提前提醒天数' },
                {
                  validator: (_, value: string) => {
                    const days = Number(value);
                    return Number.isInteger(days) && days >= 0 && days <= 30
                      ? Promise.resolve()
                      : Promise.reject(new Error('请输入 0 至 30 之间的整数'));
                  },
                },
              ]}
            >
              <Input
                className="field-input"
                type="number"
                inputMode="numeric"
                min={0}
                max={30}
              />
            </Form.Item>
          </Form.Section>
          <Form.Section title="工单流程">
            <Form.Item
              name="skipWorkOrderAcceptance"
              label="无费用工单跳过验收"
              valuePropName="checked"
              description="开启后，无费用工单执行完即可完成。关闭时需管理员验收。有费用的工单始终需要验收并确认支出。"
            >
              <Switch />
            </Form.Item>
          </Form.Section>
        </Form>
      )}
    </AsyncContent>
  );
}
