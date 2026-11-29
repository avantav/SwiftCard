create table public.tenant_invoice_deliveries (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id),
  invoice_uuid uuid not null,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  state text not null check (state in ('SENDING', 'SENT', 'FAILED')),
  attempt_id uuid not null,
  created_at timestamptz not null default now(),
  attempted_at timestamptz not null default now(),
  unique (tenant_id, invoice_uuid)
);

alter table public.tenant_invoice_deliveries enable row level security;
revoke all on public.tenant_invoice_deliveries from anon, authenticated;

create function app.begin_tenant_invoice_email(
  target_tenant_id uuid, target_invoice_uuid uuid, target_fingerprint text,
  invoice_details jsonb
) returns table(delivery_id uuid, claim_id uuid, result text)
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  delivery public.tenant_invoice_deliveries%rowtype;
  claim uuid := gen_random_uuid();
  event_details jsonb := jsonb_build_object('uuid', target_invoice_uuid,
    'series', left(invoice_details->>'series', 25), 'folio', left(invoice_details->>'folio', 40),
    'total', left(invoice_details->>'total', 32), 'currency', left(invoice_details->>'currency', 3));
begin
  if not exists (select 1 from public.staff_profiles where id = actor and role = 'SUPERADMIN' and status = 'ACTIVE') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_tenant_id::text || target_invoice_uuid::text, 0));
  select * into delivery from public.tenant_invoice_deliveries
    where tenant_id = target_tenant_id and invoice_uuid = target_invoice_uuid;
  if found then
    if delivery.state = 'SENT' then return query select delivery.id, null::uuid, 'SENT'::text; return; end if;
    if delivery.fingerprint <> target_fingerprint or delivery.created_at < now() - interval '23 hours' then
      return query select delivery.id, null::uuid, 'REVIEW'::text; return;
    end if;
    if delivery.state = 'SENDING' and delivery.attempted_at > now() - interval '2 minutes' then
      return query select delivery.id, null::uuid, 'BUSY'::text; return;
    end if;
    update public.tenant_invoice_deliveries set state = 'SENDING', attempt_id = claim, attempted_at = now()
      where id = delivery.id;
  else
    insert into public.tenant_invoice_deliveries (tenant_id, invoice_uuid, fingerprint, state, attempt_id)
    values (target_tenant_id, target_invoice_uuid, target_fingerprint, 'SENDING', claim)
    returning * into delivery;
  end if;
  insert into public.audit_logs (tenant_id, actor_staff_id, action, entity_type, entity_id, metadata)
  values (target_tenant_id, actor, 'INVOICE_EMAIL_REQUESTED', 'tenant_invoice_deliveries', delivery.id, event_details);
  return query select delivery.id, claim, 'CLAIMED'::text;
end;
$$;

create function app.finish_tenant_invoice_email(target_delivery_id uuid, target_claim_id uuid, sent boolean)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  delivery public.tenant_invoice_deliveries%rowtype;
begin
  if not exists (select 1 from public.staff_profiles where id = actor and role = 'SUPERADMIN' and status = 'ACTIVE') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.tenant_invoice_deliveries
    set state = case when sent then 'SENT' else 'FAILED' end
    where id = target_delivery_id and attempt_id = target_claim_id and state = 'SENDING'
    returning * into delivery;
  if not found then return false; end if;
  insert into public.audit_logs (tenant_id, actor_staff_id, action, entity_type, entity_id, metadata)
  values (delivery.tenant_id, actor, case when sent then 'INVOICE_EMAIL_SENT' else 'INVOICE_EMAIL_FAILED' end,
    'tenant_invoice_deliveries', delivery.id, jsonb_build_object('uuid', delivery.invoice_uuid));
  return true;
end;
$$;

revoke all on function app.begin_tenant_invoice_email(uuid,uuid,text,jsonb) from public, anon;
revoke all on function app.finish_tenant_invoice_email(uuid,uuid,boolean) from public, anon;
grant execute on function app.begin_tenant_invoice_email(uuid,uuid,text,jsonb) to authenticated;
grant execute on function app.finish_tenant_invoice_email(uuid,uuid,boolean) to authenticated;
