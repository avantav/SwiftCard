create table public.platform_legal_documents (
  kind text not null check (kind in ('terms', 'privacy')),
  version text not null check (version ~ '^[0-9]+[.][0-9]+([.][0-9]+)?$' and length(version) <= 20),
  operator_name text not null,
  operator_address text not null,
  contact_email text not null,
  body text not null check (length(body) between 1 and 60000),
  content_hash text not null,
  is_current boolean not null default true,
  published_by uuid not null references public.staff_profiles(id),
  published_at timestamptz not null default now(),
  primary key (kind, version)
);

create unique index platform_legal_one_current
  on public.platform_legal_documents (kind) where is_current;

alter table public.platform_legal_documents enable row level security;
revoke all on public.platform_legal_documents from anon, authenticated;

create function app.current_platform_legal_documents()
returns table(kind text, version text, body text)
language sql stable security definer set search_path = ''
as $$
  select d.kind, d.version, d.body from public.platform_legal_documents d where d.is_current;
$$;

create function app.publish_platform_legal_release(
  release_version text, operator_name text, operator_address text, contact_email text,
  terms_body text, privacy_body text
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  current_version text;
begin
  if not exists (select 1 from public.staff_profiles where id = actor and role = 'SUPERADMIN' and status = 'ACTIVE') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('platform-legal-release', 0));
  select d.version into current_version from public.platform_legal_documents d where kind = 'terms' and is_current;
  if release_version is null or release_version !~ '^[0-9]{1,5}[.][0-9]{1,5}([.][0-9]{1,5})?$'
    or (string_to_array(release_version || '.0', '.')::integer[])[1:3]
      <= (string_to_array(coalesce(current_version, '1.2') || '.0', '.')::integer[])[1:3]
    or coalesce(length(btrim(operator_name)), 0) not between 1 and 200
    or coalesce(length(btrim(operator_address)), 0) not between 1 and 400
    or coalesce(length(btrim(contact_email)), 0) not between 1 and 254
  then
    raise exception 'invalid release' using errcode = '22023';
  end if;

  update public.platform_legal_documents set is_current = false where is_current;
  insert into public.platform_legal_documents
    (kind, version, operator_name, operator_address, contact_email, body, content_hash, published_by)
  select d.kind, release_version, operator_name, operator_address, contact_email, d.body,
    encode(extensions.digest(convert_to(d.body, 'UTF8'), 'sha256'), 'hex'), actor
  from (values ('terms', terms_body), ('privacy', privacy_body)) d(kind, body);

  insert into public.audit_logs (actor_staff_id, action, entity_type, metadata)
  select actor, 'PLATFORM_LEGAL_RELEASE_PUBLISHED', 'platform_legal_documents',
    jsonb_build_object('version', release_version, 'hashes', jsonb_object_agg(kind, content_hash))
  from public.platform_legal_documents where version = release_version;
end;
$$;

revoke all on function app.current_platform_legal_documents() from public;
grant execute on function app.current_platform_legal_documents() to anon, authenticated;
revoke all on function app.publish_platform_legal_release(text,text,text,text,text,text) from public, anon;
grant execute on function app.publish_platform_legal_release(text,text,text,text,text,text) to authenticated;

create function app.list_platform_legal_acceptances(target_version text)
returns table(id uuid, tenant_name text, account_name text, pin_name text, accepted_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select a.id, t.name, s.full_name, p.full_name, a.accepted_at
  from public.staff_legal_acceptances a
  join public.tenants t on t.id = a.tenant_id
  join public.staff_profiles s on s.id = a.staff_profile_id
  left join public.branch_pin_operators p on p.id = a.pin_operator_id
  where a.version = target_version
    and exists (select 1 from public.staff_profiles actor
      where actor.id = auth.uid() and actor.role = 'SUPERADMIN' and actor.status = 'ACTIVE')
  order by a.accepted_at desc;
$$;

revoke all on function app.list_platform_legal_acceptances(text) from public, anon;
grant execute on function app.list_platform_legal_acceptances(text) to authenticated;
