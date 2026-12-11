-- Whistle campaigns are intentionally open-ended.
--
-- The old "Tutup pengiriman" input caused campaigns to close as soon as the
-- chosen datetime passed, which looked like a broken send form. The field is
-- gone from the admin UI; this trigger also clears any legacy deadline so an
-- older cached client cannot re-introduce one.
--
-- Run after migration 29.

update public.whistle_campaigns
   set closes_at = null
 where closes_at is not null;

create or replace function public.force_whistle_no_deadline()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.closes_at := null;
  return new;
end;
$$;

drop trigger if exists trg_whistle_no_deadline on public.whistle_campaigns;
create trigger trg_whistle_no_deadline
  before insert or update on public.whistle_campaigns
  for each row execute function public.force_whistle_no_deadline();
