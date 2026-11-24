import ActionButton from '../../components/ActionButton';
import { CheckOutline } from 'antd-mobile-icons';
import { Form, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  getRemindersControllerListQueryKey,
  getSystemSettingsControllerGetQueryKey,
  useSystemSettingsControllerGet,
  useSystemSettingsControllerUpdate,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import { Input } from '../../components/FieldControls';
import Section from '../../components/Section';
import { getErrorMessage } from '../../lib/format';

interface ReminderSettingsForm {
  meterReadingReminderDays: string;
}

/** 配置水电抄表任务进入待办的提前天数。 */
export default function MeterReadingReminderSettings() {
  const queryClient = useQueryClient();
  const query = useSystemSettingsControllerGet();
  const update = useSystemSettingsControllerUpdate({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '提醒时间已保存' });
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
  const settings = query.data?.data;
  const submit = (values: ReminderSettingsForm) => {
    update.mutate({
      data: {
        meterReadingReminderDays: Number(values.meterReadingReminderDays),
        skipWorkOrderAcceptance: settings?.skipWorkOrderAcceptance ?? false,
      },
    });
  };

  return (
    <Section title="抄表提醒">
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
      >
        {settings && (
          <Form
            initialValues={{
              meterReadingReminderDays: String(
                settings.meterReadingReminderDays,
              ),
            }}
            onFinish={submit}
            footer={
              <ActionButton
                icon={<CheckOutline />}
                block
                color="primary"
                type="submit"
                loading={update.isPending}
                disabled={update.isPending}
              >
                保存配置
              </ActionButton>
            }
          >
            <Form.Item
              name="meterReadingReminderDays"
              label="提前提醒天数"
              extra="任务将在截止日前进入待办；0 表示仅在到期或逾期后提醒。"
              rules={[
                { required: true, message: '请输入提前提醒天数' },
                {
                  validator: (_, value: string) => {
                    const days = Number(value);
                    if (!Number.isInteger(days) || days < 0 || days > 30) {
                      return Promise.reject(
                        new Error('请输入 0 至 30 之间的整数'),
                      );
                    }
                    return Promise.resolve();
                  },
                },
              ]}
            >
              <Input type="number" inputMode="numeric" min={0} max={30} />
            </Form.Item>
          </Form>
        )}
      </AsyncContent>
    </Section>
  );
}
