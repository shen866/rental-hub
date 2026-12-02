/** 原约和后续固定期的最晚承诺日，用于退租责任预览。 */
export function leaseLiabilityEndDate(lease: {
  endDate?: string | null;
  originalEndDate?: string | null;
  signedEndDate?: string | null;
}) {
  return [lease.endDate, lease.originalEndDate, lease.signedEndDate]
    .filter((date): date is string => date != null)
    .map((date) => date.slice(0, 10))
    .sort()
    .at(-1);
}
