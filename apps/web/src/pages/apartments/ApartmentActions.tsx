import { EditOutlined } from '@ant-design/icons';
import {
  App,
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Space,
  Tooltip,
} from 'antd';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useApartmentsControllerDeliver,
  useApartmentsControllerRemove,
  useApartmentsControllerUpdate,
  useApartmentsControllerUpdateOperationStatus,
} from '@rental-hub/api-client';
import type { Apartment } from '@rental-hub/api-client';
import { ConfirmButton } from '../../components';
import { useErrorMessage } from '../../lib/http';

interface ApartmentEditForm {
  name: string;
  address: string;
  floors?: number;
}

/**
 * 公寓详情页头操作区：交付 / 装修恢复 / 编辑 / 删除，按公寓状态显隐。
 * 编辑与删除原先位于列表操作列，现统一收口到详情页。
 */
export default function ApartmentActions({
  apartment,
  onDeleted,
}: {
  apartment: Apartment;
  /** 删除成功后回调（宿主通常跳回公寓列表） */
  onDeleted: () => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<ApartmentEditForm>();
  const [editOpen, setEditOpen] = useState(false);

  // 前缀匹配同时刷新公寓列表与详情查询
  const refreshApartment = () => {
    void queryClient.invalidateQueries({
      queryKey: ['/api/v1/staff/apartments'],
    });
  };

  const updateMutation = useApartmentsControllerUpdate({
    mutation: {
      onSuccess: () => {
        message.success('保存成功');
        setEditOpen(false);
        form.resetFields();
        refreshApartment();
      },
      onError: showError,
    },
  });

  const removeMutation = useApartmentsControllerRemove({
    mutation: {
      onSuccess: () => {
        message.success('删除成功');
        onDeleted();
      },
      onError: showError,
    },
  });

  const deliverMutation = useApartmentsControllerDeliver({
    mutation: {
      onSuccess: () => {
        message.success('操作成功');
        refreshApartment();
      },
      onError: showError,
    },
  });

  const operationStatusMutation = useApartmentsControllerUpdateOperationStatus({
    mutation: {
      onSuccess: () => {
        message.success('操作成功');
        refreshApartment();
      },
      onError: showError,
    },
  });

  /** 交付操作：仅待交付/交付逾期的公寓可确认交付 */
  const canDeliver =
    apartment.status === 'PENDING_DELIVERY' ||
    apartment.status === 'DELIVERY_OVERDUE';
  /** 装修/恢复操作：仅已交付的公寓可切换装修状态 */
  const canToggleRenovation = apartment.status === 'DELIVERED';
  const isRenovating = apartment.operationStatus === 'RENOVATING';

  const openEdit = () => {
    form.setFieldsValue({
      name: apartment.name,
      address: apartment.address,
      floors: apartment.floors ?? undefined,
    });
    setEditOpen(true);
  };

  const onEditSubmit = (values: ApartmentEditForm) => {
    updateMutation.mutate({ id: apartment.id, data: values });
  };

  return (
    <>
      <Space>
        {canDeliver && (
          <Tooltip title="房东把房子交给你之后点这里">
            <ConfirmButton
              variant="link"
              title="确认房东已交房？"
              description="确认后公寓进入已交付状态，可以开始出租"
              onConfirm={() => deliverMutation.mutate({ id: apartment.id })}
            >
              交付
            </ConfirmButton>
          </Tooltip>
        )}
        {canToggleRenovation && (
          <Tooltip
            title={isRenovating ? '装修完成，恢复出租' : '房子装修期间暂停出租'}
          >
            <ConfirmButton
              variant="link"
              title={isRenovating ? '恢复经营？' : '标记为装修中？'}
              description={
                isRenovating
                  ? '装修完成，公寓恢复出租'
                  : '装修期间该公寓暂停出租，装修完点「恢复」即可'
              }
              onConfirm={() =>
                operationStatusMutation.mutate({
                  id: apartment.id,
                  data: {
                    operationStatus: isRenovating ? 'NORMAL' : 'RENOVATING',
                  },
                })
              }
            >
              {isRenovating ? '恢复' : '装修'}
            </ConfirmButton>
          </Tooltip>
        )}
        <Button
          type="link"
          size="small"
          icon={<EditOutlined />}
          onClick={openEdit}
        >
          编辑
        </Button>
        <ConfirmButton
          variant="link"
          danger
          title="确认删除该公寓？"
          description="删除后不可恢复"
          okText="删除"
          onConfirm={() => removeMutation.mutate({ id: apartment.id })}
        >
          删除
        </ConfirmButton>
      </Space>

      <Modal
        title="编辑公寓"
        open={editOpen}
        onCancel={() => {
          setEditOpen(false);
          form.resetFields();
        }}
        onOk={() => form.submit()}
        confirmLoading={updateMutation.isPending}
        destroyOnHidden
        okText="保存"
        cancelText="取消"
      >
        <Form<ApartmentEditForm>
          form={form}
          layout="vertical"
          preserve={false}
          onFinish={onEditSubmit}
        >
          <Form.Item
            name="name"
            label="名称"
            rules={[{ required: true, message: '请输入公寓名称' }]}
          >
            <Input placeholder="请输入公寓名称" />
          </Form.Item>
          <Form.Item
            name="address"
            label="地址"
            rules={[{ required: true, message: '请输入地址' }]}
          >
            <Input placeholder="请输入公寓地址" />
          </Form.Item>
          <Form.Item name="floors" label="楼层数">
            <InputNumber
              min={1}
              precision={0}
              style={{ width: '100%' }}
              placeholder="可选"
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
