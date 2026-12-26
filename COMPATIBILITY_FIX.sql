-- طلبات: ترقية توافق آمنة لمشروع Supabase الحالي
-- لا تحذف جداول أو سجلات. شغّل من SQL Editor بعد أخذ نسخة احتياطية.

-- أعمدة الطلبات التي يعتمد عليها التطبيق
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS invoice_path text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles(id);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS assigned_to uuid REFERENCES public.profiles(id);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS delivered_at timestamptz;

-- حقول التحصيل
ALTER TABLE public.deliveries ADD COLUMN IF NOT EXISTS cash_amount numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.deliveries ADD COLUMN IF NOT EXISTS transfer_amount numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.deliveries ADD COLUMN IF NOT EXISTS recipient_name text;
ALTER TABLE public.deliveries ADD COLUMN IF NOT EXISTS notes text;
ALTER TABLE public.deliveries ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- حقول الملف الشخصي
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'employee';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- أعمدة السجل والتسويات إن كانت ناقصة
ALTER TABLE public.assignment_history ADD COLUMN IF NOT EXISTS old_employee uuid REFERENCES public.profiles(id);
ALTER TABLE public.assignment_history ADD COLUMN IF NOT EXISTS new_employee uuid REFERENCES public.profiles(id);
ALTER TABLE public.assignment_history ADD COLUMN IF NOT EXISTS changed_by uuid REFERENCES public.profiles(id);
ALTER TABLE public.assignment_history ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS actor_id uuid REFERENCES public.profiles(id);
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS action text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.settlements ADD COLUMN IF NOT EXISTS employee_id uuid REFERENCES public.profiles(id);
ALTER TABLE public.settlements ADD COLUMN IF NOT EXISTS type text;
ALTER TABLE public.settlements ADD COLUMN IF NOT EXISTS amount numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.settlements ADD COLUMN IF NOT EXISTS note text;
ALTER TABLE public.settlements ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles(id);
ALTER TABLE public.settlements ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- لا نغيّر السياسات الحالية هنا تلقائيًا؛ مراجعتها مطلوبة قبل فتح الوصول.
