import { CheckOutline } from 'antd-mobile-icons';
import { Form, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  getSetupControllerGetStatusQueryKey,
  useSetupControllerGetStatus,
  useSetupControllerInitialize,
} from '@rental-hub/api-client';
import ActionButton from '../components/ActionButton';
import { Input } from '../components/FieldControls';
import Section from '../components/Section';
import { getErrorMessage } from '../lib/format';
import layoutStyles from '../styles/layout.module.css';

type SetupFields = {
  organizationName: string;
  username: string;
  account: string;
  password: string;
  confirmPassword: string;
  setupToken?: string;
};

/** 创建组织和首个管理员账号。 */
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
    <div className={`${layoutStyles.page} ${layoutStyles.setupPage}`}>
      <Section title="首次使用设置">
        <p className={layoutStyles.emptyHint}>
          创建组织信息与首个管理员账号。初始化仅可执行一次。
        </p>
        <Form
          onFinish={submit}
          footer={
            <ActionButton
              icon={<CheckOutline />}
              block
              color="primary"
              type="submit"
              loading={initialize.isPending}
              disabled={initialize.isPending}
            >
              完成初始化
            </ActionButton>
          }
        >
          <Form.Item
            name="organizationName"
            label="组织名称"
            rules={[{ required: true }, { max: 100 }]}
          >
            <Input placeholder="请输入组织名称" />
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
            rules={[{ required: true }, { max: 50 }]}
          >
            <Input placeholder="请输入姓名" />
          </Form.Item>
          <Form.Item
            name="password"
            label="登录密码"
            rules={[
              { required: true },
              { min: 8, max: 72 },
              { pattern: /^(?=.*[A-Za-z])(?=.*\d).+$/ },
            ]}
          >
            <Input type="password" placeholder="8–72 位，包含字母和数字" />
          </Form.Item>
          <Form.Item
            name="confirmPassword"
            label="确认密码"
            rules={[{ required: true }]}
          >
            <Input type="password" placeholder="再次输入密码" />
          </Form.Item>
          {setupTokenRequired && (
            <Form.Item
              name="setupToken"
              label="初始化令牌"
              rules={[{ required: true }]}
            >
              <Input placeholder="请输入部署方提供的初始化令牌" />
            </Form.Item>
          )}
        </Form>
      </Section>
    </div>
  );
}
