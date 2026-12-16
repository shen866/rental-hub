SELECT coalesce(to_jsonb(t)->>'scopeId','legacy') AS apartment, 'bills' AS source,
       to_char(t."billingDate",'YYYY-MM') AS month, count(*) AS records, sum(t."totalAmount") AS total,
       md5(string_agg(md5(to_jsonb(t)::text),'' ORDER BY t.id)) AS digest
FROM bills t GROUP BY 1,2,3
UNION ALL
SELECT coalesce(to_jsonb(t)->>'scopeId','legacy') AS apartment, 'expenses' AS source,
       to_char(t."billingDate",'YYYY-MM') AS month, count(*) AS records, sum(t."totalAmount") AS total,
       md5(string_agg(md5(to_jsonb(t)::text),'' ORDER BY t.id)) AS digest
FROM expenses t GROUP BY 1,2,3
UNION ALL
SELECT coalesce(to_jsonb(t)->>'scopeId','legacy') AS apartment, 'payments' AS source,
       to_char(t."paidAt",'YYYY-MM') AS month, count(*) AS records, sum(t."amount") AS total,
       md5(string_agg(md5(to_jsonb(t)::text),'' ORDER BY t.id)) AS digest
FROM payments t GROUP BY 1,2,3
UNION ALL
SELECT coalesce(to_jsonb(t)->>'scopeId','legacy') AS apartment, 'disbursements' AS source,
       to_char(t."paidAt",'YYYY-MM') AS month, count(*) AS records, sum(t."amount") AS total,
       md5(string_agg(md5(to_jsonb(t)::text),'' ORDER BY t.id)) AS digest
FROM disbursements t GROUP BY 1,2,3
UNION ALL
SELECT coalesce(to_jsonb(t)->>'scopeId','legacy') AS apartment, 'payment_refunds' AS source,
       to_char(t."refundedAt",'YYYY-MM') AS month, count(*) AS records, sum(t."amount") AS total,
       md5(string_agg(md5(to_jsonb(t)::text),'' ORDER BY t.id)) AS digest
FROM payment_refunds t GROUP BY 1,2,3
UNION ALL
SELECT coalesce(to_jsonb(t)->>'scopeId','legacy') AS apartment, 'deposit_transactions' AS source,
       to_char(t."createdAt",'YYYY-MM') AS month, count(*) AS records, sum(t."amount") AS total,
       md5(string_agg(md5(to_jsonb(t)::text),'' ORDER BY t.id)) AS digest
FROM deposit_transactions t GROUP BY 1,2,3
UNION ALL
SELECT coalesce(to_jsonb(t)->>'scopeId','legacy') AS apartment, 'landlord_deposit_transactions' AS source,
       to_char(t."paidAt",'YYYY-MM') AS month, count(*) AS records, sum(t."amount") AS total,
       md5(string_agg(md5(to_jsonb(t)::text),'' ORDER BY t.id)) AS digest
FROM landlord_deposit_transactions t GROUP BY 1,2,3
ORDER BY 1,2,3;
