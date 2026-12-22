import {
  roomStatusLabels as labels,
  type Tone,
  RoomStatusTag,
} from '../../components/business';

export function RoomLegend({ tones }: { tones?: ReadonlySet<Tone> }) {
  return (
    <div className="tw:flex tw:flex-wrap tw:gap-y-xs tw:gap-x-2.5 tw:text-caption tw:mt-1.5">
      {Object.entries(labels)
        .filter(([tone]) => !tones || tones.has(tone as Tone))
        .map(([tone, label]) => (
          <RoomStatusTag key={tone} tone={tone as Tone}>
            {label}
          </RoomStatusTag>
        ))}
    </div>
  );
}
