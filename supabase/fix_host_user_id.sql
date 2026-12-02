-- Riverstead: repair hosted online games saved without the host's account (Dec 2, 2026)
-- Bug (Nov 10 - Dec 2, fixed in commit 592f43d, ?v=20261202b): the host saved both sides in one insert;
-- the guest's row said user_id null, so the client sent null for the host's row too.
-- Gives each lost host row (online, side 0, no account) to the one account that has used the same player name.
-- Run the preview first. Safe to run again.

-- Preview
with names as (
  select player_name, min(user_id::text)::uuid as uid
  from public.deck_results where user_id is not null
  group by player_name having count(distinct user_id) = 1)
select r.id, r.created_at, r.player_name, r.result, r.rounds, n.uid
from public.deck_results r join names n using (player_name)
where r.mode = 'online' and r.side = 0 and r.user_id is null and r.created_at >= '2026-11-10'
order by r.created_at;

-- Repair
with names as (
  select player_name, min(user_id::text)::uuid as uid
  from public.deck_results where user_id is not null
  group by player_name having count(distinct user_id) = 1)
update public.deck_results r set user_id = n.uid
from names n
where r.player_name = n.player_name
  and r.mode = 'online' and r.side = 0 and r.user_id is null and r.created_at >= '2026-11-10';
