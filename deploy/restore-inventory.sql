
-- 逐表校验非金额变更。每行只参与摘要计算，不输出账号、文件或交易原文。
SELECT format(
  'SELECT %L, count(*), coalesce(sum((''x''||left(md5(to_jsonb(t)::text),16))::bit(64)::bigint),0),
   coalesce(sum((''x''||right(md5(to_jsonb(t)::text),16))::bit(64)::bigint),0) FROM public.%I t',
  relname,relname)
FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r'
ORDER BY relname
\gexec
