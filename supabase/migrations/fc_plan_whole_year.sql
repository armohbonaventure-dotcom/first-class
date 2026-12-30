-- Reminder times for a whole year (was 15 days and 200 times)
create or replace function public.fc_plan(device text, slots integer[])
 returns text language plpgsql security definer set search_path to ''
as $function$
declare q int:=floor(extract(epoch from now())/900)::int; s int[];
begin
 if device is null or length(device) not between 16 and 80 or slots is null or cardinality(slots)>5000 then return 'bad'; end if;
 select coalesce(array_agg(distinct x),'{}') into s from unnest(slots) x where x>q and x<q+35136;
 update first_class.push p set slots=s where p.device=sha256(convert_to('p'||fc_plan.device,'UTF8'));
 return case when found then 'ok' else 'none' end;
end $function$;
