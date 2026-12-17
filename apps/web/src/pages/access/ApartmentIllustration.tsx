/** 楼宇插图统一表示公寓，角色和运营职责由独立标记展示。 */
export default function ApartmentIllustration() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 56 56"
      className="size-13 shrink-0 rounded-ui-card bg-page text-muted"
      fill="currentColor"
    >
      <circle cx="41" cy="13" r="6" opacity=".26" />
      <path d="M0 39h5V28h9v7h24V24h10v8h8v24H0Z" opacity=".1" />
      <path d="M12 48V14L27 10V48Z" opacity=".85" />
      <path d="M27 10l8 4V48h-8Z" opacity=".45" />
      <path d="M24 48V25l13-3v26Z" fill="var(--surface)" />
      <path d="M37 22l7 4v22h-7Z" opacity=".65" />
      <path
        d="M27 29l7-1m-7 6 7-1m-7 6 7-1"
        stroke="currentColor"
        strokeWidth="2.5"
      />
      <path d="M29 48v-6h5v6Z" />
      <path
        d="M16 20v23m5-24v23"
        stroke="var(--surface)"
        strokeWidth="2.5"
        strokeDasharray="3 3"
      />
      <path
        d="M5 48h46M9 48v-8m38 8v-9"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.5"
      />
      <ellipse cx="9" cy="39" rx="4" ry="6" />
      <ellipse cx="47" cy="39" rx="4" ry="7" />
    </svg>
  );
}
