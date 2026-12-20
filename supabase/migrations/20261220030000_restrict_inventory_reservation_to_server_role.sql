-- Inventory reservation functions must only be invoked by trusted server code.
revoke execute on function public.reserve_enquiry_inventory(uuid) from public, anon, authenticated;
grant execute on function public.reserve_enquiry_inventory(uuid) to service_role;
