begin;
create table familybridge.billing_customers (
 user_id uuid primary key references auth.users(id) on delete cascade,
 customer_id text unique not null check (customer_id ~ '^cus_[A-Za-z0-9]+$')
);
alter table familybridge.billing_customers enable row level security;
revoke all on familybridge.billing_customers from public,anon,authenticated,service_role;
grant select,insert on familybridge.billing_customers to familybridge_server;
create policy own_billing on familybridge.billing_customers for select to familybridge_server
 using(user_id=current_setting('familybridge.uid',true)::uuid);
create policy link_billing on familybridge.billing_customers for insert to familybridge_server
 with check(user_id=current_setting('familybridge.uid',true)::uuid);
commit;
