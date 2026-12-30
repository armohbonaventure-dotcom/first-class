-- How many free AI uses a student has left today. It takes the random id kept on their device and gives back only a number.
-- 15 for each device and 100 for everyone together, the same limits as the first-class-solve function
create or replace function public.fc_ai_left(device text)
 returns integer language sql stable security definer set search_path to ''
as $function$
 select case when device is null or length(device) not between 16 and 80 then null else greatest(0,least(
  100-coalesce((select u.n from first_class.uses u where u.day=(now() at time zone 'utc')::date and u.who='all'),0),
  15-coalesce((select u.n from first_class.uses u where u.day=(now() at time zone 'utc')::date and u.who='d:'||left(encode(sha256(convert_to('d'||device,'UTF8')),'hex'),32)),0))) end
$function$;
revoke all on function public.fc_ai_left(text) from public, authenticated;
grant execute on function public.fc_ai_left(text) to anon, service_role;
