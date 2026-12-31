-- The card library: sets students share with everybody. A set is there straight away, the sharer can take it out, and three reports hide it.
create table if not exists first_class.deck(
 id text primary key default 'd'||replace(gen_random_uuid()::text,'-',''),
 device bytea not null,             -- a hash that only counts what one phone shares
 src text not null check(src ~ '^[a-z0-9-]{3,40}$'),
 nm text not null check(length(nm) between 1 and 80),
 t text not null check(length(t) between 1 and 80),
 q jsonb not null,
 n int not null check(n between 3 and 200),
 uses int not null default 0,
 hid boolean not null default false,
 kept boolean not null default false,
 at timestamptz not null default now(),
 unique(device,src));
create table if not exists first_class.deck_flag(
 deck text not null references first_class.deck(id) on delete cascade,
 device bytea not null,
 why text not null check(why in('wrong','course','other')),
 at timestamptz not null default now(),
 primary key(deck,device));
create table if not exists first_class.deck_no(device bytea not null,src text not null,primary key(device,src));
alter table first_class.deck enable row level security;
alter table first_class.deck_flag enable row level security;
alter table first_class.deck_no enable row level security;
revoke all on first_class.deck,first_class.deck_flag,first_class.deck_no from anon,authenticated;

create or replace function public.fc_deck_send(device text,src text,nm text,t text,q jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare d bytea; r text;
begin
 if device is null or length(device) not between 16 and 80 or jsonb_typeof(q) is distinct from 'array' then return '{"error":"bad"}'; end if;
 if length(q::text)>120000 then return '{"error":"big"}'; end if;
 if jsonb_array_length(q) not between 3 and 200 or exists(select 1 from jsonb_array_elements(q) x where jsonb_typeof(x) is distinct from 'array') then return '{"error":"bad"}'; end if;
 if exists(select 1 from jsonb_array_elements(q) x where jsonb_array_length(x)<>2 or jsonb_typeof(x->0)<>'string' or jsonb_typeof(x->1)<>'string'
  or length(btrim(x->>0)) not between 1 and 400 or length(btrim(x->>1)) not between 1 and 600) then return '{"error":"bad"}'; end if;
 d:=sha256(convert_to('p'||device,'UTF8'));
 perform pg_advisory_xact_lock(7151012);
 if exists(select 1 from first_class.deck_no x where x.device=d and x.src=fc_deck_send.src) or (select count(*) from first_class.deck_no x where x.device=d)>=3 then return '{"error":"stop"}'; end if;
 if not exists(select 1 from first_class.deck p where p.device=d and p.src=fc_deck_send.src) then
  if (select count(*) from first_class.deck p where p.device=d and p.at>now()-interval '1 day')>=10 then return '{"error":"you"}'; end if;
  -- these limits protect the other app that shares this database
  if (select count(*) from first_class.deck p where p.at>now()-interval '1 day')>=150 or (select count(*) from first_class.deck)>=3000
   or pg_total_relation_size('first_class.deck')>60000000 then return '{"error":"all"}'; end if;
 end if;
 insert into first_class.deck as p(device,src,nm,t,q,n) values(d,fc_deck_send.src,btrim(fc_deck_send.nm),btrim(fc_deck_send.t),fc_deck_send.q,jsonb_array_length(fc_deck_send.q))
  on conflict on constraint deck_device_src_key do update set nm=excluded.nm,t=excluded.t,q=excluded.q,n=excluded.n
  returning p.id into r;
 return jsonb_build_object('id',r);
exception when check_violation or not_null_violation then return '{"error":"bad"}';
end $$;

-- up to 40 sets: every word must be in the name or the course. The student's own courses come first, then the most used
create or replace function public.fc_decks(find text,mine text[]) returns jsonb
language sql stable security definer set search_path to '' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'nm',x.nm,'t',x.t,'n',x.n,'u',x.uses,'m',x.m) order by x.m desc,x.uses desc,x.at desc),'[]'::jsonb) from (
  select p.*,coalesce(lower(p.nm)=any(select lower(z) from unnest(mine[1:40]) z),false) m from first_class.deck p
  where not p.hid and not exists(select 1 from regexp_split_to_table(lower(btrim(left(coalesce(find,''),80))),'\s+') w where w<>'' and position(w in lower(p.t||' '||p.nm))=0)
  order by m desc,p.uses desc,p.at desc limit 40) x $$;

