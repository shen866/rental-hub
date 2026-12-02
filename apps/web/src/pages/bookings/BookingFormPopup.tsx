import { CheckOutline } from 'antd-mobile-icons';
import {
  InfiniteScroll,
  Input,
  TextArea,
  Button,
  Form,
  Popup,
} from 'antd-mobile';
import {
  roomsControllerListOptions,
  getRoomsControllerListOptionsQueryKey,
  type CreateBookingDto,
} from '@rental-hub/api-client';
import { businessToday } from '../../lib/format';
import DateField from '../../components/DateField';
import EntityPicker from '../../components/EntityPicker';
import useCardList from '../../hooks/useCardList';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import fieldStyles from '../../styles/fields.module.css';
import popupStyles from '../../styles/popup.module.css';

/** 录入预订联系人和意向信息。 */
export default function BookingFormPopup({
  pending,
  onClose,
  onSubmit,
}: {
  pending: boolean;
  onClose: () => void;
  onSubmit: (data: CreateBookingDto) => void;
}) {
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
  const options = (rooms.data?.data.items ?? []).map((room) => ({
    value: room.id,
    label: `${room.apartmentName} · ${room.roomNo}`,
  }));
  function submit(
    values: Omit<CreateBookingDto, 'roomId'> & { roomId: string[] },
  ) {
    onSubmit({
      ...values,
      roomId: values.roomId[0],
    });
  }
  return (
    <Popup
      visible
      onMaskClick={pending ? undefined : onClose}
      onClose={pending ? undefined : onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
    >
      <SheetFormLayout title="新增预订" onClose={pending ? undefined : onClose}>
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
              保存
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
            <Input
              className={fieldStyles.fieldInput}
              type="tel"
              maxLength={11}
            />
          </Form.Item>
          <Form.Item
            name="roomId"
            label="房间"
            rules={[
              { required: true, type: 'array', min: 1, message: '请选择房间' },
            ]}
          >
            <EntityPicker
              title="房间"
              options={options}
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
          <Form.Item name="note" label="备注">
            <TextArea
              className={fieldStyles.fieldTextarea}
              rows={3}
              maxLength={500}
              placeholder="选填"
            />
          </Form.Item>
        </SheetForm>
      </SheetFormLayout>
    </Popup>
  );
}
