-- Restrict trigger-only lifecycle functions to trigger invocation.
-- They run with their owner privileges from table triggers and are not RPC endpoints.
revoke all on function public.capture_enquiry_lifecycle_event() from public, anon, authenticated;
revoke all on function public.capture_payment_lifecycle_event() from public, anon, authenticated;
revoke all on function public.capture_package_lifecycle_event() from public, anon, authenticated;
