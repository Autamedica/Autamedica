package com.autamedica.companion;

import android.app.job.JobParameters;
import android.app.job.JobService;

import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Capability 9: Android JobService backing Companion's persistent deferred/periodic jobs (#1322).
 *
 * Survives process kills and device reboots (persisted via Android JobScheduler + SQLite).
 * Verifies cancellation status in SQLite before executing so a cancelled job never runs.
 */
public final class CompanionNativeJobService extends JobService {
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "companion-native-job");
        t.setDaemon(true);
        return t;
    });

    @Override
    public boolean onStartJob(JobParameters params) {
        if (params == null) return false;
        final int androidJobId = params.getJobId();
        EXECUTOR.execute(() -> {
            long startMs = System.currentTimeMillis();
            boolean ok = false;
            String outcome = "ok";
            String jobId = "android_" + androidJobId;
            try {
                SqliteExecutionStore store = SqliteExecutionStore.getInstance(getApplicationContext());
                NativeJobSchedulerStore.shared().attachBackend(store);
                NativeCapabilitiesManager.shared().attach(getApplicationContext(), store);

                NativeJobSchedulerStore.ScheduledJobRecord rec = NativeJobSchedulerStore.shared().findByAndroidId(androidJobId);
                if (rec == null || NativeJobSchedulerStore.STATUS_CANCELLED.equals(rec.status)) {
                    outcome = "skipped_cancelled";
                    jobFinished(params, false);
                    return;
                }
                jobId = rec.jobId;
                String resultSummary = executeJobAction(rec);
                ok = true;
                outcome = resultSummary;

                long nowMs = System.currentTimeMillis();
                NativeJobSchedulerStore.ScheduledJobRecord updated = rec.withExecution(nowMs, resultSummary, true);
                NativeJobSchedulerStore.shared().save(updated);

                CompanionEventBus.shared().record(
                    "native_job_executed",
                    getPackageName(),
                    "job_id=" + rec.jobId + " action=" + rec.actionType + " run=" + updated.runCount,
                    false
                );
            } catch (Exception err) {
                ok = false;
                outcome = "error_" + err.getClass().getSimpleName();
                try {
                    NativeJobSchedulerStore.ScheduledJobRecord rec = NativeJobSchedulerStore.shared().findByAndroidId(androidJobId);
                    if (rec != null) {
                        NativeJobSchedulerStore.shared().save(
                            rec.withExecution(System.currentTimeMillis(), outcome, false)
                        );
                    }
                } catch (Exception ignored) {}
            } finally {
                long durationMs = Math.max(0L, System.currentTimeMillis() - startMs);
                NativeCapabilitiesManager.shared().recordExternalAudit(
                    NativeCapabilityPolicy.CAP_JOB_SCHEDULER,
                    "execute",
                    ok,
                    outcome,
                    durationMs,
                    false
                );
                android.util.Log.i("AutamedicaCompanion",
                    "native_job executed id=" + jobId + " ok=" + ok + " outcome=" + outcome + " ms=" + durationMs);
                jobFinished(params, false);
            }
        });
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        // Reschedule only if Android interrupted the job prematurely.
        return false;
    }

    private String executeJobAction(NativeJobSchedulerStore.ScheduledJobRecord rec) throws Exception {
        JSONObject payload = rec.actionPayloadJson.isEmpty()
            ? new JSONObject()
            : new JSONObject(rec.actionPayloadJson);
        switch (rec.actionType) {
            case "notify": {
                JSONObject args = new JSONObject();
                args.put("id", payload.optString("id", "job_" + rec.jobId));
                args.put("title", payload.optString("title", "Autamedica Companion"));
                args.put("content", payload.optString("content", "Trabajo programado ejecutado"));
                args.put("priority", payload.optString("priority", "default"));
                NativeCapabilitiesManager.CapabilityResponse resp =
                    NativeCapabilitiesManager.shared().postNotification(args);
                return resp.ok ? "notified" : ("notify_" + resp.outcome);
            }
            case "ensure_bridge": {
                CompanionBridgeHost.ensureStarted(getApplicationContext());
                CompanionRuntimeService.start(getApplicationContext());
                return "bridge_started";
            }
            case "toast": {
                JSONObject args = new JSONObject();
                args.put("text", payload.optString("text", "Trabajo programado ejecutado"));
                args.put("duration", payload.optString("duration", "short"));
                NativeCapabilitiesManager.CapabilityResponse resp =
                    NativeCapabilitiesManager.shared().showToast(args);
                return resp.ok ? "toast_shown" : ("toast_" + resp.outcome);
            }
            case "vibrate": {
                JSONObject args = new JSONObject();
                args.put("duration_ms", payload.optLong("duration_ms", 200L));
                NativeCapabilitiesManager.CapabilityResponse resp =
                    NativeCapabilitiesManager.shared().vibrate(args);
                return resp.ok ? "vibrated" : ("vibrate_" + resp.outcome);
            }
            case "record":
            default:
                return "executed";
        }
    }
}
