-- Private past-paper packs. A pack opens only with its code. The questions are never kept in this repository.
create table if not exists first_class.bank(
 hash bytea primary key,            -- sha256 of the code, so the code itself is not stored
 v int not null default 1,
 data jsonb not null default '{}'::jsonb,
 put_hash bytea,                    -- sha256 of a one-time upload code. Null means nobody can upload
 updated_at timestamptz not null default now());
alter table first_class.bank enable row level security;
revoke all on first_class.bank from anon, authenticated;

create or replace function public.fc_bank(code text, have integer default 0)
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
declare r first_class.bank;
begin
 if code is null or length(code) not between 12 and 40 then return null; end if;
 select * into r from first_class.bank b where b.hash=sha256(convert_to(fc_bank.code,'UTF8'));
 if not found or r.data='{}'::jsonb then return null; end if;
 if r.v=have then return jsonb_build_object('same',true); end if;
 return r.data||jsonb_build_object('v',r.v);
end $function$;

-- The upload code works once: a good upload clears it.
create or replace function public.fc_bank_put(code text, put text, data jsonb)
 returns text language plpgsql security definer set search_path to ''
as $function$
begin
 if code is null or put is null or data is null or length(code)>40 or length(put)>80 or pg_column_size(data)>3000000 or jsonb_typeof(data->'sets') is distinct from 'array' then return 'bad'; end if;
 update first_class.bank b set data=fc_bank_put.data, v=b.v+1, put_hash=null, updated_at=now()
  where b.hash=sha256(convert_to(fc_bank_put.code,'UTF8')) and b.put_hash=sha256(convert_to(fc_bank_put.put,'UTF8'));
 return case when found then 'ok' else 'none' end;
end $function$;
revoke all on function public.fc_bank(text,integer), public.fc_bank_put(text,text,jsonb) from public;
grant execute on function public.fc_bank(text,integer), public.fc_bank_put(text,text,jsonb) to anon, authenticated;
