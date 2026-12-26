package com.autamedica.companion;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Pure-Java durable store model for Companion's native JobScheduler jobs (#1322).
 *
 * Persisted in SQLite (companion_runtime.db) alongside Android's JobScheduler so job metadata,
 * constraints, cancellation status, and execution history survive process kills and device reboots.
 */
final class NativeJobSchedulerStore {
    static final String STATUS_SCHEDULED = "scheduled";
    static final String STATUS_COMPLETED = "completed";
    static final String STATUS_CANCELLED = "cancelled";
    static final String STATUS_FAILED = "failed";

    static final class ScheduledJobRecord {
        final String jobId;
        final int androidJobId;
        final String mode; // once | periodic
        final String actionType; // record | notify | ensure_bridge | toast | vibrate
        final String actionPayloadJson;
        final long delayMs;
        final long intervalMs;
        final String networkType; // none | any | unmetered | cellular
        final boolean requiresCharging;
        final boolean requiresBatteryNotLow;
        final boolean requiresDeviceIdle;
        final boolean persisted;
        final String status;
        final long createdAtMs;
        final long lastRunAtMs;
        final int runCount;
        final String lastResult;

        ScheduledJobRecord(
                String jobId,
                int androidJobId,
                String mode,
                String actionType,
                String actionPayloadJson,
                long delayMs,
                long intervalMs,
                String networkType,
                boolean requiresCharging,
                boolean requiresBatteryNotLow,
                boolean requiresDeviceIdle,
                boolean persisted,
                String status,
                long createdAtMs,
                long lastRunAtMs,
                int runCount,
                String lastResult) {
            this.jobId = jobId == null ? "" : jobId;
            this.androidJobId = androidJobId;
            this.mode = mode == null ? "once" : mode;
            this.actionType = actionType == null ? "record" : actionType;
            this.actionPayloadJson = actionPayloadJson == null ? "{}" : actionPayloadJson;
            this.delayMs = Math.max(0L, delayMs);
            this.intervalMs = Math.max(0L, intervalMs);
            this.networkType = networkType == null ? "none" : networkType;
            this.requiresCharging = requiresCharging;
            this.requiresBatteryNotLow = requiresBatteryNotLow;
            this.requiresDeviceIdle = requiresDeviceIdle;
            this.persisted = persisted;
            this.status = status == null ? STATUS_SCHEDULED : status;
            this.createdAtMs = createdAtMs;
            this.lastRunAtMs = lastRunAtMs;
            this.runCount = Math.max(0, runCount);
            this.lastResult = lastResult == null ? "" : lastResult;
        }

        ScheduledJobRecord withExecution(long runAtMs, String resultSummary, boolean ok) {
            String nextStatus;
            if (!ok) {
                nextStatus = "periodic".equals(mode) ? STATUS_SCHEDULED : STATUS_FAILED;
            } else {
                nextStatus = "periodic".equals(mode) ? STATUS_SCHEDULED : STATUS_COMPLETED;
            }
            return new ScheduledJobRecord(
                jobId, androidJobId, mode, actionType, actionPayloadJson,
                delayMs, intervalMs, networkType, requiresCharging,
                requiresBatteryNotLow, requiresDeviceIdle, persisted,
                nextStatus, createdAtMs, runAtMs, runCount + 1,
                resultSummary == null ? "" : resultSummary
            );
        }

        ScheduledJobRecord withCancelled() {
            return new ScheduledJobRecord(
                jobId, androidJobId, mode, actionType, actionPayloadJson,
                delayMs, intervalMs, networkType, requiresCharging,
                requiresBatteryNotLow, requiresDeviceIdle, persisted,
                STATUS_CANCELLED, createdAtMs, lastRunAtMs, runCount, lastResult
            );
        }
    }

    interface Backend {
        void upsertNativeJob(ScheduledJobRecord job);

        ScheduledJobRecord findNativeJobById(String jobId);

        ScheduledJobRecord findNativeJobByAndroidId(int androidJobId);

