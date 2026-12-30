-- One story a day for each field of study. Only headlines, links and short summaries from public news feeds.
create table if not exists first_class.news(
 field text not null check(length(field) between 2 and 12),
 day date not null default (now() at time zone 'utc')::date,
 v jsonb not null check(length(v::text)<=2000),
 primary key(field,day));
alter table first_class.news enable row level security;
revoke all on first_class.news from anon,authenticated;

create or replace function public.fc_news_need(fields text[]) returns table(field text,seen text[])
language sql stable security definer set search_path to '' as $$
 select f, array(select n.v->>'u' from first_class.news n where n.field=f)
 from unnest(fields) f
 where not exists(select 1 from first_class.news n where n.field=f and n.day=(now() at time zone 'utc')::date)
 order by random() limit 2 $$;

create or replace function public.fc_news_put(field text,v jsonb) returns text
language plpgsql security definer set search_path to '' as $$
begin
 delete from first_class.news n where n.day<(now() at time zone 'utc')::date-45;
 insert into first_class.news(field,v) values(fc_news_put.field,fc_news_put.v) on conflict do nothing;
 return 'ok';
end $$;

-- what a student sees: the newest five for one field
create or replace function public.fc_news(field text) returns jsonb
language sql stable security definer set search_path to '' as $$
 select coalesce(jsonb_agg(x.v||jsonb_build_object('day',x.day) order by x.day desc),'[]'::jsonb)
 from (select n.v,n.day from first_class.news n where n.field=left(fc_news.field,12) order by n.day desc limit 5) x $$;

revoke all on function public.fc_news_need(text[]),public.fc_news_put(text,jsonb),public.fc_news(text) from public,anon,authenticated;
grant execute on function public.fc_news_need(text[]),public.fc_news_put(text,jsonb) to service_role;
grant execute on function public.fc_news(text) to anon,service_role;
