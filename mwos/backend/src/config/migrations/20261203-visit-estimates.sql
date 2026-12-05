CREATE TABLE IF NOT EXISTS public.clinic_visit_estimates (
  appointment_type text PRIMARY KEY CHECK (appointment_type IN
    ('consultation','follow_up','lab_review','prenatal','postnatal','postpartum')),
  amount numeric(10,2) NOT NULL CHECK (amount >= 0),
  updated_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.clinic_visit_estimates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.clinic_visit_estimates FROM PUBLIC;
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS estimated_visit_fee numeric(10,2)
  CHECK (estimated_visit_fee >= 0);
