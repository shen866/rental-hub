import { clsx } from 'clsx';
const eye = clsx(
  'tw:absolute tw:top-[32%]',
  'tw:w-[10%] tw:h-[31%]',
  'tw:bg-machine-face tw:shadow-machine-eye tw:[border-radius:60%/27%]',
  'tw:motion-safe:animate-blink',
);
const cheek = clsx(
  'tw:absolute tw:top-[63%]',
  'tw:w-[14%] tw:h-[8%]',
  'tw:[border-radius:50%] tw:bg-machine-cheek tw:blur-machine-cheek',
);
export function AssistantMachine() {
  return (
    <div
      aria-hidden="true"
      className={clsx(
        'tw:absolute tw:aspect-[1.12] tw:left-1/2 tw:top-[49%] tw:-translate-1/2',
        'tw:w-(--machine-size)',
        'tw:perspective-machine',
        'tw:assistant-flat:hidden',
      )}
    >
      <div
        className={clsx(
          'tw:absolute tw:left-0 tw:bottom-[-15%]',
          'tw:w-full tw:h-[12%]',
          'tw:bg-machine-shade tw:blur-machine-shade tw:[border-radius:50%]',
        )}
      />
      <div
        className={clsx(
          'tw:absolute tw:bottom-[-10%] tw:left-[13%]',
          'tw:w-[74%] tw:h-[24%]',
          'tw:[border-radius:13%/32%] tw:bg-machine-foot tw:shadow-machine-foot',
        )}
      />
      <div className="tw:absolute tw:inset-0 tw:[border-radius:12%/14%] tw:bg-machine-shell tw:shadow-machine-shell">
        <div
          className={clsx(
            'tw:absolute tw:overflow-hidden tw:isolate',
            'tw:[inset:7%_7%_21%] tw:[border-radius:10%/13%] tw:bg-machine-glass',
            'tw:shadow-machine-glass',
          )}
        >
          <div className="tw:absolute tw:inset-0 tw:drop-shadow-machine-face">
            <div className={clsx(eye, 'tw:left-[28%]')} />
            <div className={clsx(eye, 'tw:left-[62%]')} />
            <div className={clsx(cheek, 'tw:left-[16%]')} />
            <div className={clsx(cheek, 'tw:left-[70%]')} />
            <svg
              className="tw:absolute tw:w-[17%] tw:left-[41.5%] tw:top-[60%] tw:text-machine-face"
              viewBox="0 0 50 27"
            >
              <path
                d="M6 6Q25 31 44 6"
                fill="none"
                stroke="currentColor"
                strokeWidth="7"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>
        <div
          className={clsx(
            'tw:absolute tw:bottom-[8%] tw:left-[10%] tw:aspect-square',
            'tw:h-[3%]',
            'tw:rounded-full tw:bg-machine-led tw:shadow-machine-led',
          )}
        />
        <span
          className={clsx(
            'tw:absolute tw:left-[16%] tw:bottom-[7%]',
            'tw:font-semibold tw:text-[length:calc(var(--machine-size)*0.035)] tw:leading-[1.3]',
            'tw:tracking-machine-label tw:text-machine-label',
            'tw:[font-family:monospace]',
          )}
        >
          XIAOQI
        </span>
        <div className="tw:absolute tw:bottom-[6.5%] tw:right-[9%] tw:w-[24%] tw:h-[6%] tw:flex tw:gap-[6%]">
          {Array.from({ length: 10 }, (_, index) => (
            <i key={index} className="tw:w-[4%] tw:bg-machine-vent" />
          ))}
        </div>
      </div>
    </div>
  );
}
