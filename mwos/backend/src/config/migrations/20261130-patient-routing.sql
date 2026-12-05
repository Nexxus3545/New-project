CREATE TABLE IF NOT EXISTS public.patient_routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'en_route' CHECK (status IN ('en_route','arrived','cancelled','expired')),
  eta_at timestamptz NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.users(id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS patient_route_active ON public.patient_routes (patient_id) WHERE status='en_route';
ALTER TABLE public.patient_routes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.patient_routes FROM PUBLIC;
