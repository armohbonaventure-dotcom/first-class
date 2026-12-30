-- Students share papers straight away. The person who shares is responsible for the paper, and others can report it.
do $$ begin if exists(select 1 from first_class.paper_in) then raise exception 'papers are still waiting'; end if; end $$;
drop function if exists public.fc_wait(text), public.fc_wait_get(text,text), public.fc_wait_done(text,text,boolean), public.fc_sent(text[]), public.fc_send_paper(text,text,text,text,integer,text,jsonb);
drop table first_class.paper_in;

alter table first_class.paper add column if not exists device bytea, add column if not exists src text, add column if not exists hid boolean not null default false, add column if not exists kept boolean not null default false;
create unique index if not exists paper_device_src on first_class.paper(device,src) where device is not null;
create table if not exists first_class.paper_flag(
 paper text not null references first_class.paper(id) on delete cascade,
 device bytea not null, why text not null check(why in ('wrong','unread','course','other')), at timestamptz not null default now(), primary key(paper,device));
create table if not exists first_class.paper_no(device bytea not null, src text not null, at timestamptz not null default now(), primary key(device,src));
alter table first_class.paper_flag enable row level security;
alter table first_class.paper_no enable row level security;
revoke all on first_class.paper_flag, first_class.paper_no from anon, authenticated;

create or replace function public.fc_papers() returns jsonb language sql stable security definer set search_path to ''
as $function$
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'c',p.c,'nm',p.nm,'lv',p.lv,'t',p.t,'v',p.v,'n',jsonb_array_length(p.data->'q'),
  'p',(select count(*) from jsonb_array_elements(p.data->'q') q where q ? 'p'),'s',p.device is not null) order by p.at,p.id),'[]'::jsonb) from first_class.paper p where not p.hid
$function$;

create or replace function public.fc_send_paper(device text, src text, c text, nm text, lv integer, t text, data jsonb) returns jsonb
 language plpgsql security definer set search_path to ''
as $function$
declare d bytea; r first_class.paper;
begin
 if device is null or length(device) not between 16 and 80 or src is null or src !~ '^[a-z0-9-]{3,40}$' or data is null then return '{"error":"bad"}'; end if;
 if pg_column_size(data)>1000000 then return '{"error":"big"}'; end if;
 if coalesce(c,'') not in ('','alg','ele','org','ino','par','ai','com','td') or lv is null or lv not between 1 and 6 or jsonb_typeof(data->'q') is distinct from 'array' or jsonb_typeof(data->'pics') is distinct from 'object' then return '{"error":"bad"}'; end if;
 if jsonb_array_length(data->'q') not between 1 and 400 or exists(select 1 from jsonb_array_elements(data->'q') q where jsonb_typeof(q->'q') is distinct from 'string'
  or jsonb_typeof(q->'n') is distinct from 'number' or jsonb_typeof(q->'r') is distinct from 'number' or jsonb_typeof(q->'o') is distinct from 'array') then return '{"error":"bad"}'; end if;
 d:=sha256(convert_to('p'||device,'UTF8'));
 perform pg_advisory_xact_lock(7151006);
 if exists(select 1 from first_class.paper_no x where x.device=d and x.src=fc_send_paper.src) or (select count(*) from first_class.paper_no x where x.device=d)>=3 then return '{"error":"stop"}'; end if;
 select * into r from first_class.paper p where p.device=d and p.src=fc_send_paper.src;
 if not found then
  if (select count(*) from first_class.paper p where p.device=d and p.at>now()-interval '1 day')>=10 then return '{"error":"you"}'; end if;
  if (select count(*) from first_class.paper p where p.device is not null and p.at>now()-interval '1 day')>=150 or (select count(*) from first_class.paper)>=2000
   or pg_total_relation_size('first_class.paper')>200000000 then return '{"error":"all"}'; end if;
 end if;
 insert into first_class.paper as p(id,device,src,c,nm,lv,t,data) values(coalesce(r.id,'s'||replace(gen_random_uuid()::text,'-','')),d,fc_send_paper.src,coalesce(fc_send_paper.c,''),btrim(fc_send_paper.nm),fc_send_paper.lv,btrim(fc_send_paper.t),jsonb_build_object('q',data->'q','pics',data->'pics','a',2))
  on conflict on constraint paper_pkey do update set c=excluded.c,nm=excluded.nm,lv=excluded.lv,t=excluded.t,data=excluded.data,v=p.v+1
  returning * into r;
 return jsonb_build_object('id',r.id,'v',r.v);
exception when check_violation or not_null_violation then return '{"error":"bad"}';
end $function$;

