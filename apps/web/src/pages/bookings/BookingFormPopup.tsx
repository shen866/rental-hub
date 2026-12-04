import { useRef } from 'react';
import { amountRule } from '../../lib/amount-rule';
import { paymentMethodLabels } from '../../lib/labels';
import type { PopupTransition } from '../../hooks/usePopupTarget';
import ResponsivePopup from '../../components/ResponsivePopup/ResponsivePopup';
import { CheckOutline } from 'antd-mobile-icons';
import {
  InfiniteScroll,
  Input,
  Selector,
  TextArea,
  Button,
  Form,
} from 'antd-mobile';
import {
  roomsControllerListOptions,
  getRoomsControllerListOptionsQueryKey,
  type CreateBookingDto,
} from '@rental-hub/api-client';
import { businessToday } from '../../lib/format';
import DateField from '../../components/DateField';
import RoomPicker from '../rooms/RoomPicker';
import useCardList from '../../hooks/useCardList';
import SheetForm from '../../components/SheetForm';
import fieldStyles from '../../styles/fields.module.css';

type BookingFormValues = Omit<
  CreateBookingDto,
  'requestId' | 'roomId' | 'depositAmount' | 'depositMethod'
> & {
  roomId: string[];
  depositAmount: string;
  depositMethod: CreateBookingDto['depositMethod'][];
};

/** 确认定金实收后登记预订，同一次提交重试复用收款编号。 */
export default function BookingFormPopup({
  pending,
  transition,
  onClose,
  onSubmit,
}: {
  pending: boolean;
  transition: PopupTransition;
  onClose: () => void;
  onSubmit: (data: CreateBookingDto) => void;
}) {
  const requestId = useRef(crypto.randomUUID());
  const [form] = Form.useForm();
  const checkInDate = Form.useWatch<string>('checkInDate', form);
  const rooms = useCardList(
    roomsControllerListOptions,
    getRoomsControllerListOptionsQueryKey,
    {
      pageSize: 100,
      status: 'VACANT',
      availableFrom: checkInDate || businessToday(),
    },
  );
  function submit(values: BookingFormValues) {
    onSubmit({
      ...values,
      requestId: requestId.current,
      roomId: values.roomId[0],
      depositAmount: Number(values.depositAmount),
      depositMethod: values.depositMethod[0],
    });
  }
  return (
    <ResponsivePopup
      {...transition}
      formLayout
      label="新增预订"
      onClose={pending ? undefined : onClose}
    >
      <SheetForm
        form={form}
        onFinish={submit}
        submitAction={
          <Button
            size="small"
            color="primary"
            type="submit"
            loading={pending}
            disabled={pending}
          >
            <CheckOutline aria-hidden="true" />
            确认已收定金并预订
          </Button>
        }
      >
        <Form.Item
          name="contactName"
          label="联系人"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input className={fieldStyles.fieldInput} maxLength={100} />
        </Form.Item>
        <Form.Item
          name="phone"
          label="手机号"
          rules={[
            { required: true, message: '请输入手机号' },
            { pattern: /^1\d{10}$/, message: '请输入有效的手机号' },
          ]}
        >
          <Input className={fieldStyles.fieldInput} type="tel" maxLength={11} />
        </Form.Item>
        <Form.Item
          name="roomId"
          label="房间"
          rules={[
            { required: true, type: 'array', min: 1, message: '请选择房间' },
          ]}
        >
          <RoomPicker
            title="房间"
            rooms={rooms.data?.data.items ?? []}
            loading={rooms.isLoading}
            error={rooms.error}
            onRetry={() => void rooms.refetch()}
            listFooter={
              rooms.hasNextPage && (
                <InfiniteScroll
                  hasMore={rooms.hasNextPage}
                  loadMore={rooms.loadMore}
                />
              )
            }
          />
        </Form.Item>
        <Form.Item
          name="checkInDate"
          label="入住日期"
          rules={[
            { required: true, message: '请选择入住日期' },
            {
              validator: (_, value: string) =>
                !value || value >= businessToday()
                  ? Promise.resolve()
                  : Promise.reject(new Error('入住日期不能早于今天')),
            },
          ]}
        >
          <DateField placeholder="请选择入住日期" minDate={businessToday()} />
        </Form.Item>
        <Form.Item
          name="depositAmount"
          label="实收定金（元）"
          rules={[{ required: true }, amountRule(0.01, 9999999999.99)]}
        >
          <Input className={fieldStyles.fieldInput} inputMode="decimal" />
        </Form.Item>
        <Form.Item
          name="depositMethod"
          label="收款方式"
          rules={[{ required: true, type: 'array', min: 1 }]}
          help="收款后保留房间至入住日结束。签约时定金转为租约付款，到期未签约不退定金。"
        >
          <Selector
            options={Object.entries(paymentMethodLabels).map(
              ([value, label]) => ({ value, label }),
            )}
          />
        </Form.Item>
        <Form.Item name="note" label="备注">
          <TextArea
            showCount
            className={fieldStyles.fieldTextarea}
            rows={3}
            maxLength={500}
          />
        </Form.Item>
      </SheetForm>
    </ResponsivePopup>
  );
}
