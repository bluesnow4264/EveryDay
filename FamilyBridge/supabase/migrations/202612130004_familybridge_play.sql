begin;
create table familybridge.play_checkouts(
 user_id uuid primary key references auth.users on delete cascade,
 reserved_until timestamptz not null
);
alter table familybridge.play_checkouts enable row level security;
revoke all on familybridge.play_checkouts from public,anon,authenticated,service_role;
grant select,insert,update,delete on familybridge.play_checkouts to familybridge_server;
create policy own_checkout on familybridge.play_checkouts for all to familybridge_server
 using(user_id=current_setting('familybridge.uid',true)::uuid)
 with check(user_id=current_setting('familybridge.uid',true)::uuid);
create table familybridge.play_orders(
 user_id uuid primary key references auth.users on delete cascade,
 token text unique not null, account text not null, expires timestamptz not null, verified timestamptz not null default now()
);
alter table familybridge.play_orders enable row level security;
revoke all on familybridge.play_orders from public,anon,authenticated,service_role;
grant select,insert,update on familybridge.play_orders to familybridge_server;
create policy own_order on familybridge.play_orders for all to familybridge_server
 using(user_id=current_setting('familybridge.uid',true)::uuid)
 with check(user_id=current_setting('familybridge.uid',true)::uuid);
create function familybridge.play_owner() returns table(token text,account text,expires timestamptz,verified timestamptz)
 language sql security definer stable set search_path='' as $$
 select p.token,p.account,p.expires,p.verified from familybridge.play_orders p
 join familybridge.trials t on p.user_id=t.user_id
 join familybridge.members m on m.circle_id=t.circle_id
 where m.user_id=current_setting('familybridge.uid',true)::uuid
$$;
revoke all on function familybridge.play_owner() from public,anon,authenticated,service_role;
grant execute on function familybridge.play_owner() to familybridge_server;
create policy play_start on familybridge.trials for insert to familybridge_server with check(
 user_id=current_setting('familybridge.uid',true)::uuid and ends_at<=now() and
 exists(select from familybridge.members m where m.circle_id=trials.circle_id and slot=0) and
 exists(select from familybridge.play_orders where expires>now()));
commit;
