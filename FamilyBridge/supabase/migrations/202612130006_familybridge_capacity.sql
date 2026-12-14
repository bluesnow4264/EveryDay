begin;
-- Preserve trial history even when the associated circle has been deleted.
alter table familybridge.trials drop constraint trials_pkey;
alter table familybridge.trials add column record_id uuid default gen_random_uuid() primary key;
create index trials_by_organizer on familybridge.trials(user_id);
drop index familybridge.one_organized_circle;
create index organized_circles on familybridge.members(user_id) where slot=0;

create function familybridge.check_capacity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.slot=0 then
  perform pg_advisory_xact_lock(hashtext('join:'||new.user_id::text));
  if (select count(*) from familybridge.members where user_id=new.user_id and slot=0)>=3 then
   raise exception 'Organizer limit reached' using errcode='FB013';
  end if;
 else
  -- Serialize acceptance with joins and removals. Never count invitations or retired slots.
  perform 1 from familybridge.circles where id=new.circle_id for update;
  if (select count(*) from familybridge.members where circle_id=new.circle_id)>=15 then
   raise exception 'Circle full' using errcode='FB015';
  end if;
 end if;
 return new;
end $$;
revoke all on function familybridge.check_capacity() from public,anon,authenticated,service_role;
create trigger member_capacity before insert on familybridge.members
 for each row execute function familybridge.check_capacity();

create or replace function familybridge.restrict_access(expected integer, target integer, replacement jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare cid uuid; current_revision integer; affected integer;
begin
 select circle_id into cid from familybridge.members
 where user_id=current_setting('familybridge.uid')::uuid and slot=0
 and circle_id=nullif(current_setting('familybridge.circle',true),'')::uuid;
 if cid is null then raise exception 'Organizer required' using errcode='FB002'; end if;
 -- Use the same lock order as join_circle. Failure rolls back the deletion.
 delete from familybridge.invites where circle_id=cid;
 get diagnostics affected = row_count;
 select revision into current_revision from familybridge.circles where id=cid for update;
 if current_revision is distinct from expected then
   raise exception 'Circle changed' using errcode='FB003';
 end if;
 if target is not null then
   if target<=0 or replacement is null then raise exception 'Invalid member' using errcode='FB002'; end if;
   delete from familybridge.members where circle_id=cid and slot=target;
   if not found then raise exception 'Member not found' using errcode='FB003'; end if;
   update familybridge.circles set state=replacement,revision=revision+1,updated_at=now() where id=cid;
 end if;
 return affected;
end $$;
revoke all on function familybridge.restrict_access(integer,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function familybridge.restrict_access(integer,integer,jsonb) to familybridge_server;
commit;
