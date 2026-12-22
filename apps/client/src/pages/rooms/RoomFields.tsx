import type { Room } from '@rental-hub/api-client';
import { TextInput, Grid } from '../../components/ui';

/** 建房和编辑使用同样的户型、面积与配套字段，空值不解释为零。 */
export default function RoomFields({ room }: { room?: Room }) {
  return (
    <>
      <Grid columns={2}>
        <TextInput
          decimal
          label="面积（㎡）"
          name="area"
          min="0.01"
          max="99999999.99"
          defaultValue={room?.area ?? ''}
        />
        <TextInput
          decimal
          label="目标月租（元）"
          name="targetRent"
          min="0"
          max="9999999999.99"
          defaultValue={room?.targetRent ?? ''}
        />
      </Grid>
      <div className="tw:grid tw:grid-cols-3 tw:gap-sm">
        {(['bedroomCount', 'livingRoomCount', 'bathroomCount'] as const).map(
          (key, i) => (
            <TextInput
              key={key}
              label={['室', '厅', '卫'][i]}
              type="number"
              name={key}
              min="0"
              max="2147483647"
              defaultValue={room?.[key] ?? ''}
            />
          ),
        )}
      </div>
      <TextInput
        label="家具家电"
        name="furnishings"
        defaultValue={room?.furnishings?.join('、')}
        placeholder="空调、冰箱、洗衣机"
      />
    </>
  );
}
