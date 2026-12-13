begin;
alter table familybridge.members drop constraint members_pkey;
alter table familybridge.members add primary key(user_id,circle_id);
create unique index one_organized_circle on familybridge.members(user_id) where slot=0;
create or replace function familybridge.trial_customer() returns text language sql stable security definer set search_path='' as $$
 select b.customer_id from familybridge.members m join familybridge.trials t using(circle_id)
 join familybridge.billing_customers b on b.user_id=t.user_id
 where m.circle_id=nullif(current_setting('familybridge.circle',true),'')::uuid and m.user_id=current_setting('familybridge.uid',true)::uuid
$$;
create or replace function familybridge.play_owner() returns table(token text,account text,expires timestamptz,verified timestamptz)
 language sql security definer stable set search_path='' as $$
 select p.token,p.account,p.expires,p.verified from familybridge.play_orders p
 join familybridge.trials t on p.user_id=t.user_id
 join familybridge.members m on m.circle_id=t.circle_id
 where m.circle_id=nullif(current_setting('familybridge.circle',true),'')::uuid and m.user_id=current_setting('familybridge.uid',true)::uuid
$$;
commit;
