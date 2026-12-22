import { Picker, type PickerProps } from '../../components/business';
/** 签约、预订和换房按楼层查找房间，换房不显示缺失的参考价。 */
export function RentalPicker({
  onSelect,
  ...props
}: Pick<
  PickerProps<import('./viewing').Candidate>,
  'items' | 'selected' | 'disabled' | 'singleApartment' | 'initialQuery'
> & { onSelect: (ids: string[]) => void }) {
  return (
    <Picker
      {...props}
      filterFloors
      onSelect={(id) => onSelect([id])}
      detail={(r) =>
        (!props.singleApartment || r.rent != null) && (
          <small className="tw:text-micro">
            {!r.rent ? '待定价' : '¥' + r.rent.toLocaleString('en-US')}
          </small>
        )
      }
    />
  );
}
