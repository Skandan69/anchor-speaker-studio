-- Run after a learner, reviewer and admin have each signed in and are still signed in.
-- Test changes are rolled back. No email addresses or tokens appear in results.
begin;
do $$
declare
  r record;
  total int;
  visible int;
  touched int;
  tested int := 0;
  target uuid;
begin
  select count(*) into total from public.profiles;
  select id into target from public.profiles where role='learner' limit 1;
  if not (select relrowsecurity from pg_class where oid='public.profiles'::regclass)
     or not (select relrowsecurity from pg_class where oid='anchor_private.allowed_domains'::regclass)
     or has_table_privilege('anon','public.profiles','SELECT')
     or has_column_privilege('authenticated','public.profiles','email','UPDATE') then
    raise exception 'Check profile privileges and RLS';
  end if;
  for r in select distinct on(p.role) p.id,p.role,s.id as sid
      from public.profiles p join auth.sessions s on s.user_id=p.id
      where public.anchor_allowed(p.email) order by p.role,s.created_at desc loop
    perform set_config('request.jwt.claims',json_build_object('sub',r.id,'role','authenticated','session_id',r.sid)::text,true);
    set local role authenticated;
    select count(*) into visible from public.profiles;
    if visible <> (case when r.role='learner' then 1 else total end) then
      raise exception 'Unexpected visible rows for %',r.role;
    end if;
    update public.profiles set role='admin' where id=r.id;
    get diagnostics touched=row_count;
    if touched<>0 then raise exception 'Self-edit was allowed'; end if;
    update public.profiles set role='reviewer' where id=target;
    get diagnostics touched=row_count;
    if touched<>(case when r.role='admin' then 1 else 0 end) then
      raise exception 'Role edit check failed for %',r.role;
    end if;
    reset role;
    update public.profiles set role='learner' where id=target;
    tested:=tested+1;
  end loop;
  if tested<>3 then raise exception 'Sign in with all three roles first';end if;
end $$;
select 'Checks passed. Temporary edits rolled back.' as result;
rollback;
