import { bindAccount } from '@rental-hub/api-client';
import { clearAccountState } from '@rental-hub/frontend/session';

export function bindClientAccount(token: string | null) {
  bindAccount(token, () => {
    clearAccountState();
    location.replace(import.meta.env.BASE_URL + 'login');
  });
}