        List<ScheduledJobRecord> listNativeJobs(int limit);

        boolean markNativeJobCancelled(String jobId);

        int markAllNativeJobsCancelled();
    }

    static final class InMemoryBackend implements Backend {
        private final Map<String, ScheduledJobRecord> byId = new LinkedHashMap<>();

        @Override
        public synchronized void upsertNativeJob(ScheduledJobRecord job) {
            if (job == null || job.jobId.isEmpty()) return;
            byId.put(job.jobId, job);
        }

        @Override
        public synchronized ScheduledJobRecord findNativeJobById(String jobId) {
            if (jobId == null) return null;
            return byId.get(jobId);
        }

        @Override
        public synchronized ScheduledJobRecord findNativeJobByAndroidId(int androidJobId) {
            for (ScheduledJobRecord r : byId.values()) {
                if (r.androidJobId == androidJobId) return r;
            }
            return null;
        }

        @Override
        public synchronized List<ScheduledJobRecord> listNativeJobs(int limit) {
            int cap = Math.max(1, Math.min(200, limit));
            List<ScheduledJobRecord> all = new ArrayList<>(byId.values());
            Collections.reverse(all);
            return all.size() > cap ? new ArrayList<>(all.subList(0, cap)) : all;
        }

        @Override
        public synchronized boolean markNativeJobCancelled(String jobId) {
            ScheduledJobRecord existing = byId.get(jobId);
            if (existing == null) return false;
            byId.put(jobId, existing.withCancelled());
            return true;
        }

        @Override
        public synchronized int markAllNativeJobsCancelled() {
            int changed = 0;
            for (Map.Entry<String, ScheduledJobRecord> e : byId.entrySet()) {
                if (STATUS_SCHEDULED.equals(e.getValue().status)) {
                    e.setValue(e.getValue().withCancelled());
                    changed++;
                }
            }
            return changed;
        }
    }

    private static final NativeJobSchedulerStore SHARED = new NativeJobSchedulerStore(new InMemoryBackend());

    private Backend backend;

    NativeJobSchedulerStore(Backend backend) {
        this.backend = backend == null ? new InMemoryBackend() : backend;
    }

    static NativeJobSchedulerStore shared() {
        return SHARED;
    }

    synchronized void attachBackend(Backend newBackend) {
        if (newBackend != null) {
            this.backend = newBackend;
        }
    }

    synchronized void save(ScheduledJobRecord record) {
        backend.upsertNativeJob(record);
    }

    synchronized ScheduledJobRecord findById(String jobId) {
        return backend.findNativeJobById(jobId);
    }

    synchronized ScheduledJobRecord findByAndroidId(int androidJobId) {
        return backend.findNativeJobByAndroidId(androidJobId);
    }

    synchronized List<ScheduledJobRecord> list(int limit) {
        return backend.listNativeJobs(limit);
    }

    synchronized boolean markCancelled(String jobId) {
        return backend.markNativeJobCancelled(jobId);
    }

    synchronized int markAllCancelled() {
        return backend.markAllNativeJobsCancelled();
    }

    /**
     * Allocates an Android JobScheduler integer ID avoiding collisions with other scheduled jobs.
     */
    synchronized int allocateAndroidJobId(String jobId) {
        ScheduledJobRecord existing = backend.findNativeJobById(jobId);
        if (existing != null) {
            return existing.androidJobId;
        }
        int candidate = NativeCapabilityPolicy.jobIdToAndroidInt(jobId);
        for (int probe = 0; probe < 100; probe++) {
            int tryId = NativeCapabilityPolicy.JOB_ANDROID_ID_BASE
                + ((candidate - NativeCapabilityPolicy.JOB_ANDROID_ID_BASE + probe)
                % NativeCapabilityPolicy.JOB_ANDROID_ID_SPAN);
            ScheduledJobRecord holder = backend.findNativeJobByAndroidId(tryId);
            if (holder == null || holder.jobId.equals(jobId)) {
                return tryId;
            }
        }
        return candidate;
    }
}
