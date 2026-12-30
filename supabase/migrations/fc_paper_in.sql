-- Papers students send in. Nothing here reaches other students until the owner has checked it.
create table if not exists first_class.paper_in(
 id text primary key default 'w'||replace(gen_random_uuid()::text,'-',''),
 device bytea not null,             -- a hash that only counts how many one phone sends
 src text not null check(src ~ '^[a-z0-9-]{3,40}$'),
 st text not null default 'wait' check(st in ('wait','yes','no')),
 c text not null default '' check(length(c)<=8),
 nm text not null check(length(nm) between 1 and 80),
 lv int not null check(lv between 1 and 6),
 t text not null check(length(t) between 1 and 120),
 data jsonb,                        -- emptied once it has been decided
 at timestamptz not null default now(),
 unique(device,src));
alter table first_class.paper_in enable row level security;
revoke all on first_class.paper_in from anon, authenticated;

create or replace function public.fc_send_paper(device text, src text, c text, nm text, lv integer, t text, data jsonb) returns jsonb
 language plpgsql security definer set search_path to ''
as $function$
declare d bytea; r text; old text;
begin
 if device is null or length(device) not between 16 and 80 or data is null then return '{"error":"bad"}'; end if;
 if pg_column_size(data)>1000000 then return '{"error":"big"}'; end if;
 if jsonb_typeof(data->'q') is distinct from 'array' or jsonb_typeof(data->'pics') is distinct from 'object' then return '{"error":"bad"}'; end if;
 if jsonb_array_length(data->'q') not between 1 and 400 or exists(select 1 from jsonb_array_elements(data->'q') q where jsonb_typeof(q->'q') is distinct from 'string'
  or jsonb_typeof(q->'n') is distinct from 'number' or jsonb_typeof(q->'r') is distinct from 'number' or jsonb_typeof(q->'o') is distinct from 'array') then return '{"error":"bad"}'; end if;
 d:=sha256(convert_to('p'||device,'UTF8'));
 perform pg_advisory_xact_lock(7151006);
 delete from first_class.paper_in p where p.st<>'wait' and p.at<now()-interval '60 days';
 select p.st into old from first_class.paper_in p where p.device=d and p.src=fc_send_paper.src;
 if old is distinct from 'wait' then
  if old='yes' then return '{"error":"done"}'; end if;
  if (select count(*) from first_class.paper_in p where p.device=d and p.at>now()-interval '1 day')>=5 then return '{"error":"you"}'; end if;
  if (select count(*) from first_class.paper_in p where p.st='wait')>=60 or (select count(*) from first_class.paper_in p where p.at>now()-interval '1 day')>=60 then return '{"error":"all"}'; end if;
 end if;
 insert into first_class.paper_in as p(device,src,c,nm,lv,t,data) values(d,fc_send_paper.src,coalesce(fc_send_paper.c,''),btrim(fc_send_paper.nm),fc_send_paper.lv,btrim(fc_send_paper.t),fc_send_paper.data)
  on conflict on constraint paper_in_device_src_key do update set c=excluded.c,nm=excluded.nm,lv=excluded.lv,t=excluded.t,data=excluded.data,st='wait',at=now()
  returning p.id into r;
 return jsonb_build_object('id',r);
exception when check_violation or not_null_violation then return '{"error":"bad"}';
end $function$;

-- what happened to the papers a phone sent. The ids are long and random, so only the sender knows them
create or replace function public.fc_sent(ids text[]) returns jsonb language sql stable security definer set search_path to ''
as $function$ select coalesce(jsonb_object_agg(p.id,p.st),'{}'::jsonb) from first_class.paper_in p where p.id=any(ids[1:50]) $function$;

create or replace function public.fc_wait(code text) returns jsonb language sql stable security definer set search_path to ''
as $function$
 select case when public.fc_boss(code) then (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'c',p.c,'nm',p.nm,'lv',p.lv,'t',p.t,'n',jsonb_array_length(p.data->'q')) order by p.at),'[]'::jsonb) from first_class.paper_in p where p.st='wait') end
$function$;

create or replace function public.fc_wait_get(code text, id text) returns jsonb language sql stable security definer set search_path to ''
as $function$
 select p.data||jsonb_build_object('id',p.id,'c',p.c,'nm',p.nm,'lv',p.lv,'t',p.t) from first_class.paper_in p where public.fc_boss(code) and p.id=fc_wait_get.id and p.st='wait'
$function$;

create or replace function public.fc_wait_done(code text, id text, yes boolean) returns boolean language plpgsql security definer set search_path to ''
as $function$
begin
 if not public.fc_boss(code) or yes is null then return false; end if;
 -- it only counts as added when the paper really is there
 if yes and not exists(select 1 from first_class.paper x where x.id=fc_wait_done.id) then return false; end if;
 update first_class.paper_in p set st=case when yes then 'yes' else 'no' end,data=null where p.id=fc_wait_done.id and p.st='wait'; return found;
end $function$;

revoke all on function public.fc_send_paper(text,text,text,text,integer,text,jsonb), public.fc_sent(text[]), public.fc_wait(text), public.fc_wait_get(text,text), public.fc_wait_done(text,text,boolean) from public, anon, authenticated;
grant execute on function public.fc_send_paper(text,text,text,text,integer,text,jsonb), public.fc_sent(text[]), public.fc_wait(text), public.fc_wait_get(text,text), public.fc_wait_done(text,text,boolean) to anon;
