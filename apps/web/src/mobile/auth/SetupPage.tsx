import { Button, Form, Input, Toast } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  getSetupControllerGetStatusQueryKey,
  useSetupControllerGetStatus,
  useSetupControllerInitialize,
} from '@rental-hub/api-client';
import { errorMessage } from '../lib/format';
import { phoneRule, required, strongPasswordRule } from '../lib/validation';
import { Eyebrow } from '../components/UI';

type SetupDraft = {
  organizationName: string;
  username: string;
  phone: string;
  password: string;
  confirmPassword: string;
  setupToken: string;
};

export default function SetupPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data } = useSetupControllerGetStatus();
  const [form] = Form.useForm<SetupDraft>();
  const initialize = useSetupControllerInitialize({
    mutation: {
      async onSuccess() {
        Toast.show('初始化完成，请登录');
        await queryClient.invalidateQueries({
          queryKey: getSetupControllerGetStatusQueryKey(),
        });
        void navigate('/login', { replace: true });
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });

  const submit = (draft: SetupDraft) => {
    initialize.mutate({
      data: { ...draft, setupToken: draft.setupToken || undefined },
    });
  };

  return (
    <main className="auth-page">
      <section className="auth-card">
        <Eyebrow>YUXU · INITIALIZE</Eyebrow>
        <h1>初始化寓序</h1>
        <p>创建组织与首位管理员，初始化仅可执行一次。</p>
        <Form form={form} layout="vertical" onFinish={submit}>
          <Form.Item
            name="organizationName"
            label="组织名称"
            rules={[
              required('请输入组织名称'),
              { max: 100, message: '组织名称最多 100 字' },
            ]}
          >
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item
            name="username"
            label="管理员姓名"
            rules={[
              required('请输入管理员姓名'),
              { max: 50, message: '姓名最多 50 字' },
            ]}
          >
            <Input maxLength={50} />
          </Form.Item>
          <Form.Item
            name="phone"
            label="手机号"
            rules={[required('请输入手机号'), phoneRule]}
          >
            <Input type="tel" maxLength={11} />
          </Form.Item>
          <Form.Item
            name="password"
            label="登录密码"
            rules={[required('请输入登录密码'), strongPasswordRule]}
          >
            <Input type="password" autoComplete="new-password" />
          </Form.Item>
          <Form.Item
            name="confirmPassword"
            label="确认密码"
            dependencies={['password']}
            rules={[
              required('请再次输入密码'),
              ({ getFieldValue }) => ({
                validator(_rule, value: string) {
                  return value === getFieldValue('password')
                    ? Promise.resolve()
                    : Promise.reject(new Error('两次输入的密码不一致'));
                },
              }),
            ]}
          >
            <Input type="password" autoComplete="new-password" />
          </Form.Item>
          {data?.data.setupTokenRequired && (
            <Form.Item
              name="setupToken"
              label="初始化令牌"
              rules={[required('请输入初始化令牌')]}
            >
              <Input />
            </Form.Item>
          )}
        </Form>
        <Button
          block
          color="primary"
          loading={initialize.isPending}
          onClick={() => form.submit()}
        >
          完成初始化
        </Button>
      </section>
    </main>
  );
}
