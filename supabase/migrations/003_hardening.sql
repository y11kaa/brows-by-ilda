-- brows by ilda — security hardening.
--  * the panel no longer sends the password with every action: signing in returns a random session token
--    (only its sha-256 is stored), valid 30 days, revocable, refreshed on use.
--  * the first password is chosen by ilda herself through a single-use setup code (only its hash is stored).
--  * failed sign-ins are limited per ip (5 per 15 min) and site-wide (30 per hour) — a signed-in ilda is never locked out.
--  * visit requests are limited per ip (3 per 10 min) as well as site-wide.
--  * old personal data is removed automatically after 180 days.

-- ---------- helpers ----------
create or replace function public.client_ip() returns text
language sql stable set search_path = public as $$
  select coalesce(
    nullif(split_part(coalesce(
      current_setting('request.headers', true)::json ->> 'cf-connecting-ip',
      current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1), ''),
    'unknown')
$$;
create or replace function public.ip_hash() returns text
language sql stable set search_path = public, extensions as $$
  select encode(digest('bbi:' || client_ip(), 'sha256'), 'hex')
$$;

-- ---------- tables ----------
alter table public.studio_secret alter column hash drop not null;
alter table public.studio_secret add column if not exists setup_hash text;
alter table public.studio_secret add column if not exists setup_expires timestamptz;

alter table public.studio_login_attempts add column if not exists ip_hash text;
create index if not exists studio_login_attempts_ip on public.studio_login_attempts (ip_hash, at);

create table if not exists public.studio_sessions (
  token_hash   text primary key,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '30 days',
  last_used_at timestamptz not null default now()
);
alter table public.studio_sessions enable row level security;
revoke all on public.studio_sessions from anon, authenticated;

alter table public.bookings add column if not exists ip_hash text;
create index if not exists bookings_ip_created on public.bookings (ip_hash, created_at);

-- ---------- sign-in throttling ----------
create or replace function public.studio_locked() returns text
language sql stable security definer set search_path = public as $$
  select case
    when (select count(*) from studio_login_attempts where not ok and ip_hash = ip_hash() and at > now() - interval '15 minutes') >= 5
      then 'shumë përpjekje të gabuara nga kjo pajisje. provoni përsëri pas 15 minutash.'
    when (select count(*) from studio_login_attempts where not ok and at > now() - interval '1 hour') >= 30
      then 'paneli është mbyllur përkohësisht për siguri. provoni përsëri pas pak.'
  end
$$;
create or replace function public.studio_fail() returns void
language sql volatile security definer set search_path = public as $$
  insert into studio_login_attempts (ok, ip_hash) values (false, ip_hash());
  delete from studio_login_attempts where at < now() - interval '2 days';
$$;

-- ---------- sessions ----------
create or replace function public.studio_new_session() returns json
language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_token text := encode(gen_random_bytes(32), 'hex'); v_exp timestamptz := now() + interval '30 days';
begin
  insert into studio_sessions (token_hash, expires_at) values (encode(digest(v_token, 'sha256'), 'hex'), v_exp);
  delete from studio_sessions where expires_at < now();
  return json_build_object('token', v_token, 'expires_at', v_exp);
end;
$$;
-- true when the token is a live session; slides the expiry forward on use
create or replace function public.studio_session_ok(p_token text) returns boolean
language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_hash text;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return false; end if;
  v_hash := encode(digest(p_token, 'sha256'), 'hex');
  update studio_sessions set last_used_at = now(), expires_at = greatest(expires_at, now() + interval '30 days')
   where token_hash = v_hash and expires_at > now();
  return found;
end;
$$;

-- ---------- sign in / set up / sign out ----------
create or replace function public.studio_login(p_pass text) returns json
language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_lock text := studio_locked(); v_hash text;
begin
  if v_lock is not null then return json_build_object('error', v_lock, 'auth', false); end if;
  select hash into v_hash from studio_secret where id = 1;
  if v_hash is null then
    return json_build_object('error', 'paneli nuk është aktivizuar ende. përdorni kodin e aktivizimit.', 'auth', false, 'setup', true);
  end if;
  if p_pass is null or length(p_pass) > 200 or crypt(p_pass, v_hash) <> v_hash then
    perform studio_fail();
    return json_build_object('error', 'fjalëkalimi nuk është i saktë.', 'auth', false);
  end if;
  return studio_new_session();
end;
$$;

create or replace function public.studio_setup(p_code text, p_new text) returns json
language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_lock text := studio_locked(); s studio_secret;
begin
  if v_lock is not null then return json_build_object('error', v_lock, 'auth', false); end if;
  select * into s from studio_secret where id = 1;
  if s.setup_hash is null or s.setup_expires < now() or p_code is null
     or encode(digest(upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g')), 'sha256'), 'hex') <> s.setup_hash then
    perform studio_fail();
    return json_build_object('error', 'kodi i aktivizimit nuk është i saktë ose ka skaduar.', 'auth', false);
  end if;
  if p_new is null or length(p_new) < 12 or length(p_new) > 200 then
    return json_build_object('error', 'fjalëkalimi duhet të ketë të paktën 12 shkronja.');
  end if;
  update studio_secret set hash = crypt(p_new, gen_salt('bf', 12)), setup_hash = null, setup_expires = null, updated_at = now() where id = 1;
  delete from studio_sessions;
  return studio_new_session();
end;
$$;

create or replace function public.studio_logout(p_token text, p_everywhere boolean default false) returns json
language plpgsql volatile security definer set search_path = public, extensions as $$
begin
  if not studio_session_ok(p_token) then return json_build_object('ok', true); end if;
  if p_everywhere then delete from studio_sessions;
  else delete from studio_sessions where token_hash = encode(digest(p_token, 'sha256'), 'hex'); end if;
  return json_build_object('ok', true);
end;
$$;

-- ---------- panel actions (token based) ----------
drop function if exists public.studio_change_password(text, text);
drop function if exists public.studio_bookings(text);
drop function if exists public.studio_set_status(text, bigint, text);
drop function if exists public.studio_check(text);

create or replace function public.studio_bookings(p_token text) returns json
language plpgsql volatile security definer set search_path = public as $$
begin
  if not studio_session_ok(p_token) then return json_build_object('error', 'hyni përsëri.', 'auth', false); end if;
  return json_build_object('bookings', coalesce((
    select json_agg(json_build_object(
      'id', id, 'service', service, 'day', day, 'time', time, 'name', name,
      'contact', contact, 'note', note, 'status', status, 'created_at', created_at
    ) order by day, time)
    from bookings where day >= studio_today() - 14
  ), '[]'::json));
end;
$$;

create or replace function public.studio_set_status(p_token text, p_id bigint, p_status text) returns json
language plpgsql volatile security definer set search_path = public as $$
declare v_row bookings;
begin
  if not studio_session_ok(p_token) then return json_build_object('error', 'hyni përsëri.', 'auth', false); end if;
  if p_status not in ('pending', 'confirmed', 'declined', 'cancelled') then
    raise exception 'status i pavlefshëm.' using errcode = 'P0001';
  end if;
  begin
    update bookings set status = p_status where id = p_id returning * into v_row;
  exception when unique_violation then
    raise exception 'kjo orë është zënë tashmë nga një kërkesë tjetër.' using errcode = '23505';
  end;
  if v_row.id is null then raise exception 'kërkesa nuk u gjet.' using errcode = 'P0001'; end if;
  return json_build_object('id', v_row.id, 'status', v_row.status);
end;
$$;

-- needs the current password too; signs out every other device
create or replace function public.studio_change_password(p_token text, p_old text, p_new text) returns json
language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_hash text;
begin
  if not studio_session_ok(p_token) then return json_build_object('error', 'hyni përsëri.', 'auth', false); end if;
  if studio_locked() is not null then return json_build_object('error', studio_locked()); end if;
  select hash into v_hash from studio_secret where id = 1;
  if p_old is null or crypt(p_old, v_hash) <> v_hash then
    perform studio_fail();
    return json_build_object('error', 'fjalëkalimi aktual nuk është i saktë.');
  end if;
  if p_new is null or length(p_new) < 12 or length(p_new) > 200 then
    return json_build_object('error', 'fjalëkalimi i ri duhet të ketë të paktën 12 shkronja.');
  end if;
  update studio_secret set hash = crypt(p_new, gen_salt('bf', 12)), updated_at = now() where id = 1;
  delete from studio_sessions where token_hash <> encode(digest(p_token, 'sha256'), 'hex');
  return json_build_object('ok', true);
end;
$$;

-- ---------- visit requests: per-ip limit + data retention ----------
create or replace function public.bookings_flood_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.ip_hash := ip_hash();
  if (select count(*) from bookings where ip_hash = new.ip_hash and created_at > now() - interval '10 minutes') >= 3 then
    raise exception 'keni dërguar disa kërkesa radhazi. provoni përsëri pas pak.' using errcode = 'P0001', hint = 'busy';
  end if;
  if (select count(*) from bookings where created_at > now() - interval '10 minutes') >= 15 then
    raise exception 'shumë kërkesa për momentin. provoni përsëri pas pak.' using errcode = 'P0001', hint = 'busy';
  end if;
  -- keep personal data no longer than needed
  delete from bookings where day < current_date - 180;
  return new;
end;
$$;

-- ---------- permissions: only the intended entry points are callable ----------
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.booking_taken(date),
  public.request_booking(text, date, text, text, text, text, text),
  public.studio_login(text),
  public.studio_setup(text, text),
  public.studio_logout(text, boolean),
  public.studio_bookings(text),
  public.studio_set_status(text, bigint, text),
  public.studio_change_password(text, text, text)
to anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- cancel the old password (it was shared in a chat); ilda sets her own with a setup code
update public.studio_secret set hash = null where id = 1;
delete from public.studio_login_attempts;
