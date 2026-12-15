-- brows by ilda — visit requests stored in Supabase.
-- The website (static, on GitHub Pages) talks to two functions only:
--   booking_taken(day)      -> which times are held that day (no personal data)
--   request_booking(...)    -> validates and stores a request as 'pending'
-- The table itself is closed to the public: nobody can read or list bookings from the browser.

create table if not exists public.bookings (
  id          bigint generated always as identity primary key,
  service     text not null,
  day         date not null,
  time        text not null,
  name        text not null,
  contact     text not null,
  note        text not null default '',
  status      text not null default 'pending'
              check (status in ('pending', 'confirmed', 'declined', 'cancelled')),
  created_at  timestamptz not null default now()
);

-- one active request per exact slot
create unique index if not exists bookings_active_slot
  on public.bookings (day, time) where status in ('pending', 'confirmed');

alter table public.bookings enable row level security;   -- no policies: closed to anon/authenticated
revoke all on public.bookings from anon, authenticated;

-- the studio menu and opening rules (keep in sync with public/script.js)
create or replace function public.booking_services() returns text[]
language sql immutable set search_path = public as $$
  select array['shape','shape-tint','lamination','combo','lash-lift','lam-lash','face-wax']
$$;
create or replace function public.booking_times() returns text[]
language sql immutable set search_path = public as $$
  select array['10:00','11:30','13:00','14:30','16:00','17:30']
$$;

create or replace function public.studio_today() returns date
language sql stable set search_path = public as $$ select (now() at time zone 'Europe/Belgrade')::date $$;

-- which times are already held on a day
create or replace function public.booking_taken(p_day date)
returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'day', p_day,
    'times', to_json(booking_times()),
    'taken', coalesce((select json_agg(b.time order by b.time) from bookings b
                       where b.day = p_day and b.status in ('pending', 'confirmed')), '[]'::json)
  )
$$;

-- validates and stores a visit request. messages are in Albanian: the site shows them as they are.
create or replace function public.request_booking(
  p_service text, p_day date, p_time text, p_name text, p_contact text,
  p_note text default '', p_website text default ''
) returns json
language plpgsql volatile security definer set search_path = public as $$
declare
  v_name    text := btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]]', '', 'g'));
  v_contact text := btrim(regexp_replace(coalesce(p_contact, ''), '[[:cntrl:]]', '', 'g'));
  v_note    text := btrim(regexp_replace(coalesce(p_note, ''), '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', '', 'g'));
  v_today   date := studio_today();
  v_is_mail boolean;
  v_id      bigint;
begin
  -- honeypot: real people leave it empty; answer calmly and store nothing
  if coalesce(p_website, '') <> '' then
    return json_build_object('status', 'pending');
  end if;

  if p_service is null or not (p_service = any (booking_services())) then
    raise exception 'zgjidhni një trajtim.' using errcode = 'P0001', hint = 'service';
  end if;
  if p_day is null or p_day <= v_today then
    raise exception 'zgjidhni një ditë nga nesër e tutje.' using errcode = 'P0001', hint = 'day';
  end if;
  if p_day > v_today + 60 then
    raise exception 'mund të rezervoni deri në 60 ditë përpara.' using errcode = 'P0001', hint = 'day';
  end if;
  if extract(dow from p_day) = 0 then
    raise exception 'studioja është e mbyllur të dielën.' using errcode = 'P0001', hint = 'day';
  end if;
  if p_time is null or not (p_time = any (booking_times())) then
    raise exception 'zgjidhni një orë.' using errcode = 'P0001', hint = 'time';
  end if;
  if length(v_name) < 1 then
    raise exception 'shkruani emrin tuaj.' using errcode = 'P0001', hint = 'name';
  end if;
  if length(v_name) > 80 then
    raise exception 'emri është shumë i gjatë.' using errcode = 'P0001', hint = 'name';
  end if;

  v_is_mail := v_contact ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$';
  if not v_is_mail and not (v_contact ~ '^\+?[0-9 ().-]{6,20}$' and length(regexp_replace(v_contact, '\D', '', 'g')) >= 6) then
    raise exception 'shkruani një email ose numër telefoni të vlefshëm.' using errcode = 'P0001', hint = 'contact';
  end if;
  if v_is_mail then v_contact := lower(v_contact); end if;
  if length(v_note) > 600 then
    raise exception 'shënimi është shumë i gjatë.' using errcode = 'P0001', hint = 'note';
  end if;

  -- a person can hold at most 3 upcoming requests
  if (select count(*) from bookings
      where contact = v_contact and day >= v_today and status in ('pending', 'confirmed')) >= 3 then
    raise exception 'keni tashmë disa kërkesa në pritje. ilda do t’ju kontaktojë së shpejti.' using errcode = 'P0001', hint = 'contact';
  end if;

  begin
    insert into bookings (service, day, time, name, contact, note)
    values (p_service, p_day, p_time, v_name, v_contact, v_note)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'kjo orë sapo u zu. ju lutemi zgjidhni një orë tjetër.' using errcode = '23505', hint = 'time';
  end;

  return json_build_object('id', v_id, 'status', 'pending', 'service', p_service, 'day', p_day, 'time', p_time);
end;
$$;

-- only these two functions are callable from the website
revoke execute on function public.request_booking(text, date, text, text, text, text, text) from public;
revoke execute on function public.booking_taken(date) from public;
grant execute on function public.request_booking(text, date, text, text, text, text, text) to anon, authenticated;
grant execute on function public.booking_taken(date) to anon, authenticated;

-- flood guard: at most 15 new requests in any 10 minutes, across the whole site
create index if not exists bookings_created_at on public.bookings (created_at);
create or replace function public.bookings_flood_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from bookings where created_at > now() - interval '10 minutes') >= 15 then
    raise exception 'shumë kërkesa për momentin. provoni përsëri pas pak.' using errcode = 'P0001', hint = 'busy';
  end if;
  return new;
end;
$$;
revoke execute on function public.bookings_flood_guard() from public, anon, authenticated;
drop trigger if exists bookings_flood_guard on public.bookings;
create trigger bookings_flood_guard before insert on public.bookings
  for each row execute function public.bookings_flood_guard();
