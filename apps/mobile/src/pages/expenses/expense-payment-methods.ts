import { paymentMethodLabels } from '../../lib/labels';

export const expensePaymentMethods = Object.entries(paymentMethodLabels)
  .filter(([value]) => value !== 'DEPOSIT_DEDUCT')
  .map(([value, label]) => ({ value, label }));
