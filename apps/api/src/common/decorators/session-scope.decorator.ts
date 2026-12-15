import { SetMetadata } from '@nestjs/common';
export type Scope =
  | 'legacy'
  | 'business'
  | 'account'
  | 'platform'
  | 'apartment'
  | 'profile'
  | 'model';
export const SESSION_SCOPE = 'sessionScope';
export const SessionScope = (scope: Scope) => SetMetadata(SESSION_SCOPE, scope);
