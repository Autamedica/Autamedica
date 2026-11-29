#!/usr/bin/env python3
"""Real parallel-session contention test for Gen2 pharmacy dispatch.

This test is intentionally restricted to the local Supabase Postgres used by CI.
It creates synthetic AR/BR records, starts independent psql sessions at the same
barrier, verifies a single offer and a single claim, then removes its fixtures.
It must never be pointed at staging or production.
"""
from __future__ import annotations

import concurrent.futures
import os
import subprocess
import sys
import threading
import uuid
from typing import Any


def require_local_database() -> None:
    host = os.environ.get("PGHOST", "127.0.0.1").strip().lower()
    port = os.environ.get("PGPORT", "54322").strip()
    if host not in {"127.0.0.1", "localhost", "::1"} or port != "54322":
        raise SystemExit(
            f"Refusing dispatch concurrency test outside local Supabase "
            f"(PGHOST={host!r}, PGPORT={port!r})."
        )


def psql(sql: str, *, check: bool = True) -> str:
    env = os.environ.copy()
    env.setdefault("PGUSER", "postgres")
    env.setdefault("PGPASSWORD", "postgres")
    env.setdefault("PGDATABASE", "postgres")
    proc = subprocess.run(
        ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1"],
        input=sql,
        text=True,
        capture_output=True,
        env=env,
        check=False,
    )
    if check and proc.returncode != 0:
        raise RuntimeError(
            "Local psql command failed: "
            + (proc.stderr.strip() or proc.stdout.strip() or str(proc.returncode))
        )
    return proc.stdout.strip()


def scalar(sql: str) -> str:
    return psql(sql).splitlines()[-1].strip()


def concurrent_calls(sqls: list[str]) -> list[str]:
    barrier = threading.Barrier(len(sqls))

    def run_one(sql: str) -> str:
        barrier.wait(timeout=15)
        return psql(sql)

    with concurrent.futures.ThreadPoolExecutor(max_workers=len(sqls)) as pool:
        futures = [pool.submit(run_one, sql) for sql in sqls]
        return [future.result(timeout=45) for future in futures]


