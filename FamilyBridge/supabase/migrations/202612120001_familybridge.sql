-- Apply once as project postgres. Set a strong role password separately.
begin;
create role familybridge_server login noinherit nosuperuser nocreatedb nocreaterole nobypassrls;
create schema familybridge;
revoke all on schema familybridge from public,anon,authenticated,service_role;
grant usage on schema familybridge to familybridge_server;

create table familybridge.circles (
 id uuid primary key default gen_random_uuid(),
 state jsonb not null check (jsonb_typeof(state)='object'),
 revision integer not null default 1,
 updated_at timestamptz not null default now()
);
create table familybridge.members (
 user_id uuid primary key references auth.users(id) on delete cascade,
 circle_id uuid not null references familybridge.circles(id) on delete cascade,
 slot integer not null check (slot>=0),
 unique(circle_id,slot)
);
create table familybridge.invites (
 digest text primary key,
 circle_id uuid not null references familybridge.circles(id) on delete cascade,
 expires_at timestamptz not null default now()+interval '24 hours'
);
create index invites_circle on familybridge.invites(circle_id);

-- No Supabase API role has access. Only the app server sets the transaction identity.
alter table familybridge.members enable row level security;
alter table familybridge.circles enable row level security;
alter table familybridge.invites enable row level security;
revoke all on all tables in schema familybridge from public,anon,authenticated,service_role;
grant select on familybridge.members to familybridge_server;
grant insert on familybridge.invites to familybridge_server;
grant select,update on familybridge.circles to familybridge_server;

create policy own_membership on familybridge.members for select to familybridge_server
 using(user_id=current_setting('familybridge.uid',true)::uuid);

create policy active_circle on familybridge.circles for select to familybridge_server
 using(exists(select 1 from familybridge.members m where m.circle_id=id));

create policy edit_circle on familybridge.circles for update to familybridge_server
 using(exists(select 1 from familybridge.members m where m.circle_id=id));
create policy owner_invites on familybridge.invites for insert to familybridge_server
 with check(exists(select 1 from familybridge.members m where m.circle_id=invites.circle_id and slot=0));
create function familybridge.create_circle(p_state jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare cid uuid;
begin
 insert into familybridge.circles(state) values(p_state) returning id into cid;
 insert into familybridge.members values(current_setting('familybridge.uid')::uuid,cid,0);
end $$;
revoke all on function familybridge.create_circle(jsonb) from public,anon,authenticated,service_role;
grant execute on function familybridge.create_circle(jsonb) to familybridge_server;

-- A locked claim assigns a stable slot before the new member can see the state.
create function familybridge.join_circle(p_name text) returns void
language plpgsql security definer set search_path='' as $$
declare cid uuid; pos integer;
begin
 delete from familybridge.invites where digest=current_setting('familybridge.invite',true)
 and expires_at>now() returning circle_id into cid;
 if cid is null then raise exception 'Invalid invitation' using errcode='FB001'; end if;
 select jsonb_array_length(state->'people') into pos from familybridge.circles where id=cid for update;
 insert into familybridge.members values(current_setting('familybridge.uid')::uuid,cid,pos);
 update familybridge.circles set state=jsonb_set(state,'{people}',(state->'people')||jsonb_build_array(p_name)),
 revision=revision+1,updated_at=now() where id=cid;
end $$;
revoke all on function familybridge.join_circle(text) from public,anon,authenticated,service_role;
grant execute on function familybridge.join_circle(text) to familybridge_server;
commit;
