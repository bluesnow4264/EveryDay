begin;
create table familybridge.trials (
 user_id uuid primary key references auth.users(id) on delete cascade,
 circle_id uuid unique references familybridge.circles(id) on delete set null,
 ends_at timestamptz not null default (now()+interval '336 hours'),
 verified_at timestamptz,
 paid boolean not null default false
);
alter table familybridge.trials enable row level security;
revoke all on familybridge.trials from public,anon,authenticated,service_role;
grant select,insert(user_id,circle_id,ends_at,paid,verified_at),update(verified_at,paid) on familybridge.trials to familybridge_server;
create policy trial_read on familybridge.trials for select to familybridge_server using (
 user_id=current_setting('familybridge.uid',true)::uuid or
 exists(select from familybridge.members m where m.circle_id=trials.circle_id));
create policy trial_start on familybridge.trials for insert to familybridge_server with check (
 ends_at<=now()+interval '336 hours' and
 (not paid or (ends_at<=now() and exists(select from familybridge.billing_customers))) and
 user_id=current_setting('familybridge.uid',true)::uuid and
 exists(select from familybridge.members m where m.circle_id=trials.circle_id and slot=0));
create policy trial_verify on familybridge.trials for update to familybridge_server using (
 exists(select from familybridge.members m where m.circle_id=trials.circle_id));
-- Only the trusted backend can resolve the payer for its current circle.
create function familybridge.trial_customer() returns text language sql stable security definer set search_path='' as $$
 select b.customer_id from familybridge.members m join familybridge.trials t using(circle_id)
 join familybridge.billing_customers b on b.user_id=t.user_id
 where m.user_id=current_setting('familybridge.uid',true)::uuid
$$;
revoke all on function familybridge.trial_customer() from public,anon,authenticated,service_role;
grant execute on function familybridge.trial_customer() to familybridge_server;
commit;
