import { paymentMethodLabels } from '../../lib/labels';

export const expensePaymentMethods = Object.entries(paymentMethodLabels).map(
  ([value, label]) => ({ value, label }),
);
