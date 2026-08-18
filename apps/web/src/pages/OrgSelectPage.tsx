import { PlusOutlined } from '@ant-design/icons';
import { App, Button, Card, Form, Input, List, Modal, Spin } from 'antd';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  useOrganizationsControllerCreateOrganization,
  useOrganizationsControllerListMyOrganizations,
} from '@rental-hub/api-client';
import { useAuth } from '../auth/AuthContext';
import { isSystemUser } from '../auth/systemPermissions';
import { useErrorMessage } from '../lib/http';

interface OrgMemberEntry {
  role?: { name?: string };
  organization?: { id: string; name: string };
}

/** 组织选择页：登录后若已有组织默认可点选，也可新建组织 */
export default function OrgSelectPage() {
  const { user, selectOrg } = useAuth();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [createOpen, setCreateOpen] = useState(false);
  const [form] = Form.useForm<{ name: string }>();

  const { data, isLoading, refetch } =
    useOrganizationsControllerListMyOrganizations();
  const entries = (data?.data ?? []) as OrgMemberEntry[];

  const createOrg = useOrganizationsControllerCreateOrganization({
    mutation: {
      onSuccess: () => {
        message.success('组织已创建');
        setCreateOpen(false);
        form.resetFields();
        void refetch();
      },
      onError: showError,
    },
  });

  const enter = (id: string, name: string) => {
    selectOrg({ id, name });
    void navigate('/', { replace: true });
  };

  // 系统用户无需选择组织，直接进入运营后台
  if (isSystemUser(user?.systemRole)) {
    return <Navigate to="/admin" replace />;
  }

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
      <Card
        style={{ width: 480 }}
        title="选择组织"
        extra={
          <Button icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
            新建组织
          </Button>
        }
      >
        <Spin spinning={isLoading}>
          <List
            dataSource={entries}
            locale={{ emptyText: '还没有组织，点击右上角新建' }}
            renderItem={(entry) =>
              entry.organization ? (
                <List.Item
                  style={{ cursor: 'pointer' }}
                  onClick={() =>
                    enter(entry.organization.id, entry.organization.name)
                  }
                >
                  <List.Item.Meta
                    title={entry.organization.name}
                    description={
                      entry.role?.name ? `角色：${entry.role.name}` : undefined
                    }
                  />
                  <Button type="link">进入</Button>
                </List.Item>
              ) : null
            }
          />
        </Spin>
      </Card>

      <Modal
        title="新建组织"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={createOrg.isPending}
        destroyOnHidden
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(values) => createOrg.mutate({ data: values })}
        >
          <Form.Item
            name="name"
            label="组织名称"
            rules={[{ required: true, message: '请输入组织名称' }]}
          >
            <Input placeholder="例如：某某公寓管理公司" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
