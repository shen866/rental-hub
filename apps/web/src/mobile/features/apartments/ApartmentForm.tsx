import { Button, Form, Input, Toast } from 'antd-mobile';
import { useApartmentsControllerCreate } from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { errorMessage } from '../../lib/format';
import { integerRule, required } from '../../lib/validation';
import { PERMISSIONS, usePermission } from '../../auth/permissions';

type ApartmentDraft = { name: string; address: string; floors: number };
const initialDraft: ApartmentDraft = { name: '', address: '', floors: 1 };

/** 新增公寓同时支持底部弹层和独立页面，提交字段与后端契约保持一致。 */
export default function ApartmentForm({
  open,
  presentation = 'sheet',
  onClose,
  onSaved,
}: {
  open: boolean;
  presentation?: 'sheet' | 'page';
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<ApartmentDraft>();
  const create = useApartmentsControllerCreate({
    mutation: {
      onSuccess() {
        Toast.show('公寓已创建');
        form.resetFields();
        onSaved();
        if (presentation === 'sheet') onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const can = usePermission();
  if (!can(PERMISSIONS.apartmentManage)) return null;

  const content = (
    <Form
      form={form}
      className={presentation === 'page' ? 'page-form' : undefined}
      layout={presentation === 'page' ? 'horizontal' : 'vertical'}
      initialValues={initialDraft}
      onFinish={(draft: ApartmentDraft) =>
        create.mutate({
          data: {
            name: draft.name.trim(),
            address: draft.address.trim(),
            floors: draft.floors,
          },
        })
      }
    >
      <section className="form-section">
        <h2>基本信息</h2>
        <Form.Item
          name="name"
          label="公寓名称"
          rules={[required('请输入公寓名称')]}
        >
          <Input placeholder="请输入公寓名称" maxLength={100} />
        </Form.Item>
        <Form.Item
          name="address"
          label="详细地址"
          rules={[required('请输入详细地址')]}
        >
          <Input placeholder="街道、门牌号" maxLength={200} />
        </Form.Item>
      </section>
      <section className="form-section">
        <h2>楼栋信息</h2>
        <Form.Item
          name="floors"
          label="楼层数量"
          rules={[required('请输入楼层数量'), integerRule]}
        >
          <NumberInput min={1} digits={0} ariaLabel="楼层数量" />
        </Form.Item>
        <p className="form-section-note">
          保存后可在公寓详情中批量添加房间并完善房号、户型与费用。
        </p>
      </section>
    </Form>
  );

  if (presentation === 'page') {
    return (
      <div className="page standalone-form-page">
        <div className="standalone-form-content">{content}</div>
        <footer className="bottom-action">
          <Button
            block
            color="primary"
            size="large"
            loading={create.isPending}
            onClick={() => form.submit()}
          >
            保存公寓
          </Button>
        </footer>
      </div>
    );
  }
  return (
    <FormSheet
      open={open}
      form={form}
      title="录入基础资料"
      subtitle="新增公寓"
      submitText="创建公寓"
      loading={create.isPending}
      onClose={onClose}
    >
      {content}
    </FormSheet>
  );
}
