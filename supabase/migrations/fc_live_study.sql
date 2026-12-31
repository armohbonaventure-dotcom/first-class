-- Study live with friends: a room with a short code. The server keeps the time and the right answers. Rooms are deleted after a few hours.
create table if not exists first_class.live(
 code text primary key check(code ~ '^[A-HJKMNP-Z2-9]{5}$'),
 host text not null,
 name text not null,
 qs jsonb not null check(length(qs::text)<=60000),
 secs int not null check(secs between 10 and 90),
 i int not null default -1,
 t0 timestamptz,
 shut timestamptz,
 round int not null default 1,
 made timestamptz not null default now());
create table if not exists first_class.live_p(
 code text not null references first_class.live(code) on delete cascade,
 me text not null,
 id int not null,
 nm text not null check(length(nm) between 1 and 20),
 sc int not null default 0,
 ok int not null default 0,
 ai int not null default -1,
 av int,
 seen timestamptz not null default now(),
 primary key(code,me));
alter table first_class.live enable row level security;
alter table first_class.live_p enable row level security;
revoke all on first_class.live,first_class.live_p from anon,authenticated;

create or replace function public.fc_live_new(me text,nick text,name text,qs jsonb,secs int) returns text
language plpgsql security definer set search_path to '' as $$
declare c text; q jsonb; n text:=left(btrim(regexp_replace(coalesce(nick,''),'[[:cntrl:]<>]|\s+',' ','g')),20); tries int:=0;
begin
 if me is null or me !~ '^[0-9a-f]{32}$' or n='' or coalesce(secs,0) not between 10 and 90 or jsonb_typeof(qs) is distinct from 'array' or length(qs::text)>60000 then return null; end if;
 if jsonb_array_length(qs) not between 3 and 20 then return null; end if;
 for q in select * from jsonb_array_elements(qs) loop
  if jsonb_typeof(q->'q') is distinct from 'string' or length(q->>'q') not between 1 and 400 or jsonb_typeof(q->'o') is distinct from 'array' or jsonb_typeof(q->'r') is distinct from 'number' then return null; end if;
  if jsonb_array_length(q->'o')<>4 or (q->>'r') !~ '^[0-3]$' or exists(select 1 from jsonb_array_elements(q->'o') o where jsonb_typeof(o)<>'string' or length(o#>>'{}') not between 1 and 160) then return null; end if;
 end loop;
 perform pg_advisory_xact_lock(7151011);
 delete from first_class.live l where l.made<now()-interval '4 hours' or l.host=me;
 -- these limits protect the other app that shares this database
 if (select count(*) from first_class.live)>=60 or (select count(*) from first_class.live l where l.made>now()-interval '1 minute')>=30 then return 'full'; end if;
 loop
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789',1+floor(random()*31)::int,1),'') into c from generate_series(1,5);
  exit when not exists(select 1 from first_class.live l where l.code=c); tries:=tries+1; if tries>20 then return 'full'; end if;
 end loop;
 insert into first_class.live(code,host,name,qs,secs) values(c,me,left(btrim(regexp_replace(coalesce(name,''),'[[:cntrl:]<>]',' ','g')),80),
  (select jsonb_agg(jsonb_build_object('q',x->>'q','o',x->'o','r',(x->>'r')::int) order by k) from jsonb_array_elements(qs) with ordinality z(x,k)),secs);
 insert into first_class.live_p(code,me,id,nm) values(c,me,1,n);
 return c;
end $$;

create or replace function public.fc_live_join(room text,me text,nick text) returns text
language plpgsql security definer set search_path to '' as $$
declare n text:=left(btrim(regexp_replace(coalesce(nick,''),'[[:cntrl:]<>]|\s+',' ','g')),20); b text; k int:=1;
begin
 if me is null or me !~ '^[0-9a-f]{32}$' or n='' then return 'bad'; end if;
 perform 1 from first_class.live l where l.code=upper(room) and l.made>now()-interval '4 hours' for update;
 if not found then return 'none'; end if;
 if exists(select 1 from first_class.live_p p where p.code=upper(room) and p.me=fc_live_join.me) then
  update first_class.live_p p set seen=now() where p.code=upper(room) and p.me=fc_live_join.me; return 'ok'; end if;
 if (select count(*) from first_class.live_p p where p.code=upper(room))>=20 then return 'full'; end if;
 b:=n;
 while exists(select 1 from first_class.live_p p where p.code=upper(room) and lower(p.nm)=lower(n)) loop k:=k+1; n:=left(b,17)||' '||k; end loop;
 insert into first_class.live_p(code,me,id,nm) select upper(room),fc_live_join.me,coalesce(max(p.id),0)+1,n from first_class.live_p p where p.code=upper(room);
 return 'ok';
end $$;

-- act: start, again, answer, leave, kick
create or replace function public.fc_live_do(room text,me text,act text,q int default null,v int default null) returns text
language plpgsql security definer set search_path to '' as $$
declare l first_class.live; p first_class.live_p; t numeric;
begin
 select * into l from first_class.live x where x.code=upper(room) for update;
 if not found then return 'none'; end if;
 select * into p from first_class.live_p x where x.code=l.code and x.me=fc_live_do.me;
 if not found then return 'out'; end if;
 if act='answer' then
  if l.i<>q or l.shut is not null or now()<l.t0 or now()>l.t0+make_interval(secs=>l.secs+1) or p.ai>=q or v not between 0 and 3 or v is null or q is null or l.i<0 then return 'late'; end if;
  t:=greatest(0,least(1,extract(epoch from now()-l.t0)/l.secs));
  update first_class.live_p x set ai=q,av=v,seen=now(),ok=x.ok+case when (l.qs->q->>'r')::int=v then 1 else 0 end,
   sc=x.sc+case when (l.qs->q->>'r')::int=v then round(1000-500*t)::int else 0 end where x.code=l.code and x.me=p.me;
  return 'ok';
 elsif act='leave' then
  if l.host=me then delete from first_class.live x where x.code=l.code; else delete from first_class.live_p x where x.code=l.code and x.me=p.me; end if; return 'ok';
 elsif l.host<>me then return 'host';
 elsif act='start' and l.i=-1 then
  update first_class.live x set i=0,t0=now()+interval '3 seconds',shut=null where x.code=l.code; return 'ok';
 elsif act='again' and l.i>=jsonb_array_length(l.qs) then
  update first_class.live x set i=-1,t0=null,shut=null,round=x.round+1,made=now(),qs=(select jsonb_agg(e order by random()) from jsonb_array_elements(l.qs) e) where x.code=l.code;
  update first_class.live_p x set sc=0,ok=0,ai=-1,av=null where x.code=l.code; return 'ok';
 elsif act='kick' and v<>p.id then delete from first_class.live_p x where x.code=l.code and x.id=v; return 'ok';
 end if;
 return 'no';
end $$;

-- what one player sees. It also moves the game on: when the time is up or everyone has answered, and 5 seconds after each answer
create or replace function public.fc_live_see(room text,me text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare l first_class.live; p first_class.live_p; n int; s text; q jsonb;
begin
 select * into l from first_class.live x where x.code=upper(room);
 if not found then return jsonb_build_object('s','none'); end if;
 select * into p from first_class.live_p x where x.code=l.code and x.me=fc_live_see.me;
 if not found then return jsonb_build_object('s','out'); end if;
 if p.seen<now()-interval '4 seconds' then update first_class.live_p x set seen=now() where x.code=l.code and x.me=p.me; end if;
 n:=jsonb_array_length(l.qs);
 if l.i between 0 and n-1 and (
   (l.shut is null and (now()>=l.t0+make_interval(secs=>l.secs) or (now()>l.t0 and not exists(select 1 from first_class.live_p x where x.code=l.code and x.ai<l.i and x.seen>now()-interval '15 seconds'))))
   or l.shut<=now()-interval '5 seconds') then
  select * into l from first_class.live x where x.code=l.code for update;
  if l.i between 0 and n-1 then
   if l.shut is null and (now()>=l.t0+make_interval(secs=>l.secs) or (now()>l.t0 and not exists(select 1 from first_class.live_p x where x.code=l.code and x.ai<l.i and x.seen>now()-interval '15 seconds'))) then
    update first_class.live x set shut=now() where x.code=l.code returning * into l;
   elsif l.shut<=now()-interval '5 seconds' then
    update first_class.live x set i=x.i+1,t0=now(),shut=null where x.code=l.code returning * into l;
   end if;
  end if;
 end if;
 s:=case when l.i<0 then 'wait' when l.i>=n then 'end' when now()<l.t0 then 'soon' when l.shut is null then 'ask' else 'show' end;
 if s in('ask','show') then q:=l.qs->l.i; end if;
 return jsonb_strip_nulls(jsonb_build_object('s',s,'i',l.i,'n',n,'secs',l.secs,'round',l.round,'name',l.name,'host',l.host=me,
  'left',case s when 'ask' then greatest(0,round(extract(epoch from l.t0+make_interval(secs=>l.secs)-now())*1000)) when 'soon' then round(extract(epoch from l.t0-now())*1000) when 'show' then greatest(0,round(extract(epoch from l.shut+interval '5 seconds'-now())*1000)) end,
  'q',q->>'q','o',q->'o','r',case when s='show' then q->'r' end,'v',case when p.ai=l.i then p.av end,
  'all',case when s='end' then l.qs end,
  'ps',(select jsonb_agg(jsonb_build_object('id',x.id,'nm',x.nm,'sc',x.sc,'ok',x.ok,'a',x.ai>=l.i and l.i>=0,'me',x.me=p.me,'h',x.me=l.host,'on',x.seen>now()-interval '15 seconds') order by x.sc desc,x.id) from first_class.live_p x where x.code=l.code)));
end $$;

revoke all on function public.fc_live_new(text,text,text,jsonb,int),public.fc_live_join(text,text,text),public.fc_live_do(text,text,text,int,int),public.fc_live_see(text,text) from public,anon,authenticated;
grant execute on function public.fc_live_new(text,text,text,jsonb,int),public.fc_live_join(text,text,text),public.fc_live_do(text,text,text,int,int),public.fc_live_see(text,text) to anon,service_role;
