-- Apply once, only to a new dedicated ANCHOR Supabase project.
begin;
create schema anchor_private;
revoke all on schema anchor_private from public, anon, authenticated;
grant usage on schema anchor_private to authenticated;

create table anchor_private.allowed_domains (
 domain text primary key check (length(domain)<=253 and domain ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?([.][a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$')
);
alter table anchor_private.allowed_domains enable row level security;
revoke all on anchor_private.allowed_domains from public, anon, authenticated;

create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 email text unique not null,
 full_name text not null default '',
 team text not null default '',
 role text not null default 'learner' check(role in ('learner','reviewer','admin')),
 created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
grant select, update(role) on public.profiles to authenticated;

-- Boolean check only. No API caller can edit or list the private table.
create function public.anchor_allowed(address text) returns boolean
language sql stable security definer set search_path = '' as $$
 select exists(select 1 from anchor_private.allowed_domains d
 where length(address)<=254 and address ~ '^[^@[:space:]]+@[^@[:space:]]+$'
 and lower(split_part(address,'@',2))=d.domain)
$$;
revoke all on function public.anchor_allowed(text) from public,anon,authenticated;
grant execute on function public.anchor_allowed(text) to anon,authenticated;

create function anchor_private.check_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
 if new.email is null or not public.anchor_allowed(new.email)
    or new.is_anonymous is true then
   raise exception 'Approved passwordless staff account required';
 end if;
 if tg_op='UPDATE' and lower(new.email) is distinct from lower(old.email) then
   raise exception 'Account email cannot be reassigned';
 end if;
 return new;
end $$;
create trigger anchor_check before insert or update of email on auth.users
for each row execute function anchor_private.check_signup();

create function anchor_private.new_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
 insert into public.profiles(id,email,role) values(new.id,lower(new.email),'learner');
 return new;
end $$;
create trigger anchor_profile after insert on auth.users
for each row execute function anchor_private.new_profile();
revoke all on function anchor_private.new_profile(),anchor_private.check_signup() from public,anon,authenticated;

-- Read the current role, never user-editable JWT metadata. Resolve as owner to avoid recursive policies.
create function anchor_private.current_role_name() returns text
language sql stable security definer set search_path = '' as $$
 select p.role from public.profiles p join auth.users u on u.id=p.id
 join auth.sessions s on s.user_id=u.id and s.id::text=(auth.jwt()->>'session_id')
 where p.id=auth.uid() and u.email_confirmed_at is not null
 and (u.banned_until is null or u.banned_until<=now())
 and (s.not_after is null or s.not_after>now())
 and lower(u.email)=p.email and public.anchor_allowed(p.email)
$$;
revoke all on function anchor_private.current_role_name() from public,anon,authenticated;
grant execute on function anchor_private.current_role_name() to authenticated;
create policy read_profiles on public.profiles for select to authenticated
 using ((select anchor_private.current_role_name()) in ('reviewer','admin')
 or (id=(select auth.uid()) and (select anchor_private.current_role_name())='learner'));
create policy manage_roles on public.profiles for update to authenticated
 using ((select anchor_private.current_role_name())='admin' and id<>(select auth.uid()))
 with check ((select anchor_private.current_role_name())='admin' and id<>(select auth.uid()));
commit;
