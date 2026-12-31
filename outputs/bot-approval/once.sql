create table kg_profit_v1.bot_permit_v2(
 purchase_id uuid primary key, buyer bigint not null, provider text not null, actor bigint not null,
 flags_at timestamptz, issued timestamptz not null default clock_timestamp()
);
alter table kg_profit_v1.bot_permit_v2 enable row level security;
revoke all on kg_profit_v1.bot_permit_v2 from public,anon,authenticated,service_role;

-- Read only. A permit is limited to the same approved order and unchanged restrictions.
create function public.kg_permit_v2(p_order uuid,p_provider text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(
  select from kg_profit_v1.bot_permit_v2 c
  join public.purchases p on p.id=c.purchase_id and p.telegram_id=c.buyer
  join public.moderation_queue m on m.kind='order' and m.ref_id=p.id and m.telegram_id=c.buyer and m.decided_by=c.actor
  join public.fraud_users f on f.telegram_id=c.buyer
  join public.products t on t.id=p.product_id
  where c.purchase_id=p_order and c.provider=p_provider and c.actor<>c.buyer
   and coalesce(p.offer_provider,t.delivery_provider)=p_provider and t.active and t.auto_delivery_enabled is true
   and m.status='approved' and p.moderation_status='approved' and p.status='processing' and p.cancelled_at is null
   and f.status<>'banned' and f.auto_issue_disabled and f.updated_at is not distinct from c.flags_at
   and c.issued>now()-interval '10 minutes'
   and not exists(select from public.auto_deliveries d where d.purchase_id=p.id)
   and not exists(select from public.holdboost_deliveries h where h.purchase_id=p.id)
   and not exists(select from kg_profit_v1.resolved_v4 z where z.id=p.id)
 )
$$;
revoke all on function public.kg_permit_v2(uuid,text) from public,anon,authenticated;
grant execute on function public.kg_permit_v2(uuid,text) to service_role;
