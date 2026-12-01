import {
  HomeOutlined,
  LockOutlined,
  SafetyCertificateOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { App, Alert, Button, Card, Form, Input } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  ApiError,
  getSetupControllerGetStatusQueryKey,
  useSetupControllerGetStatus,
  useSetupControllerInitialize,
} from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/http';

interface SetupForm {
  organizationName: string;
  username: string;
  account: string;
  password: string;
  confirmPassword: string;
  setupToken?: string;
}

/** 创建组织与首个管理员账号，初始化结束后转入登录页。 */
export default function SetupPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const [form] = Form.useForm<SetupForm>();

  const { data: status } = useSetupControllerGetStatus();

  const finishSetup = async () => {
    await queryClient.invalidateQueries({
      queryKey: getSetupControllerGetStatusQueryKey(),
    });
    void navigate('/login', { replace: true });
  };

  const initialize = useSetupControllerInitialize<ApiError>({
    mutation: {
      onSuccess: async () => {
        message.success('初始化完成，请使用管理员账号登录');
        await finishSetup();
      },
      onError: async (err) => {
        if (err instanceof ApiError && err.status === 409) {
          message.info('系统已完成初始化，请直接登录');
          await finishSetup();
          return;
        }
        message.error(getErrorMessage(err));
      },
    },
  });

  const setupTokenRequired = status?.data.setupTokenRequired ?? false;

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#f0f2f5',
      }}
    >
      <Card style={{ width: 440 }} title="欢迎使用 rental-hub 公寓租赁管理">
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 24 }}
          message="首次使用请完成初始化"
          description="创建组织信息与首个管理员账号，初始化仅可执行一次。"
        />
        <Form<SetupForm>
          form={form}
          layout="vertical"
          onFinish={(values) => initialize.mutate({ data: values })}
        >
          <Form.Item
            name="organizationName"
            label="组织名称"
            rules={[
              { required: true, message: '请输入组织名称' },
              { max: 100, message: '组织名称不超过 100 字' },
            ]}
          >
            <Input prefix={<HomeOutlined />} placeholder="请输入组织名称" />
          </Form.Item>
          <Form.Item
            name="account"
            label="登录账号"
            rules={[
              {
                required: true,
                pattern: /^\S+$/,
                message: '请输入不含空格的账号',
              },
            ]}
          >
            <Input
              maxLength={100}
              autoComplete="username"
              placeholder="自定义登录账号"
            />
          </Form.Item>
          <Form.Item
            name="username"
            label="管理员姓名"
            rules={[
              { required: true, message: '请输入管理员姓名' },
              { max: 50, message: '姓名不超过 50 字' },
            ]}
          >
            <Input prefix={<UserOutlined />} placeholder="请输入姓名" />
          </Form.Item>
          <Form.Item
            name="password"
            label="登录密码"
            rules={[
              { required: true, message: '请输入密码' },
              { min: 8, max: 72, message: '密码长度须为 8 至 72 位' },
              {
                pattern: /^(?=.*[A-Za-z])(?=.*\d).+$/,
                message: '密码须同时包含字母和数字',
              },
            ]}
          >
            <Input.Password
              prefix={<LockOutlined />}
              placeholder="8 至 72 位，包含字母和数字"
            />
          </Form.Item>
          <Form.Item
            name="confirmPassword"
            label="确认密码"
            dependencies={['password']}
            rules={[
              { required: true, message: '请再次输入密码' },
              ({ getFieldValue }) => ({
                validator(_, value: string) {
                  if (!value || getFieldValue('password') === value) {
                    return Promise.resolve();
                  }
                  return Promise.reject(new Error('两次输入的密码不一致'));
                },
              }),
            ]}
          >
            <Input.Password
              prefix={<LockOutlined />}
              placeholder="再次输入密码"
            />
          </Form.Item>
          {setupTokenRequired && (
            <Form.Item
              name="setupToken"
              label="初始化令牌"
              rules={[{ required: true, message: '请输入初始化令牌' }]}
            >
              <Input
                prefix={<SafetyCertificateOutlined />}
                placeholder="部署方提供的 SETUP_TOKEN"
              />
            </Form.Item>
          )}
          <Button
            type="primary"
            htmlType="submit"
            block
            loading={initialize.isPending}
          >
            完成初始化
          </Button>
        </Form>
      </Card>
    </div>
  );
}
