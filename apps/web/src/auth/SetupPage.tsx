import { CheckOutline } from 'antd-mobile-icons';
import { Input, Card, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  getSetupControllerGetStatusQueryKey,
  useSetupControllerGetStatus,
  useSetupControllerInitialize,
} from '@rental-hub/api-client';
import Form from '../components/Form';
import { getErrorMessage } from '../lib/format';

type SetupFields = {
  username: string;
  account: string;
  password: string;
  confirmPassword: string;
  setupToken?: string;
};

/** 创建首个系统管理员账号。 */
export default function SetupPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const status = useSetupControllerGetStatus();
  const initialize = useSetupControllerInitialize({
    mutation: {
      onSuccess: async () => {
        Toast.show({
          icon: 'success',
          content: '初始化完成，请登录管理员账号',
        });
        await queryClient.invalidateQueries({
          queryKey: getSetupControllerGetStatusQueryKey(),
        });
        void navigate('/login', { replace: true });
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });
  const setupTokenRequired = status.data?.data.setupTokenRequired ?? false;

  const submit = (values: SetupFields) => {
    if (values.password !== values.confirmPassword) {
      Toast.show({ icon: 'fail', content: '两次输入的密码不一致' });
      return;
    }
    initialize.mutate({ data: values });
  };

  return (
    <div className="page-sections max-w-155 my-[clamp(var(--space-16),5vh,64px)] mx-auto px-(--page-gutter)">
      <strong className="text-brand-ink text-ui-title">Rental Hub</strong>
      <Card
        className="card-frame"
        headerClassName="section-heading"
        title={<h2>首次使用设置</h2>}
      >
        <p className="supporting-text">
          {'创建首位系统管理员。建寓资格需另行授予。'}
        </p>
        <Form
          className="card-full-width"
          onFinish={submit}
          footer={
            <Form.Submit
              size="middle"
              block
              color="primary"

              loading={initialize.isPending}
              disabled={initialize.isPending}
            >
              <CheckOutline aria-hidden="true" />
              完成初始化
            </Form.Submit>
          }
        >
          <Form.Section title={'系统管理员'}>
            <div className="grid sm:grid-cols-2">
              <Form.Item
                name="account"
                label="管理员手机号"
                rules={[
                  {
                    required: true,
                    pattern: /^1[3-9]\d{9}$/,
                    message: '请输入正确的手机号',
                  },
                ]}
              >
                <Input
                  className="field-input"
                  maxLength={11}
                  type="tel"
                  autoComplete="username"
                  placeholder="首次登录后完成短信验证"
                />
              </Form.Item>
              <Form.Item
                name="username"
                label="管理员姓名"
                rules={[{ required: true }, { max: 50 }]}
              >
                <Input className="field-input" placeholder="请输入姓名" />
              </Form.Item>
            </div>
            <div className="form-field-pair [--form-column-min:21rem]">
              <Form.Item
                name="password"
                label="登录密码"
                description="8–72 位，包含字母和数字"
                rules={[
                  { required: true },
                  { min: 8, max: 72 },
                  { pattern: /^(?=.*[A-Za-z])(?=.*\d).+$/ },
                ]}
              >
                <Input
                  className="field-input"
                  type="password"
                  placeholder="请输入登录密码"
                />
              </Form.Item>
              <Form.Item
                name="confirmPassword"
                label="确认密码"
                rules={[{ required: true }]}
              >
                <Input
                  className="field-input"
                  type="password"
                  placeholder="再次输入密码"
                />
              </Form.Item>
            </div>
            {setupTokenRequired && (
              <Form.Item
                name="setupToken"
                label="初始化令牌"
                rules={[{ required: true }]}
              >
                <Input
                  className="field-input"
                  placeholder="请输入部署方提供的初始化令牌"
                />
              </Form.Item>
            )}
          </Form.Section>
        </Form>
      </Card>
    </div>
  );
}
