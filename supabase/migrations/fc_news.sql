-- One story a day for each field of study. Only headlines, links and short summaries from public news feeds.
create table if not exists first_class.news(
 field text not null check(length(field) between 2 and 12),
 day date not null default (now() at time zone 'utc')::date,
 v jsonb not null check(length(v::text)<=4000),
 body text check(length(body)<=60000),
 primary key(field,day));
alter table first_class.news enable row level security;
revoke all on first_class.news from anon,authenticated;

create or replace function public.fc_news_need(fields text[]) returns table(field text,seen text[])
language sql stable security definer set search_path to '' as $$
 select f, array(select n.v->>'u' from first_class.news n where n.field=f)
 from unnest(fields) f
 where not exists(select 1 from first_class.news n where n.field=f and n.day=(now() at time zone 'utc')::date)
 order by random() limit 2 $$;

create or replace function public.fc_news_put(field text,v jsonb,body text default null) returns text
language plpgsql security definer set search_path to '' as $$
begin
 delete from first_class.news n where n.day<(now() at time zone 'utc')::date-45;
 -- only the newest full articles are kept, so the shared database stays small
 update first_class.news n set body=null where n.body is not null and n.day<(now() at time zone 'utc')::date-7;
 insert into first_class.news(field,v,body) values(fc_news_put.field,fc_news_put.v,fc_news_put.body) on conflict do nothing;
 return 'ok';
end $$;

-- what a student sees: the newest five for one field
create or replace function public.fc_news(field text) returns jsonb
language sql stable security definer set search_path to '' as $$
 select coalesce(jsonb_agg(x.v||jsonb_build_object('day',x.day,'f',x.f) order by x.day desc),'[]'::jsonb)
 from (select n.v,n.day,n.body is not null f from first_class.news n where n.field=left(fc_news.field,12) order by n.day desc limit 5) x $$;

-- one full article
create or replace function public.fc_story(field text,day date) returns text
language sql stable security definer set search_path to '' as $$
 select n.body from first_class.news n where n.field=left(fc_story.field,12) and n.day=fc_story.day $$;

revoke all on function public.fc_news_need(text[]),public.fc_news_put(text,jsonb,text),public.fc_news(text),public.fc_story(text,date) from public,anon,authenticated;
grant execute on function public.fc_news_need(text[]),public.fc_news_put(text,jsonb,text) to service_role;
grant execute on function public.fc_news(text),public.fc_story(text,date) to anon,service_role;