def main() -> int:
    require_local_database()

    suffix = uuid.uuid4().hex[:12]
    doctor_id = str(uuid.uuid4())
    user_id = str(uuid.uuid4())
    request_a = str(uuid.uuid4())
    request_b = str(uuid.uuid4())
    request_busy = str(uuid.uuid4())
    request_br = str(uuid.uuid4())
    rooms = {
        request_a: f"cf-day3-a-{suffix}",
        request_b: f"cf-day3-b-{suffix}",
        request_busy: f"cf-day3-busy-{suffix}",
        request_br: f"cf-day3-br-{suffix}",
    }

    original_push = psql(
        "SELECT pg_catalog.pg_get_functiondef("
        "'app_private.send_authenticated_dispatch_push(uuid,text,text,jsonb)'::regprocedure)"
    )
    old_dispatch_enabled = scalar(
        "SELECT dispatch_engine_enabled::text "
        "FROM public.platform_operational_switches WHERE id='global'"
    )
    old_ar_payment_gate = scalar(
        "SELECT require_payment_before_dispatch::text "
        "FROM public.pharmacy_dispatch_pricing_configs WHERE country_code='AR'"
    )
    old_br_payment_gate = scalar(
        "SELECT require_payment_before_dispatch::text "
        "FROM public.pharmacy_dispatch_pricing_configs WHERE country_code='BR'"
    )

    fixtures_started = False
    push_overridden = False
    duty_trigger_disabled = False
    try:
        # Block all external FCM/pg_net traffic. CI uses local Postgres only.
        psql("""
          CREATE OR REPLACE FUNCTION app_private.send_authenticated_dispatch_push(
            p_user_id uuid,p_title text,p_body text,p_data jsonb
          ) RETURNS bigint
          LANGUAGE sql SECURITY DEFINER SET search_path TO ''
          AS $day3_push_stub$ SELECT NULL::bigint $day3_push_stub$;
        """)
        push_overridden = True

        fixtures_started = True
        psql("""
          UPDATE public.platform_operational_switches
          SET dispatch_engine_enabled=true
          WHERE id='global';
          UPDATE public.pharmacy_dispatch_pricing_configs
          SET require_payment_before_dispatch=false
          WHERE country_code IN ('AR','BR');
        """)

        # Create queued AR and BR requests before a physician becomes reachable.
        psql(f"""
          INSERT INTO public.pharmacy_dispatch_requests(
            id,patient_dni,patient_cpf,patient_phone,patient_name,tier_requested,
            care_country,cloudflare_room_id,status
          ) VALUES
            ('{request_a}','CI-D3-A',NULL,'0000000001','Day3 synthetic A','general',
             'AR','{rooms[request_a]}','searching'),
            ('{request_b}','CI-D3-B',NULL,'0000000002','Day3 synthetic B','general',
             'AR','{rooms[request_b]}','searching'),
            ('{request_busy}','CI-D3-C',NULL,'0000000003','Day3 synthetic busy','general',
             'AR','{rooms[request_busy]}','searching'),
            ('{request_br}',NULL,'00000000000','0000000004','Day3 synthetic BR','general',
             'BR','{rooms[request_br]}','searching');
        """)

        psql(f"""
          INSERT INTO auth.users(id,email)
          VALUES('{user_id}','day3-{suffix}@example.invalid');

          INSERT INTO public.doctors(
            id,user_id,care_country,license_type,license_number,
            specialty,active
          ) VALUES(
            '{doctor_id}','{user_id}','AR','MN','CI-D3-{suffix}',
            'Medicina General',true
          );

          INSERT INTO public.doctor_licenses(
            doctor_id,license_number,license_type,province,status
          ) VALUES(
            '{doctor_id}','CI-D3-{suffix}','MN','CABA','active'
          );

          UPDATE public.profiles
          SET active=true,role='doctor',sss_validation_status='valid',
              fcm_token=NULL,device_platform=NULL
          WHERE user_id='{user_id}';

        """)
        psql("ALTER TABLE public.doctor_duty_status DISABLE TRIGGER trg_dispatch_on_doctor_presence;")
        duty_trigger_disabled = True
        psql(f"""
          INSERT INTO public.doctor_duty_status(
            doctor_id,is_on_duty,active_tiers,duty_started_at,
            current_active_request_id,last_heartbeat_at,updated_at
          ) VALUES(
            '{doctor_id}',true,ARRAY['general']::public.dispatch_tier_category[],
            pg_catalog.now(),NULL,pg_catalog.now(),pg_catalog.now()
          );
        """)
        psql("ALTER TABLE public.doctor_duty_status ENABLE TRIGGER trg_dispatch_on_doctor_presence;")
        duty_trigger_disabled = False

        # The BEFORE INSERT delay holds the doctor's duty row lock long enough
        # for the second independent session to contend and exercise SKIP LOCKED.
        psql(f"""
          CREATE OR REPLACE FUNCTION app_private.day3_delay_offer_insert()
          RETURNS trigger LANGUAGE plpgsql SET search_path TO 'pg_catalog','public'
          AS $delay$
          BEGIN
            IF NEW.dispatch_request_id IN ('{request_a}'::uuid,'{request_b}'::uuid) THEN
              PERFORM pg_catalog.pg_sleep(1.0);
            END IF;
            RETURN NEW;
          END;
          $delay$;

          CREATE TRIGGER day3_delay_offer_insert
          BEFORE INSERT ON public.dispatch_offers
          FOR EACH ROW EXECUTE FUNCTION app_private.day3_delay_offer_insert();
        """)

        match_sql = [
            f"BEGIN; SET LOCAL request.jwt.claim.role='service_role'; "
            f"SELECT public.match_dispatch_doctors('{request_id}'::uuid); COMMIT;"
            for request_id in (request_a, request_b)
        ]
        match_outputs = concurrent_calls(match_sql)

        pending = scalar(f"""
          SELECT pg_catalog.count(*)::text
          FROM public.dispatch_offers
          WHERE doctor_id='{doctor_id}' AND status='pending'
            AND expires_at>pg_catalog.now();
        """)
        pending_by_request = scalar(f"""
          SELECT pg_catalog.count(*)::text
          FROM public.dispatch_offers
          WHERE dispatch_request_id IN ('{request_a}','{request_b}')
            AND doctor_id='{doctor_id}' AND status='pending'
            AND expires_at>pg_catalog.now();
        """)
        if pending != "1" or pending_by_request != "1":
            raise AssertionError(
                f"Concurrent match created {pending} pending offers "
                f"({pending_by_request} in contention pair), expected exactly one. "
                f"Responses={match_outputs!r}"
            )

        winning_request = scalar(f"""
          SELECT dispatch_request_id::text
          FROM public.dispatch_offers
          WHERE doctor_id='{doctor_id}' AND status='pending'
            AND expires_at>pg_catalog.now()
          ORDER BY offered_at DESC LIMIT 1;
        """)
        winning_room = rooms[winning_request]

        # Slow the acceptance update so the second independent claim request
        # blocks on the same request row rather than executing after completion.
        psql(f"""
          CREATE OR REPLACE FUNCTION app_private.day3_delay_offer_accept()
          RETURNS trigger LANGUAGE plpgsql SET search_path TO 'pg_catalog'
          AS $delay$
          BEGIN
            IF OLD.status='pending' AND NEW.status='accepted' THEN
              PERFORM pg_catalog.pg_sleep(1.0);
            END IF;
            RETURN NEW;
          END;
          $delay$;

          CREATE TRIGGER day3_delay_offer_accept
          BEFORE UPDATE OF status ON public.dispatch_offers
          FOR EACH ROW EXECUTE FUNCTION app_private.day3_delay_offer_accept();
        """)

        claim_sql = [
            f"BEGIN; SET LOCAL request.jwt.claim.role='service_role'; "
            f"SELECT public.claim_pharmacy_request_tier('{doctor_id}'::uuid,"
            f"'{winning_request}'::uuid); COMMIT;"
            for _ in range(2)
        ]
        claim_outputs = concurrent_calls(claim_sql)
        parsed_claims: list[dict[str, Any]] = []
        import json
        for output in claim_outputs:
            lines = [line for line in output.splitlines() if line.startswith("{")]
            if lines:
                parsed_claims.append(json.loads(lines[-1]))

        winners = [item for item in parsed_claims if item.get("success") is True]
        if len(winners) != 1:
            raise AssertionError(
                f"Same-offer concurrent claims must produce exactly one winner; "
                f"got {parsed_claims!r}"
            )

        call_count = scalar(f"""
          SELECT pg_catalog.count(*)::text
          FROM public.calls WHERE room_id='{winning_room}';
        """)
        invite_count = scalar(f"""
          SELECT pg_catalog.count(*)::text
          FROM public.call_guest_invites WHERE room_id='{winning_room}';
        """)
        accepted_count = scalar(f"""
          SELECT pg_catalog.count(*)::text
          FROM public.dispatch_offers
          WHERE dispatch_request_id='{winning_request}' AND doctor_id='{doctor_id}'
            AND status='accepted';
        """)
        if (call_count, invite_count, accepted_count) != ("1", "1", "1"):
            raise AssertionError(
                "Atomic claim produced duplicate or incomplete objects: "
                f"calls={call_count}, invites={invite_count}, accepted={accepted_count}"
            )

        # A claimed physician is busy. A different AR request and a BR request
        # cannot create another offer for that physician.
        psql(f"""
          BEGIN;
          SET LOCAL request.jwt.claim.role='service_role';
          SELECT public.match_dispatch_doctors('{request_busy}'::uuid);
          SELECT public.match_dispatch_doctors('{request_br}'::uuid);
          COMMIT;
        """)
        unexpected = scalar(f"""
          SELECT pg_catalog.count(*)::text
          FROM public.dispatch_offers
          WHERE doctor_id='{doctor_id}'
            AND dispatch_request_id IN ('{request_busy}','{request_br}');
        """)
        if unexpected != "0":
            raise AssertionError(
                f"Busy AR doctor received an additional AR/BR offer ({unexpected})"
            )

        print(
            "PASS: two parallel match sessions -> one pending offer; "
            "two parallel claim sessions -> one assignment/call/invite; "
            "busy and cross-country candidates excluded."
        )
        return 0
    finally:
        if duty_trigger_disabled:
            psql(
                "ALTER TABLE public.doctor_duty_status "
                "ENABLE TRIGGER trg_dispatch_on_doctor_presence;",
                check=False,
            )
        if fixtures_started:
            cleanup = f"""
              DROP TRIGGER IF EXISTS day3_delay_offer_insert ON public.dispatch_offers;
              DROP TRIGGER IF EXISTS day3_delay_offer_accept ON public.dispatch_offers;
              DROP FUNCTION IF EXISTS app_private.day3_delay_offer_insert();
              DROP FUNCTION IF EXISTS app_private.day3_delay_offer_accept();

              DELETE FROM public.dispatch_push_attempts
              WHERE doctor_id='{doctor_id}';

              DELETE FROM public.call_guest_invites
              WHERE call_id IN (
                SELECT id FROM public.calls
                WHERE room_id IN (
                  '{rooms[request_a]}','{rooms[request_b]}',
                  '{rooms[request_busy]}','{rooms[request_br]}'
                )
              );
              DELETE FROM public.calls
              WHERE room_id IN (
                '{rooms[request_a]}','{rooms[request_b]}',
                '{rooms[request_busy]}','{rooms[request_br]}'
              );
              DELETE FROM public.dispatch_offers
              WHERE dispatch_request_id IN (
                '{request_a}','{request_b}','{request_busy}','{request_br}'
              );
              DELETE FROM public.pharmacy_dispatch_requests
              WHERE id IN (
                '{request_a}','{request_b}','{request_busy}','{request_br}'
              );
              DELETE FROM public.doctor_duty_status WHERE doctor_id='{doctor_id}';
              DELETE FROM public.doctor_licenses WHERE doctor_id='{doctor_id}';
              DELETE FROM public.doctors WHERE id='{doctor_id}';
              DELETE FROM auth.users WHERE id='{user_id}';

              UPDATE public.pharmacy_dispatch_pricing_configs
              SET require_payment_before_dispatch={old_ar_payment_gate}
              WHERE country_code='AR';
              UPDATE public.pharmacy_dispatch_pricing_configs
              SET require_payment_before_dispatch={old_br_payment_gate}
              WHERE country_code='BR';
              UPDATE public.platform_operational_switches
              SET dispatch_engine_enabled={old_dispatch_enabled}
              WHERE id='global';
            """
            psql(cleanup, check=False)
        if push_overridden:
            psql(original_push, check=False)


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        raise
