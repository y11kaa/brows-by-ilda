-- brows by ilda — private studio panel (public/paneli/).
-- Ilda signs in with one studio password; no Supabase account needed.
-- The password is stored only as a bcrypt hash. Repeated wrong guesses lock the panel for 15 minutes.

create table if not exists public.studio_secret (
  id    int primary key default 1 check (id = 1),
  hash  text not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.studio_login_attempts (
  at  timestamptz not null default now(),
  ok  boolean not null
);
create index if not exists studio_login_attempts_at on public.studio_login_attempts (at);
alter table public.studio_secret enable row level security;
alter table public.studio_login_attempts enable row level security;
revoke all on public.studio_secret, public.studio_login_attempts from anon, authenticated;

-- checks the password. returns null when it is right, or a message when it is not.
-- (it returns instead of raising, so the failed attempt is still recorded for the lockout.)
create or replace function public.studio_check(p_pass text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v_hash text;
begin
  if (select count(*) from studio_login_attempts where not ok and at > now() - interval '15 minutes') >= 8 then
    return 'shumë përpjekje të gabuara. provoni përsëri pas 15 minutash.';
  end if;
  select hash into v_hash from studio_secret where id = 1;
  if v_hash is null or p_pass is null or crypt(p_pass, v_hash) <> v_hash then
    insert into studio_login_attempts (ok) values (false);
    return 'fjalëkalimi nuk është i saktë.';
  end if;
  delete from studio_login_attempts where at < now() - interval '1 day';
  return null;
end;
$$;
revoke execute on function public.studio_check(text) from public, anon, authenticated;

-- upcoming requests plus the last 14 days, newest decisions first within a day
create or replace function public.studio_bookings(p_pass text) returns json
language plpgsql security definer set search_path = public as $$
declare v_err text := studio_check(p_pass);
begin
  if v_err is not null then return json_build_object('error', v_err, 'auth', false); end if;
  return json_build_object('bookings', coalesce((
    select json_agg(json_build_object(
      'id', id, 'service', service, 'day', day, 'time', time, 'name', name,
      'contact', contact, 'note', note, 'status', status, 'created_at', created_at
    ) order by day, time)
    from bookings
    where day >= studio_today() - 14
  ), '[]'::json));
end;
$$;

create or replace function public.studio_set_status(p_pass text, p_id bigint, p_status text) returns json
language plpgsql security definer set search_path = public as $$
declare v_row bookings; v_err text := studio_check(p_pass);
begin
  if v_err is not null then return json_build_object('error', v_err, 'auth', false); end if;
  if p_status not in ('pending', 'confirmed', 'declined', 'cancelled') then
    raise exception 'status i pavlefshëm.' using errcode = 'P0001';
  end if;
  begin
    update bookings set status = p_status where id = p_id returning * into v_row;
  exception when unique_violation then
    raise exception 'kjo orë është zënë tashmë nga një kërkesë tjetër.' using errcode = '23505';
  end;
  if v_row.id is null then
    raise exception 'kërkesa nuk u gjet.' using errcode = 'P0001';
  end if;
  return json_build_object('id', v_row.id, 'status', v_row.status);
end;
$$;

create or replace function public.studio_change_password(p_pass text, p_new text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare v_err text := studio_check(p_pass);
begin
  if v_err is not null then return json_build_object('error', v_err, 'auth', false); end if;
  if p_new is null or length(p_new) < 10 then
    raise exception 'fjalëkalimi i ri duhet të ketë të paktën 10 shkronja.' using errcode = 'P0001';
  end if;
  update studio_secret set hash = crypt(p_new, gen_salt('bf', 10)), updated_at = now() where id = 1;
  return json_build_object('ok', true);
end;
$$;

revoke execute on function public.studio_bookings(text), public.studio_set_status(text, bigint, text),
  public.studio_change_password(text, text) from public;
grant execute on function public.studio_bookings(text), public.studio_set_status(text, bigint, text),
  public.studio_change_password(text, text) to anon, authenticated;

-- the first password is set once, outside this file:
--   insert into public.studio_secret (id, hash) values (1, extensions.crypt('<password>', extensions.gen_salt('bf', 10)));
