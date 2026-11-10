import { Form, Input, Selector, Toast } from 'antd-mobile';
import {
  useRolesControllerListRoles,
  useUsersControllerAddMember,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import { errorMessage } from '../../lib/format';
import { phoneRule, required } from '../../lib/validation';

type MemberDraft = {
  phone: string;
  username: string;
  password: string;
  roleId: string[];
};

/** 添加团队成员并分配角色，初始密码遵循当前强密码规则。 */
export default function MemberForm({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<MemberDraft>();
  const roles = useRolesControllerListRoles({ pageSize: 100 });
  const add = useUsersControllerAddMember({
    mutation: {
      onSuccess() {
        Toast.show('成员已添加');
        form.resetFields();
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  return (
    <FormSheet
      open={open}
      form={form}
      title="添加成员"
      submitText="添加"
      loading={add.isPending}
      onClose={onClose}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{ roleId: [] }}
        onFinish={(values: MemberDraft) =>
          add.mutate({
            data: {
              phone: values.phone,
              username: values.username.trim(),
              password: values.password,
              roleId: values.roleId[0],
            },
          })
        }
      >
        <Form.Item
          name="phone"
          label="手机号"
          rules={[required('请输入手机号'), phoneRule]}
        >
          <Input type="tel" maxLength={11} />
        </Form.Item>
        <Form.Item
          name="username"
          label="用户名"
          rules={[required('请输入用户名')]}
        >
          <Input maxLength={50} />
        </Form.Item>
        <Form.Item
          name="password"
          label="初始密码"
          rules={[
            {
              required: true,
              pattern: /^(?=.*[A-Za-z])(?=.*\d).{12,72}$/,
              message: '12–72 位，须含字母和数字',
            },
          ]}
        >
          <Input type="password" />
        </Form.Item>
        <Form.Item name="roleId" label="角色" rules={[{ required: true }]}>
          <Selector
            options={(roles.data?.data.items ?? []).map((role) => ({
              label: role.name,
              value: role.id,
            }))}
          />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}
