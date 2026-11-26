import { Form, Input, Modal } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import {
  useAuthControllerUpdateProfile,
  getAuthControllerGetProfileQueryKey,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../lib/http';

/** 当前账号只能修改自己的显示名称。 */
export default function ProfileNameModal({
  username,
  close,
}: {
  username: string;
  close: () => void;
}) {
  const [form] = Form.useForm<{ username: string }>();
  const cache = useQueryClient();
  const mutation = useAuthControllerUpdateProfile({
    mutation: {
      onError: useErrorMessage(),
      onSuccess: async () => {
        await cache.invalidateQueries({
          queryKey: getAuthControllerGetProfileQueryKey(),
        });
        close();
      },
    },
  });
  return (
    <Modal
      open
      title="修改姓名"
      onCancel={close}
      onOk={() => form.submit()}
      confirmLoading={mutation.isPending}
    >
      <Form
        form={form}
        initialValues={{ username }}
        onFinish={(data) => mutation.mutate({ data })}
      >
        <Form.Item
          label="姓名"
          name="username"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input maxLength={100} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
