import { useRef } from 'react';
import { amountRule } from '../../lib/amount-rule';
import type { PopupTransition } from '../../hooks/usePopupTarget';
import ResponsivePopup from '../../components/ResponsivePopup/ResponsivePopup';
import { RightOutline } from 'antd-mobile-icons';
import { InfiniteScroll, Input, TextArea, Button, Form } from 'antd-mobile';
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

export type BookingCollectionDraft = Omit<CreateBookingDto, 'depositMethod'> & {
  roomLabel?: string;
};

type BookingFormValues = Omit<
  BookingCollectionDraft,
  'requestId' | 'roomId' | 'depositAmount'
> & {
  roomId: string[];
  depositAmount: string;
};

/** 填写预订资料，在登记收款页确认定金到账后创建预订。 */
export default function BookingFormPopup({
  draft,
  transition,
  onClose,
  onSubmit,
}: {
  draft?: BookingCollectionDraft;
  transition: PopupTransition;
  onClose: () => void;
  onSubmit: (data: BookingCollectionDraft) => void;
}) {
  const requestId = useRef(draft?.requestId ?? crypto.randomUUID());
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
    const room = rooms.data?.data.items.find(
      ({ id }) => id === values.roomId[0],
    );
    onSubmit({
      ...values,
      roomLabel: room
        ? `${room.apartmentName} · ${room.roomNo}`
        : draft?.roomId === values.roomId[0]
          ? draft.roomLabel
          : undefined,
      requestId: requestId.current,
      roomId: values.roomId[0],
      depositAmount: Number(values.depositAmount),
    });
  }
  return (
    <ResponsivePopup
      {...transition}
      formLayout
      label="新增预订"
      onClose={onClose}
    >
      <SheetForm
        form={form}
        initialValues={
          draft && {
            ...draft,
            roomId: [draft.roomId],
            depositAmount: String(draft.depositAmount),
          }
        }
        onFinish={submit}
        submitAction={
          <Button size="small" color="primary" type="submit">
            <RightOutline aria-hidden="true" />
            前往登记收款
          </Button>
        }
      >
        <div className="form-field-pair">
          <Form.Item
            name="contactName"
            label="联系人"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input className="field-input" maxLength={100} />
          </Form.Item>
          <Form.Item
            name="phone"
            label="手机号"
            rules={[
              { required: true, message: '请输入手机号' },
              { pattern: /^1\d{10}$/, message: '请输入有效的手机号' },
            ]}
          >
            <Input className="field-input" type="tel" maxLength={11} />
          </Form.Item>
        </div>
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
            selectedOption={
              draft?.roomLabel
                ? { value: draft.roomId, label: draft.roomLabel }
                : undefined
            }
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
        <div className="form-field-pair">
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
            label="应收定金（元）"
            rules={[{ required: true }, amountRule(0.01, 9999999999.99)]}
          >
            <Input className="field-input" inputMode="decimal" />
          </Form.Item>
        </div>
        <Form.Item name="note" label="备注">
          <TextArea
            showCount
            className="field-textarea"
            rows={3}
            maxLength={500}
          />
        </Form.Item>
      </SheetForm>
    </ResponsivePopup>
  );
}
