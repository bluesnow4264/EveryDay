-- Only the current circle organizer may invalidate links or retire a membership.
-- The app server supplies a validated replacement snapshot for member removal.
begin;
create function familybridge.restrict_access(expected integer, target integer, replacement jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare cid uuid; current_revision integer; affected integer;
begin
 select circle_id into cid from familybridge.members
 where user_id=current_setting('familybridge.uid')::uuid and slot=0;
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
