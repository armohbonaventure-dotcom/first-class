-- Past papers as mock exams. The questions are never kept in this repository.
-- paper: every student can read these. The app shows them by course and level.
-- bank: a private pack that opens only with its code. A code marked boss may also add, change and remove papers.
create table if not exists first_class.paper(
 id text primary key check(id ~ '^[a-z0-9-]{3,40}$'),
 c text not null default '' check(length(c)<=8),
 nm text not null check(length(nm) between 1 and 80),
 lv int not null default 0 check(lv between 0 and 6),
 t text not null check(length(t) between 1 and 120),
 v int not null default 1,
 data jsonb not null,
 at timestamptz not null default now());
create table if not exists first_class.bank(
 hash bytea primary key,            -- sha256 of the code, so the code itself is not stored
 boss boolean not null default false,
 v int not null default 1,
 data jsonb not null default '{"sets":[],"pics":{}}'::jsonb,
 at timestamptz not null default now());
alter table first_class.paper enable row level security;
alter table first_class.bank enable row level security;
revoke all on first_class.paper, first_class.bank from anon, authenticated;

create or replace function public.fc_papers() returns jsonb language sql stable security definer set search_path to ''
as $function$
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'c',p.c,'nm',p.nm,'lv',p.lv,'t',p.t,'v',p.v,'n',jsonb_array_length(p.data->'q'),
  'p',(select count(*) from jsonb_array_elements(p.data->'q') q where q ? 'p')) order by p.at,p.id),'[]'::jsonb) from first_class.paper p
$function$;

create or replace function public.fc_paper(id text) returns jsonb language sql stable security definer set search_path to ''
as $function$
 select p.data||jsonb_build_object('id',p.id,'c',p.c,'nm',p.nm,'lv',p.lv,'t',p.t,'v',p.v) from first_class.paper p where p.id=fc_paper.id
$function$;

create or replace function public.fc_boss(code text) returns boolean language sql stable security definer set search_path to ''
as $function$ select coalesce(length(code) between 12 and 40 and exists(select 1 from first_class.bank b where b.boss and b.hash=sha256(convert_to(code,'UTF8'))),false) $function$;

create or replace function public.fc_paper_put(code text, id text, c text, nm text, lv integer, t text, data jsonb)
 returns integer language plpgsql security definer set search_path to ''
as $function$
declare n int;
begin
 if not public.fc_boss(code) then return 0; end if;
 if data is null or pg_column_size(data)>1500000 or jsonb_typeof(data->'q') is distinct from 'array' or jsonb_typeof(data->'pics') is distinct from 'object'
  or jsonb_array_length(data->'q') not between 1 and 400 then return -1; end if;
 if (select count(*) from first_class.paper)>=500 and not exists(select 1 from first_class.paper p where p.id=fc_paper_put.id) then return -2; end if;
 insert into first_class.paper as p(id,c,nm,lv,t,data) values(fc_paper_put.id,coalesce(fc_paper_put.c,''),fc_paper_put.nm,fc_paper_put.lv,fc_paper_put.t,fc_paper_put.data)
  on conflict on constraint paper_pkey do update set c=excluded.c,nm=excluded.nm,lv=excluded.lv,t=excluded.t,data=excluded.data,v=p.v+1
  returning p.v into n;
 return n;
exception when check_violation or not_null_violation then return -1;
end $function$;

create or replace function public.fc_paper_drop(code text, id text) returns boolean language plpgsql security definer set search_path to ''
as $function$
begin
 if not public.fc_boss(code) then return false; end if;
 delete from first_class.paper p where p.id=fc_paper_drop.id; return found;
end $function$;

create or replace function public.fc_bank(code text, have integer default 0)
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
declare r first_class.bank;
begin
 if code is null or length(code) not between 12 and 40 then return null; end if;
 select * into r from first_class.bank b where b.hash=sha256(convert_to(fc_bank.code,'UTF8'));
 if not found then return null; end if;
 if r.v=have then return jsonb_build_object('same',true); end if;
 return r.data||jsonb_build_object('v',r.v,'boss',r.boss);
end $function$;

create or replace function public.fc_bank_put(code text, data jsonb) returns boolean language plpgsql security definer set search_path to ''
as $function$
begin
 if not public.fc_boss(code) or data is null or pg_column_size(data)>3000000 or jsonb_typeof(data->'sets') is distinct from 'array' then return false; end if;
 update first_class.bank b set data=fc_bank_put.data, v=b.v+1, at=now() where b.hash=sha256(convert_to(fc_bank_put.code,'UTF8')); return found;
end $function$;

revoke all on function public.fc_boss(text), public.fc_papers(), public.fc_paper(text), public.fc_paper_put(text,text,text,text,integer,text,jsonb), public.fc_paper_drop(text,text), public.fc_bank(text,integer), public.fc_bank_put(text,jsonb) from public, anon, authenticated;
grant execute on function public.fc_papers(), public.fc_paper(text), public.fc_paper_put(text,text,text,text,integer,text,jsonb), public.fc_paper_drop(text,text), public.fc_bank(text,integer), public.fc_bank_put(text,jsonb) to anon;
