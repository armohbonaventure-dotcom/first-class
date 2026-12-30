-- How many free AI uses a student has left today. Only the server function may ask
create or replace function public.fc_ai_left(device text, addr text, per_device integer, per_addr integer, per_day integer)
 returns integer language sql stable security definer set search_path to ''
as $function$
 select greatest(0,least(
  per_day-coalesce((select n from first_class.uses where day=(now() at time zone 'utc')::date and who='all'),0),
  per_device-coalesce((select n from first_class.uses where day=(now() at time zone 'utc')::date and who='d:'||device),0),
  per_addr-coalesce((select n from first_class.uses where day=(now() at time zone 'utc')::date and who='a:'||addr),0)))
$function$;
revoke all on function public.fc_ai_left(text,text,integer,integer,integer) from public, anon, authenticated;
grant execute on function public.fc_ai_left(text,text,integer,integer,integer) to service_role;
