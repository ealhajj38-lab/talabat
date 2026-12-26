-- مخطط جديد للتطبيق (نفّذه في Supabase SQL Editor).
-- ينشئ جداول الطلبات والحركات وسجل التدقيق وسياسات مشاركة بسيطة.
-- تنبيه: تسجيل الدخول بالاسم فقط ليس إثبات هوية؛ السياسات أدناه تسمح للزوار
-- بإضافة/تعديل البيانات. استخدمها فقط إذا كنت تقبل أن أي شخص معه الرابط يستطيع التغيير.

create extension if not exists pgcrypto;

create table if not exists public.orders (
 id uuid primary key default gen_random_uuid(),
 customer_name text not null,
 phone text default '',
 details text not null,
 address text not null,
 amount numeric(12,2) not null default 0,
 invoice_url text,
 status text not null default 'available' check(status in ('available','pending','completed')),
 claimed_by text,
 claimed_name text,
 created_by_id text not null,
 created_by_name text not null,
 completed_by_id text,
 completed_by_name text,
 completed_at timestamptz,
 created_at timestamptz not null default now()
);
create table if not exists public.shared_movements (
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in ('in','out')),
 amount numeric(12,2) not null check(amount>0),
 note text not null,
 created_by_id text not null,
 created_by_name text not null,
 created_at timestamptz not null default now()
);
create table if not exists public.order_audit_logs (
 id uuid primary key default gen_random_uuid(),
 action text not null,
 entity_type text not null,
 entity_id uuid,
 actor_name text not null,
 actor_id text not null,
 details text default '',
 created_at timestamptz not null default now()
);
alter table public.orders enable row level security;
alter table public.shared_movements enable row level security;
alter table public.order_audit_logs enable row level security;

drop policy if exists "orders_public_read" on public.orders;
create policy "orders_public_read" on public.orders for select to anon, authenticated using (true);
drop policy if exists "orders_public_insert" on public.orders;
create policy "orders_public_insert" on public.orders for insert to anon, authenticated with check (true);
drop policy if exists "orders_public_update" on public.orders;
create policy "orders_public_update" on public.orders for update to anon, authenticated using (true) with check (true);

drop policy if exists "movements_public_read" on public.shared_movements;
create policy "movements_public_read" on public.shared_movements for select to anon, authenticated using (true);
drop policy if exists "movements_public_insert" on public.shared_movements;
create policy "movements_public_insert" on public.shared_movements for insert to anon, authenticated with check (true);

drop policy if exists "audit_public_read" on public.audit_logs;
create policy "audit_public_read" on public.audit_logs for select to anon, authenticated using (true);
drop policy if exists "audit_public_insert" on public.audit_logs;
create policy "audit_public_insert" on public.audit_logs for insert to anon, authenticated with check (true);

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('invoice-images','invoice-images',true,5242880,array['image/jpeg','image/png','image/webp','image/heic'])
on conflict (id) do update set public=true,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp','image/heic'];
drop policy if exists "invoice_public_upload" on storage.objects;
create policy "invoice_public_upload" on storage.objects for insert to anon, authenticated with check (bucket_id='invoice-images');
drop policy if exists "invoice_public_read" on storage.objects;
create policy "invoice_public_read" on storage.objects for select to anon, authenticated using (bucket_id='invoice-images');
