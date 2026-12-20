-- Prevent anonymous or authenticated clients from marking an enquiry as paid
-- through the legacy demo-payment RPC. Cashfree confirmation will replace it.
revoke execute on function public.record_demo_payment(uuid, text) from public, anon, authenticated;
