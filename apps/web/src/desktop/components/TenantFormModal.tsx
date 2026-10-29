import { Alert, App, Form, Input, Modal } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import {
  useTenantsControllerCreate,
  useTenantsControllerUpdate,
  type Tenant,
  type CreateTenantDto,
  type UpdateTenantDto,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../lib/http';

type TenantFormValues = {
  name: string;
  phone: string;
  idNumber?: string;
  note?: string;
};

/** 租客新建、编辑与补录共用表单；由调用方按打开状态挂载。 */
export function TenantFormModal({
  tenant: editing,
  onClose,
  onSaved,
  onCreated,
}: {
  tenant?: Tenant | null;
  onClose: () => void;
  onSaved?: () => void;
  /** 新建租客成功回调，回传新租客供调用方自动选中 */
  onCreated?: (tenant: Tenant) => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<TenantFormValues>();
  const initialValues = editing
    ? {
        name:
          editing.isPlaceholder && editing.name.startsWith('待补录-')
            ? ''
            : editing.name,
        phone:
          editing.isPlaceholder && /^1990000\d{4}$/.test(editing.phone)
            ? ''
            : editing.phone,
        idNumber: editing.idNumber ?? undefined,
        note: editing.note ?? undefined,
      }
    : {};
  const handleSaved = () => {
    message.success(
      editing?.isPlaceholder
        ? '租客信息已补录'
        : editing
          ? '租客更新成功'
          : '租客创建成功',
    );
    void queryClient.invalidateQueries();
    onSaved?.();
    onClose();
  };
  const createMutation = useTenantsControllerCreate({
    mutation: {
      onSuccess: (resp) => {
        if (resp.status === 201) {
          onCreated?.(resp.data);
        }
        handleSaved();
      },
      onError: showError,
    },
  });
  const updateMutation = useTenantsControllerUpdate({
    mutation: { onSuccess: handleSaved, onError: showError },
  });
  /** 校验并保存当前租客，补录沿用原档案 ID。 */
  const handleSubmit = (fields: TenantFormValues) => {
    const values = {
      ...fields,
      name: fields.name.trim(),
      phone: fields.phone.trim(),
    };
    if (editing) {
      const dto: UpdateTenantDto = { ...values };
      updateMutation.mutate({ id: editing.id, data: dto });
    } else {
      const dto: CreateTenantDto = { ...values };
      createMutation.mutate({ data: dto });
    }
  };

  return (
    <Modal
      title={
        editing?.isPlaceholder
          ? '补录租客信息'
          : editing
            ? '编辑租客'
            : '新建租客'
      }
      open
      onOk={() => form.submit()}
      onCancel={onClose}
      okText="保存"
      cancelText="取消"
      confirmLoading={createMutation.isPending || updateMutation.isPending}
      destroyOnHidden
    >
      {editing?.isPlaceholder && (
        <Alert
          type="info"
          showIcon
          title={editing.name}
          description="请补充真实姓名和手机号。保存后将更新原租客档案，关联租约和账单保持关联。"
          style={{ marginBottom: 16 }}
        />
      )}
      <Form
        form={form}
        layout="vertical"
        preserve={false}
        onFinish={handleSubmit}
        initialValues={initialValues}
      >
        <Form.Item
          name="name"
          label="姓名"
          rules={[
            { required: true, whitespace: true, message: '请输入姓名' },
            { pattern: /^(?!\s*待补录-)/, message: '请输入真实租客姓名' },
          ]}
        >
          <Input placeholder="请输入租客姓名" />
        </Form.Item>
        <Form.Item
          name="phone"
          label="电话"
          rules={[
            { required: true, message: '请输入电话' },
            { pattern: /^1\d{10}$/, message: '请输入 11 位手机号' },
          ]}
        >
          <Input placeholder="请输入手机号" maxLength={11} />
        </Form.Item>
        <Form.Item name="idNumber" label="身份证号">
          <Input placeholder="选填" />
        </Form.Item>
        <Form.Item name="note" label="备注">
          <Input.TextArea rows={2} placeholder="选填" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