create or replace function public.fc_deck(id text,take boolean default false) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare r first_class.deck;
begin
 select * into r from first_class.deck p where p.id=fc_deck.id and not p.hid;
 if not found then return null; end if;
 if take then update first_class.deck p set uses=p.uses+1 where p.id=r.id; end if;
 return jsonb_build_object('id',r.id,'nm',r.nm,'t',r.t,'n',r.n,'q',r.q);
end $$;

create or replace function public.fc_deck_flag(device text,id text,why text) returns boolean
language plpgsql security definer set search_path to '' as $$
declare d bytea;
begin
 if device is null or length(device) not between 16 and 80 then return false; end if;
 d:=sha256(convert_to('p'||device,'UTF8'));
 if not exists(select 1 from first_class.deck p where p.id=fc_deck_flag.id) or (select count(*) from first_class.deck_flag f where f.device=d and f.at>now()-interval '1 day')>=10 then return false; end if;
 insert into first_class.deck_flag(deck,device,why) values(fc_deck_flag.id,d,fc_deck_flag.why) on conflict on constraint deck_flag_pkey do update set why=excluded.why;
 update first_class.deck p set hid=true where p.id=fc_deck_flag.id and not p.kept and (select count(*) from first_class.deck_flag f where f.deck=p.id)>=3;
 return true;
exception when check_violation or not_null_violation then return false;
end $$;

-- the sharer takes a set out. One that was hidden cannot come back
create or replace function public.fc_deck_off(device text,id text) returns boolean
language plpgsql security definer set search_path to '' as $$
declare d bytea:=sha256(convert_to('p'||coalesce(device,''),'UTF8'));
begin
 insert into first_class.deck_no(device,src) select p.device,p.src from first_class.deck p where p.hid and p.id=fc_deck_off.id and p.device=d on conflict do nothing;
 delete from first_class.deck p where p.id=fc_deck_off.id and p.device=d; return found;
end $$;

-- for the owner of the app: what was reported, and what to do with it
create or replace function public.fc_deck_flagged(code text) returns jsonb
language sql stable security definer set search_path to '' as $$
 select case when public.fc_boss(code) then (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'nm',p.nm,'t',p.t,'c',p.n,'hid',p.hid,'n',x.n,'why',x.why,'q',(select jsonb_agg(e) from (select e from jsonb_array_elements(p.q) e limit 5) z)) order by p.hid desc,x.n desc),'[]'::jsonb)
  from first_class.deck p join (select f.deck,count(*) n,jsonb_agg(distinct f.why) why from first_class.deck_flag f group by 1) x on x.deck=p.id) end $$;
create or replace function public.fc_deck_done(code text,id text,keep boolean) returns boolean
language plpgsql security definer set search_path to '' as $$
begin
 if not coalesce(public.fc_boss(code),false) or keep is null then return false; end if;
 if keep then
  delete from first_class.deck_flag f where f.deck=fc_deck_done.id;
  update first_class.deck p set hid=false,kept=true where p.id=fc_deck_done.id; return found;
 end if;
 insert into first_class.deck_no(device,src) select p.device,p.src from first_class.deck p where p.id=fc_deck_done.id on conflict do nothing;
 delete from first_class.deck p where p.id=fc_deck_done.id; return found;
end $$;

revoke all on function public.fc_deck_send(text,text,text,text,jsonb),public.fc_decks(text,text[]),public.fc_deck(text,boolean),public.fc_deck_flag(text,text,text),public.fc_deck_off(text,text),public.fc_deck_flagged(text),public.fc_deck_done(text,text,boolean) from public,anon,authenticated;
grant execute on function public.fc_deck_send(text,text,text,text,jsonb),public.fc_decks(text,text[]),public.fc_deck(text,boolean),public.fc_deck_flag(text,text,text),public.fc_deck_off(text,text),public.fc_deck_flagged(text),public.fc_deck_done(text,text,boolean) to anon,service_role;
