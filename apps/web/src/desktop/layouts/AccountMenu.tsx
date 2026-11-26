import { UserOutlined } from '@ant-design/icons';
import {
  App,
  Button,
  Dropdown,
  Form,
  Input,
  Modal,
  type MenuProps,
} from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ProfileNameModal from './ProfileNameModal';
import { useAuthControllerChangePassword } from '@rental-hub/api-client';
import { useAuth } from '../auth/AuthContext';
import { useErrorMessage } from '../lib/http';

/** 当前账户的密码修改与退出入口。 */
export default function AccountMenu() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const showError = useErrorMessage();

  const [nameOpen, setNameOpen] = useState(false);
  const [pwdOpen, setPwdOpen] = useState(false);
  const [pwdForm] = Form.useForm<{
    oldPassword: string;
    newPassword: string;
  }>();

  const changePassword = useAuthControllerChangePassword({
    mutation: {
      onSuccess: () => {
        message.success('密码已修改，请重新登录');
        setPwdOpen(false);
        signOut();
        void navigate('/login');
      },
      onError: showError,
    },
  });

  /** 用户下拉菜单 */
  const userMenu: MenuProps = {
    items: [
      { key: 'profile', label: '个人资料' },
      { key: 'password', label: '修改密码' },
      { key: 'logout', label: '退出登录', danger: true },
    ],
    onClick: ({ key }) => {
      if (key === 'profile') setNameOpen(true);
      if (key === 'password') {
        setPwdOpen(true);
      } else if (key === 'logout') {
        signOut();
        void navigate('/login');
      }
    },
  };

  return (
    <>
      {nameOpen && (
        <ProfileNameModal
          account={user?.account ?? ''}
          username={user?.username ?? ''}
          close={() => setNameOpen(false)}
        />
      )}
      <Dropdown menu={userMenu} placement="bottomRight" trigger={['click']}>
        <Button type="text" icon={<UserOutlined />}>
          {user?.username || '用户'}
        </Button>
      </Dropdown>
      <Modal
        title="修改密码"
        open={pwdOpen}
        onCancel={() => setPwdOpen(false)}
        onOk={() => pwdForm.submit()}
        confirmLoading={changePassword.isPending}
        destroyOnHidden
      >
        <Form
          form={pwdForm}
          layout="vertical"
          preserve={false}
          onFinish={(values) => changePassword.mutate({ data: values })}
        >
          <Form.Item
            name="oldPassword"
            label="原密码"
            rules={[{ required: true, message: '请输入原密码' }]}
          >
            <Input.Password />
          </Form.Item>
          <Form.Item
            name="newPassword"
            label="新密码"
            rules={[
              { required: true, message: '请输入新密码' },
              { min: 6, message: '至少 6 位' },
            ]}
          >
            <Input.Password />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
