import { AddOutline, UserAddOutline } from 'antd-mobile-icons';
import {
  Input,
  Button,
  InfiniteScroll,
  Form,
  Popup,
  Toast,
  Selector,
} from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useUsersControllerAddMember,
  useUsersControllerRemoveMember,
  useUsersControllerUpdateMember,
  useRolesControllerListRoles,
  usersControllerListUsers,
  getUsersControllerListUsersQueryKey,
} from '@rental-hub/api-client';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import useCardList from '../../hooks/useCardList';
import AsyncContent from '../../components/AsyncContent';
import { getErrorMessage } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import StaffMemberListItem from './StaffMemberListItem';
import fieldStyles from '../../styles/fields.module.css';
import styles from './StaffPanel.module.css';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';

const PAGE_SIZE = 20;

interface MemberForm {
  account: string;
  username: string;
  password: string;
  roleId: string[];
}

/** 管理系统成员、角色分配和账号启停。 */
export default function StaffPanel() {
  const [visible, setVisible] = useState(false);
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();
  const users = useCardList(
    usersControllerListUsers,
    getUsersControllerListUsersQueryKey,
    { pageSize: PAGE_SIZE },
  );
  const roles = useRolesControllerListRoles({ pageSize: 1000 });
  const owner = currentUser?.role?.code === 'owner';
  const roleOptions = (roles.data?.data.items ?? [])
    .filter((role) =>
      owner ? role.code !== 'owner' : role.code === 'operator',
    )
    .map((role) => ({
      code: role.code,
      label: role.name,
      value: role.id,
    }));
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['/api/v1/staff/users'] });
  };
  const add = useUsersControllerAddMember({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '成员已添加' });
        setVisible(false);
        await refresh();
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });
  const update = useUsersControllerUpdateMember({
    mutation: {
      onSuccess: async () => {
        Toast.show('成员设置已更新');
        await refresh();
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });
  const remove = useUsersControllerRemoveMember({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '成员已移除' });
        await refresh();
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });
  const items = users.data?.data.items ?? [];
  const total = users.data?.data.total ?? 0;

  return (
    <>
      <div className={layoutStyles.listContent}>
        <div className={layoutStyles.pageActions}>
          <Button
            size="small"
            fill="none"
            color="primary"
            onClick={() => setVisible(true)}
          >
            <AddOutline aria-hidden="true" />
            添加
          </Button>
        </div>
        <AsyncContent
          loading={users.isLoading}
          error={users.isFetchNextPageError ? null : users.error}
          empty={!items.length}
          onRetry={() => void users.refetch()}
        >
          <div className={styles.memberList}>
            {items.map((member) => (
              <StaffMemberListItem
                key={member.id}
                member={member}
                allowRemove={owner}
                manageable={
                  member.role?.code !== 'owner' &&
                  (owner || member.role?.code === 'operator')
                }
                canTransfer={
                  owner &&
                  [member.role, ...(member.additionalRoles ?? [])].some(
                    (role) => role?.code === 'administrator',
                  ) &&
                  !member.disabledAt
                }
                current={member.id === currentUser?.id}
                roleOptions={roleOptions}
                updating={update.isPending}
                removing={
                  remove.isPending && remove.variables?.id === member.id
                }
                onRoleChange={([roleId, ...additionalRoleIds]) =>
                  update.mutate({
                    id: member.id,
                    data: { roleId, additionalRoleIds },
                  })
                }
                onDisabledChange={(disabled) =>
                  update.mutate({ id: member.id, data: { disabled } })
                }
                onRemove={() => remove.mutate({ id: member.id })}
              />
            ))}
          </div>
        </AsyncContent>
        {total > PAGE_SIZE && !!users.data?.data.items.length && (
          <InfiniteScroll
            key={users.listKey}
            hasMore={users.hasNextPage}
            loadMore={users.loadMore}
          />
        )}
      </div>
      <Popup
        visible={visible}
        onMaskClick={() => setVisible(false)}
        onClose={() => setVisible(false)}
        bodyClassName={`${popupStyles.bottomSheetBody}`}
        destroyOnClose
      >
        <SheetFormLayout title="添加系统成员" onClose={() => setVisible(false)}>
          <SheetForm
            onFinish={(values: MemberForm) =>
              add.mutate({
                data: {
                  account: values.account,
                  username: values.username,
                  password: values.password,
                  roleId: values.roleId[0],
                  additionalRoleIds: values.roleId.slice(1),
                },
              })
            }
            submitAction={
              <Button
                size="small"
                color="primary"
                type="submit"
                loading={add.isPending}
                disabled={add.isPending}
              >
                <UserAddOutline aria-hidden="true" />
                添加成员
              </Button>
            }
          >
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
                className={fieldStyles.fieldInput}
                maxLength={100}
                autoComplete="username"
                placeholder="自定义登录账号"
              />
            </Form.Item>
            <Form.Item
              name="username"
              label="姓名"
              rules={[{ required: true }]}
            >
              <Input className={fieldStyles.fieldInput} />
            </Form.Item>
            <Form.Item
              name="password"
              label="初始密码"
              rules={[{ required: true }]}
            >
              <Input className={fieldStyles.fieldInput} type="password" />
            </Form.Item>
            <Form.Item name="roleId" label="角色" rules={[{ required: true }]}>
              <Selector multiple options={roleOptions} />
            </Form.Item>
          </SheetForm>
        </SheetFormLayout>
      </Popup>
    </>
  );
}
