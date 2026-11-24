import ActionButton from '../../components/ActionButton';
import { CheckOutline } from 'antd-mobile-icons';
import { Form, Switch, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  getSystemSettingsControllerGetQueryKey,
  useSystemSettingsControllerGet,
  useSystemSettingsControllerUpdate,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import Section from '../../components/Section';
import { getErrorMessage } from '../../lib/format';

type WorkflowSettingsForm = {
  skipWorkOrderAcceptance: boolean;
};

/** 配置执行完成后是否需要创建者验收。 */
export default function WorkOrderWorkflowSettings() {
  const queryClient = useQueryClient();
  const query = useSystemSettingsControllerGet();
  const update = useSystemSettingsControllerUpdate({
    mutation: {
      onSuccess: () => {
        Toast.show({ icon: 'success', content: '工单流程已保存' });
        void queryClient.invalidateQueries({
          queryKey: getSystemSettingsControllerGetQueryKey(),
        });
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });
  const settings = query.data?.data;

  return (
    <Section title="工单流程">
      <AsyncContent
        loading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
      >
        {settings && (
          <>
            <p>默认流程为执行中、待验收、已完成，验收负责人默认为创建者。</p>
            <Form
              initialValues={{
                skipWorkOrderAcceptance: settings.skipWorkOrderAcceptance,
              }}
              onFinish={({ skipWorkOrderAcceptance }: WorkflowSettingsForm) =>
                update.mutate({
                  data: {
                    meterReadingReminderDays: settings.meterReadingReminderDays,
                    skipWorkOrderAcceptance,
                  },
                })
              }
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
                name="skipWorkOrderAcceptance"
                label="跳过验收"
                valuePropName="checked"
                extra="开启后，负责人标记完成时直接进入已完成。"
              >
                <Switch />
              </Form.Item>
            </Form>
          </>
        )}
      </AsyncContent>
    </Section>
  );
}