-- kept for phones that still have the version from earlier today
create or replace function public.fc_sent(ids text[]) returns jsonb language sql stable security definer set search_path to ''
as $function$ select coalesce(jsonb_object_agg(p.id,'yes'),'{}'::jsonb) from first_class.paper p where p.id=any(ids[1:50]) $function$;

create or replace function public.fc_paper_off(device text, id text) returns boolean language plpgsql security definer set search_path to ''
as $function$
begin
 -- a hidden paper cannot be taken down and shared again to lose its reports
 insert into first_class.paper_no(device,src) select p.device,p.src from first_class.paper p where p.hid and p.id=fc_paper_off.id and p.device=sha256(convert_to('p'||fc_paper_off.device,'UTF8')) on conflict do nothing;
 delete from first_class.paper p where p.id=fc_paper_off.id and p.device=sha256(convert_to('p'||fc_paper_off.device,'UTF8')); return found;
end $function$;

-- three different phones hide a student's paper until the owner has looked at it
create or replace function public.fc_flag_paper(device text, id text, why text) returns boolean language plpgsql security definer set search_path to ''
as $function$
declare d bytea;
begin
 if device is null or length(device) not between 16 and 80 then return false; end if;
 d:=sha256(convert_to('p'||device,'UTF8'));
 if not exists(select 1 from first_class.paper p where p.id=fc_flag_paper.id) or (select count(*) from first_class.paper_flag f where f.device=d and f.at>now()-interval '1 day')>=10 then return false; end if;
 insert into first_class.paper_flag(paper,device,why) values(fc_flag_paper.id,d,fc_flag_paper.why) on conflict on constraint paper_flag_pkey do update set why=excluded.why;
 update first_class.paper p set hid=true where p.id=fc_flag_paper.id and p.device is not null and not p.kept and (select count(*) from first_class.paper_flag f where f.paper=p.id)>=3;
 return true;
exception when check_violation or not_null_violation then return false;
end $function$;

create or replace function public.fc_flagged(code text) returns jsonb language sql stable security definer set search_path to ''
as $function$
 select case when public.fc_boss(code) then (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'c',p.c,'nm',p.nm,'lv',p.lv,'t',p.t,'hid',p.hid,'n',x.n,'why',x.why) order by p.hid desc,x.n desc),'[]'::jsonb)
  from first_class.paper p join (select f.paper,count(*) n,jsonb_agg(distinct f.why) why from first_class.paper_flag f group by 1) x on x.paper=p.id) end
$function$;

create or replace function public.fc_flag_ok(code text, id text) returns boolean language plpgsql security definer set search_path to ''
as $function$
begin
 if not public.fc_boss(code) then return false; end if;
 delete from first_class.paper_flag f where f.paper=fc_flag_ok.id;
 update first_class.paper p set hid=false,kept=true where p.id=fc_flag_ok.id; return found;
end $function$;

create or replace function public.fc_paper_drop(code text, id text) returns boolean language plpgsql security definer set search_path to ''
as $function$
begin
 if not public.fc_boss(code) then return false; end if;
 insert into first_class.paper_no(device,src) select p.device,p.src from first_class.paper p where p.id=fc_paper_drop.id and p.device is not null on conflict do nothing;
 delete from first_class.paper p where p.id=fc_paper_drop.id; return found;
end $function$;

-- opening Google Drive links has its own daily limit, so it never uses up the AI
create or replace function public.fc_drive_take(device text) returns boolean language plpgsql security definer set search_path to ''
as $function$
declare d date := (now() at time zone 'utc')::date;
begin
 if device is null or length(device)>80 then return false; end if;
 perform pg_advisory_xact_lock(7151007);
 if coalesce((select n from first_class.uses where day=d and who='g'),0)>=600 or coalesce((select n from first_class.uses where day=d and who='g:'||device),0)>=60 then return false; end if;
 insert into first_class.uses(day,who,n) values(d,'g',1),(d,'g:'||device,1) on conflict(day,who) do update set n=first_class.uses.n+1;
 return true;
end $function$;

revoke all on function public.fc_send_paper(text,text,text,text,integer,text,jsonb), public.fc_sent(text[]), public.fc_paper_off(text,text), public.fc_flag_paper(text,text,text), public.fc_flagged(text), public.fc_flag_ok(text,text), public.fc_drive_take(text) from public, anon, authenticated;
grant execute on function public.fc_send_paper(text,text,text,text,integer,text,jsonb), public.fc_sent(text[]), public.fc_paper_off(text,text), public.fc_flag_paper(text,text,text), public.fc_flagged(text), public.fc_flag_ok(text,text) to anon;
grant execute on function public.fc_drive_take(text) to service_role;
