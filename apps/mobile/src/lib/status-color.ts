import { statusTone } from '@rental-hub/api-client';

const colors = {
  success: 'color-mix(in srgb, var(--adm-color-success) 57%, black)',
  processing: 'color-mix(in srgb, var(--adm-color-primary) 73%, black)',
  warning:
    'light-dark(color-mix(in srgb, var(--adm-color-warning) 49%, black), var(--adm-color-warning))',
  error: 'color-mix(in srgb, var(--adm-color-danger) 70%, black)',
  default: 'color-mix(in srgb, var(--adm-color-weak) 68%, black)',
} as const;

export function mobileStatusColor(status: string) {
  return colors[statusTone(status)];
}
