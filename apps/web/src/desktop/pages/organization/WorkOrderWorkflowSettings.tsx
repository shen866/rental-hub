import { useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Form, Spin, Switch, Typography } from 'antd';
import {
  getSystemSettingsControllerGetQueryKey,
  useSystemSettingsControllerGet,
  useSystemSettingsControllerUpdate,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';

type WorkflowSettingsForm = {
  skipWorkOrderAcceptance: boolean;
};

/** 配置工单执行完成后是否需要创建者验收。 */
export default function WorkOrderWorkflowSettings() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const onError = useErrorMessage();
  const query = useSystemSettingsControllerGet();
  const update = useSystemSettingsControllerUpdate({
    mutation: {
      onSuccess: () => {
        void message.success('工单流程已保存');
        void queryClient.invalidateQueries({
          queryKey: getSystemSettingsControllerGetQueryKey(),
        });
      },
      onError,
    },
  });
  const settings = query.data?.data;

  if (query.isLoading) return <Spin />;
  if (query.isError || !settings)
    return (
      <Alert
        type="error"
        title="工单流程加载失败"
        action={<Button onClick={() => void query.refetch()}>重试</Button>}
      />
    );

  return (
    <Form
      layout="vertical"
      style={{ maxWidth: 480 }}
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
    >
      <Typography.Title level={5}>工单流程</Typography.Title>
      <Typography.Paragraph type="secondary">
        默认流程为执行中、待验收、已完成，验收负责人默认为工单创建者。
      </Typography.Paragraph>
      <Form.Item
        name="skipWorkOrderAcceptance"
        label="跳过验收"
        valuePropName="checked"
        extra="开启后，执行负责人标记完成时工单直接进入已完成，不再经过待验收。"
      >
        <Switch />
      </Form.Item>
      <Button type="primary" htmlType="submit" loading={update.isPending}>
        保存配置
      </Button>
    </Form>
  );
}
