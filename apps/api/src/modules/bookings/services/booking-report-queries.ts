export const bookingFlowsSql = `
 SELECT b.id,'booking',b.id,v.at,v.amount,v.kind,b."depositMethod"::text,concat_ws(' · ',b."roomLabel",b."contactName"),NULL,NULL::uuid
 FROM bookings b CROSS JOIN LATERAL (VALUES (b."depositPaidAt",b."depositAmount",'预订定金'),(b."refundedAt",-b."depositAmount",'退还定金')) v(at,amount,kind)
 WHERE b."paymentId" IS NULL AND b."depositPaidAt" IS NOT NULL`;

export const bookingReceiptsSql = `  SELECT b."roomId", b."depositPaidAt", b."depositAmount",b.id,NULL::uuid,'booking' FROM bookings b
  WHERE b."depositAmount" IS NOT NULL AND b."paymentId" IS NULL
  UNION ALL
  SELECT b."roomId", b."refundedAt", -b."depositAmount",b.id,NULL::uuid,'booking-refund' FROM bookings b
  WHERE b."refundedAt" IS NOT NULL
`;
