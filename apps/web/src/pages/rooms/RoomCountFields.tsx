import { roomCountFields, type RoomCountField } from '@rental-hub/api-client';
import Selector from '../../components/Selector';
import Form from '../../components/Form';

type RoomCountInput = number[] | string;

export type RoomCountInputs = Partial<Record<RoomCountField, RoomCountInput>>;

const MAX_SELECTABLE_ROOM_COUNT = 7;
const roomCountOptions = [
  { label: '未设置', value: '' },
  ...Array.from({ length: MAX_SELECTABLE_ROOM_COUNT + 1 }, (_, value) => ({
    label: String(value),
    value: String(value),
  })),
];

function toSelection(count: number | null | undefined) {
  return count == null ? [] : [count];
}

/** 兼容热更新前打开的表单仍保留输入框中的字符串。 */
function readRoomCount(value: RoomCountInput | undefined) {
  if (Array.isArray(value)) return value[0] ?? null;
  return value && /^\d+$/.test(value) ? Number(value) : null;
}

function getSelectionProps(value: RoomCountInput | undefined) {
  const count = readRoomCount(value);
  return { value: [count == null ? '' : String(count)] };
}

export function getRoomCountInputs(
  room: Partial<Record<RoomCountField, number | null>>,
) {
  return {
    bedroomCount: toSelection(room.bedroomCount),
    livingRoomCount: toSelection(room.livingRoomCount),
    bathroomCount: toSelection(room.bathroomCount),
  };
}

export function toRoomCounts(values: RoomCountInputs) {
  return {
    bedroomCount: readRoomCount(values.bedroomCount),
    livingRoomCount: readRoomCount(values.livingRoomCount),
    bathroomCount: readRoomCount(values.bathroomCount),
  };
}

/** 在房间表单中登记三个可单独清空的数量选项组。 */
export default function RoomCountFields({ disabled }: { disabled: boolean }) {
  return roomCountFields.map(({ name, label }) => (
    <Form.Item
      key={name}
      name={name}
      label={label}
      getValueProps={getSelectionProps}
      getValueFromEvent={([value]: string[]) => (value ? [Number(value)] : [])}
    >
      <Selector
        className="field-selector"
        columns={5}
        options={roomCountOptions}
        disabled={disabled}
      />
    </Form.Item>
  ));
}
