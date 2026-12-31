-- Live news: many headlines for each field, read from public feeds every 15 minutes.
create table if not exists first_class.news_item(
 u text primary key check(length(u)<=400),
 id text generated always as (substr(md5(u),1,12)) stored,
 k text not null,
 v jsonb not null check(length(v::text)<=4000),
 at timestamptz not null,
 f text[] not null,
 body text check(length(body)<=60000));
create index if not exists news_item_f on first_class.news_item using gin(f);
create unique index if not exists news_item_id on first_class.news_item(id);
create table if not exists first_class.news_feed(u text primary key,at timestamptz not null);
alter table first_class.news_item enable row level security;
alter table first_class.news_feed enable row level security;
revoke all on first_class.news_item,first_class.news_feed from anon,authenticated;

-- the feeds that have waited longest. They are marked as read, so two runs never take the same ones
create or replace function public.fc_news_next(feeds text[],n int) returns text[]
language plpgsql security definer set search_path to '' as $$
declare r text[];
begin
 perform pg_advisory_xact_lock(7151009);
 delete from first_class.news_feed x where x.u<>all(feeds) and x.u not like 'world:%';
 select array_agg(q.u) into r from (select f.u from unnest(feeds) with ordinality f(u,i) left join first_class.news_feed x on x.u=f.u
  where x.at is null or x.at<now()-interval '12 minutes' order by x.at nulls first,f.i limit least(n,40)) q;
 insert into first_class.news_feed(u,at) select x,now() from unnest(coalesce(r,'{}')) x on conflict(u) do update set at=now();
 return coalesce(r,'{}');
end $$;

create or replace function public.fc_news_add(items jsonb) returns int
language plpgsql security definer set search_path to '' as $$
declare n int;
begin
 delete from first_class.news_item i where i.at<now()-interval '120 days';
 if pg_total_relation_size('first_class.news_item')>60000000 then update first_class.news_item i set body=null where i.at<now()-interval '14 days' and i.body is not null; return 0; end if;
 insert into first_class.news_item(u,k,v,at,f,body)
 select distinct on(x->>'u') x->>'u',left(regexp_replace(lower(x->>'t'),'[^a-z0-9]','','g'),50),x-'b'-'f'-'at',least((x->>'at')::timestamptz,now()),array(select jsonb_array_elements_text(x->'f')),x->>'b'
 from jsonb_array_elements(items) x where (x->>'at')::timestamptz>now()-interval '120 days'
 on conflict(u) do update set f=(select array_agg(distinct z) from unnest(first_class.news_item.f||excluded.f) z),v=excluded.v,k=excluded.k,body=coalesce(excluded.body,first_class.news_item.body);
 get diagnostics n=row_count; return n;
end $$;

-- what a student sees: the newest 50 for one field, and when the news was last checked
create or replace function public.fc_news_live(field text) returns jsonb
language sql stable security definer set search_path to '' as $$
 select jsonb_build_object('up',(select max(x.at) from first_class.news_feed x),'l',coalesce((
  select jsonb_agg(q.v||jsonb_build_object('id',q.id,'at',q.at,'f',q.full_) order by q.at desc) from (
   select * from (select distinct on(i.k) i.id,i.v,i.at,i.body is not null full_ from first_class.news_item i where i.f@>array[left(fc_news_live.field,12)] order by i.k,(i.body is not null) desc,i.at desc) d
   order by d.at desc limit 50) q),'[]'::jsonb)) $$;

create or replace function public.fc_news_story(story text) returns text
language sql stable security definer set search_path to '' as $$ select i.body from first_class.news_item i where i.id=fc_news_story.story $$;

-- the story of the day is now chosen for more fields at a time
create or replace function public.fc_news_need(fields text[]) returns table(field text,seen text[])
language sql stable security definer set search_path to '' as $$
 select f, array(select n.v->>'u' from first_class.news n where n.field=f)
 from unnest(fields) f
 where not exists(select 1 from first_class.news n where n.field=f and n.day=(now() at time zone 'utc')::date)
 order by random() limit 5 $$;

revoke all on function public.fc_news_next(text[],int),public.fc_news_add(jsonb),public.fc_news_live(text),public.fc_news_story(text),public.fc_news_need(text[]) from public,anon,authenticated;
grant execute on function public.fc_news_next(text[],int),public.fc_news_add(jsonb),public.fc_news_need(text[]) to service_role;
grant execute on function public.fc_news_live(text),public.fc_news_story(text) to anon,service_role;
