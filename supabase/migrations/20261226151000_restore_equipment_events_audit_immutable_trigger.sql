-- Ref #1052 (forward-fix P2 de 3 propuestos, origen 20260525060000_create_clinical_safety_rules_schema.sql):
-- Restaura únicamente el trigger append-only faltante en public.equipment_events.
-- La función public.prevent_safety_audit_mutation() sigue definida por 20260525060000
-- (con search_path endurecido en 20261029040528) y no se modifica aquí.
-- Idempotente tanto en replay limpio de CI como en producción qx.

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';

DROP TRIGGER IF EXISTS trg_equipment_events_audit_immutable
  ON public.equipment_events;

CREATE TRIGGER trg_equipment_events_audit_immutable
  BEFORE UPDATE OR DELETE ON public.equipment_events
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_safety_audit_mutation();

COMMIT;
