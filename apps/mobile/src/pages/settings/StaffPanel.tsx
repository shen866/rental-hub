import {
  Button,
  Form,
  Input,
  Picker,
  Popup,
  Selector,
  Switch,
  Toast,
} from 'antd-mobile';
import { AddOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  usersControllerAddMember,
  usersControllerUpdateMember,
  useRolesControllerListRoles,
  useUsersControllerListUsers,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import Section from '../../components/Section';
import { getErrorMessage } from '../../lib/format';

interface MemberForm {
  phone: string;
  username: string;
  password: string;
  roleId: string[];
}

/** 管理系统成员、角色分配和账号启停。 */
export default function StaffPanel() {
  const [visible, setVisible] = useState(false);
  const queryClient = useQueryClient();
  const users = useUsersControllerListUsers({ pageSize: 100 });
  const roles = useRolesControllerListRoles({ pageSize: 100 });
  const roleOptions = (roles.data?.data.items ?? []).map((role) => ({
    label: role.name,
    value: role.id,
  }));
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['/api/v1/staff/users'] });
  };
  const add = useMutation({
    mutationFn: (data: Parameters<typeof usersControllerAddMember>[0]) =>
      usersControllerAddMember(data),
    onSuccess: async () => {
      Toast.show({ icon: 'success', content: '成员已添加' });
      setVisible(false);
      await refresh();
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  const update = useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: { roleId?: string; disabled?: boolean };
    }) => usersControllerUpdateMember(id, data),
    onSuccess: async () => {
      Toast.show('成员设置已更新');
      await refresh();
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  const items = users.data?.data.items ?? [];

  return (
    <>
      <Section
        title="系统成员"
        extra={
          <Button
            size="small"
            fill="none"
            color="primary"
            onClick={() => setVisible(true)}
          >
            <AddOutline /> 添加
          </Button>
        }
      >
        <AsyncContent
          loading={users.isLoading}
          error={users.error}
          empty={!items.length}
          onRetry={() => void users.refetch()}
        >
          <div className="record-list">
            {items.map((member) => (
              <div className="record-row" key={member.id}>
                <div className="record-row-main">
                  <div>
                    <div className="record-row-title">{member.username}</div>
                    <div className="record-row-description">{member.phone}</div>
                  </div>
                  <Switch
                    checked={!member.disabledAt}
                    onChange={(checked) =>
                      update.mutate({
                        id: member.id,
                        data: { disabled: !checked },
                      })
                    }
                  />
                </div>
                <Selector
                  className="mobile-selector"
                  options={roleOptions}
                  value={member.roleId ? [member.roleId] : []}
                  onChange={(value) => {
                    if (value[0])
                      update.mutate({
                        id: member.id,
                        data: { roleId: value[0] },
                      });
                  }}
                />
              </div>
            ))}
          </div>
        </AsyncContent>
      </Section>
      <Popup
        visible={visible}
        onMaskClick={() => setVisible(false)}
        onClose={() => setVisible(false)}
        bodyClassName="bottom-sheet-body"
        showCloseButton
        destroyOnClose
      >
        <div className="form-popup">
          <h2 className="popup-title">添加系统成员</h2>
          <Form
            onFinish={(values: MemberForm) =>
              add.mutate({
                phone: values.phone,
                username: values.username,
                password: values.password,
                roleId: values.roleId[0],
              })
            }
            footer={
              <Button
                block
                color="primary"
                type="submit"
                loading={add.isPending}
              >
                添加成员
              </Button>
            }
          >
            <Form.Item
              name="username"
              label="姓名"
              rules={[{ required: true }]}
            >
              <Input />
            </Form.Item>
            <Form.Item name="phone" label="手机号" rules={[{ required: true }]}>
              <Input inputMode="tel" />
            </Form.Item>
            <Form.Item
              name="password"
              label="初始密码"
              rules={[{ required: true }]}
            >
              <Input type="password" />
            </Form.Item>
            <Form.Item name="roleId" label="角色" rules={[{ required: true }]}>
              <Picker columns={[roleOptions]}>
                {(selected) => (
                  <Button block fill="outline" color="default">
                    {selected[0]?.label ?? '请选择角色'}
                  </Button>
                )}
              </Picker>
            </Form.Item>
          </Form>
        </div>
      </Popup>
    </>
  );
}
