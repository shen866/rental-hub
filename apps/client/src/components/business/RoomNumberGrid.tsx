import { Button } from '../ui/Controls';

export function RoomNumberGrid({
  floor,
  numbers,
  existing,
  selected,
  onChange,
}: {
  floor: number;
  numbers: string[];
  existing: string[];
  selected: string[];
  onChange: (numbers: string[]) => void;
}) {
  const allowed = [...new Set(numbers)].filter((n) => !existing.includes(n));
  return (
    <section className="card pad">
      <h3>
        {floor} 层 · 待新增 {allowed.filter((n) => selected.includes(n)).length}{' '}
        间
      </h3>
      <div className="roomChoices">
        {[...new Set([...existing, ...numbers])]
          .toSorted((a, b) => a.localeCompare(b, 'zh', { numeric: true }))
          .map((n) => (
            <Button
              key={n}
              disabled={existing.includes(n)}
              variant="soft"
              aria-pressed={!existing.includes(n) && selected.includes(n)}
              onClick={() =>
                onChange(
                  allowed.filter((v) =>
                    v === n ? !selected.includes(v) : selected.includes(v),
                  ),
                )
              }
            >
              {n}
              {existing.includes(n) && ' · 已有'}
            </Button>
          ))}
      </div>
    </section>
  );
}
