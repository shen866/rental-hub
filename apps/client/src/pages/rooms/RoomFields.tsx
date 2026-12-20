import {
  AmountInput,
  DecimalInput,
  TextInput,
} from '../../components/ui/Inputs';
import { FieldPair } from '../../components/ui/Layout';
import type { Room } from '@rental-hub/api-client';

/** 建房和编辑使用同样的户型、面积与配套字段，空值不解释为零。 */
export default function RoomFields({ room }: { room?: Room }) {
  return (
    <>
      <FieldPair>
        <label>
          面积（㎡）
          <DecimalInput
            type="number"
            name="area"
            step="0.01"
            min="0.01"
            max="99999999.99"
            defaultValue={room?.area ?? ''}
          />
        </label>
        <label>
          目标月租（元）
          <AmountInput
            type="number"
            name="targetRent"
            step="0.01"
            min="0"
            max="9999999999.99"
            defaultValue={room?.targetRent ?? ''}
          />
        </label>
      </FieldPair>
      <div className="roomCounts">
        {(['bedroomCount', 'livingRoomCount', 'bathroomCount'] as const).map(
          (key, i) => (
            <label key={key}>
              {['室', '厅', '卫'][i]}
              <TextInput
                type="number"
                name={key}
                min="0"
                max="2147483647"
                defaultValue={room?.[key] ?? ''}
              />
            </label>
          ),
        )}
      </div>
      <label>
        家具家电
        <TextInput
          name="furnishings"
          defaultValue={room?.furnishings?.join('、')}
          placeholder="空调、冰箱、洗衣机"
        />
      </label>
    </>
  );
}
