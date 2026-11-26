import { App, Button, Form, Input, InputNumber, Modal, Select } from 'antd';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useMasterLeasesControllerTerminate,
  type TerminateMasterLeaseDto,
} from '@rental-hub/api-client';
import { enumOptions, PAYMENT_METHOD } from '../../constants/enums';
import { useErrorMessage } from '../../lib/http';

/** 房源腾空后记录验收、押金扣款和实际付款，提交普通退房。 */
export default function ReturnApartmentButton({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm<TerminateMasterLeaseDto>();
  const cache = useQueryClient();
  const { message } = App.useApp();
  const mutation = useMasterLeasesControllerTerminate({
    mutation: {
      onError: useErrorMessage(),
      onSuccess: async () => {
        setOpen(false);
        message.success('已办理退房');
        await cache.invalidateQueries();
      },
    },
  });
  return (
    <>
      <Button onClick={() => setOpen(true)}>普通退房</Button>
      <Modal
        title="向业主退房"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => form.submit()}
        okText="确认退房"
        confirmLoading={mutation.isPending}
        destroyOnHidden
      >
        <p>请核对房源已腾空及实际收付款。确认后将终止拿房合同。</p>
        <Form<TerminateMasterLeaseDto>
          form={form}
          preserve={false}
          layout="vertical"
          onFinish={(data) => mutation.mutate({ id, data })}
        >
          <Form.Item name="inspectionNote" label="验收说明">
            <Input.TextArea />
          </Form.Item>
          <Form.Item name="damageDeduction" label="损坏扣款（元）">
            <InputNumber min={0} precision={2} />
          </Form.Item>
          <Form.Item
            name="recoverMethod"
            label="押金回收方式"
            initialValue="BANK_TRANSFER"
          >
            <Select options={enumOptions(PAYMENT_METHOD)} />
          </Form.Item>
          <Form.Item name="paymentAmount" label="现场付款金额（元）">
            <InputNumber min={0.01} precision={2} />
          </Form.Item>
          <Form.Item
            name="paymentMethod"
            label="付款方式"
            initialValue="BANK_TRANSFER"
          >
            <Select options={enumOptions(PAYMENT_METHOD)} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
