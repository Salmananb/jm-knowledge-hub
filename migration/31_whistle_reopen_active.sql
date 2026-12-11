-- Re-open the active Whistle campaign after removing the deadline field.
--
-- The only remaining switch is the manual "Buka pengiriman pesan" checkbox.
-- Campaigns that were left closed while the old deadline UI was being removed
-- should accept messages again immediately.
--
-- Run after migration 30.

update public.whistle_campaigns
   set is_open = true
 where active
   and is_open = false;
