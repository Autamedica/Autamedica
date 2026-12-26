package com.autamedica.companion;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Durable SQLite WAL checkpoint & structured event log store for ExecutionStateMachine.
 * Survives process kills, low-memory eviction, and app restarts.
 */
final class SqliteExecutionStore extends SQLiteOpenHelper
        implements ExecutionStateMachine.ContextPersistence,
                   ExecutionStateMachine.LogSink,
                   FlowDeduplicationStore.Backend,
                   RuntimeTemplateRegistry.Backend,
                   NativeCapabilityAuditLog.Backend,
                   NativeJobSchedulerStore.Backend {

    private static final String DB_NAME = "companion_runtime.db";
    private static final int DB_VERSION = 4;
    private static final String TABLE_CHECKPOINTS = "checkpoints";
    private static final String TABLE_EVENTS = "job_events";
    private static final String TABLE_DEDUP = "dedup_deliveries";
    private static final String TABLE_RUNTIME_TEMPLATES = "runtime_templates";
    private static final String TABLE_NATIVE_AUDIT = "native_capability_audit";
    private static final String TABLE_NATIVE_JOBS = "native_scheduled_jobs";
    private static final int MAX_STORED_EVENTS = 1000;
    private static final int MAX_STORED_NATIVE_AUDIT = 1000;

    private static volatile SqliteExecutionStore sharedInstance;

    static SqliteExecutionStore getInstance(Context context) {
        SqliteExecutionStore existing = sharedInstance;
        if (existing != null) return existing;
        synchronized (SqliteExecutionStore.class) {
            if (sharedInstance == null) {
                sharedInstance = new SqliteExecutionStore(context.getApplicationContext());
            }
            return sharedInstance;
        }
    }

    private SqliteExecutionStore(Context context) {
        super(context, DB_NAME, null, DB_VERSION);
        setWriteAheadLoggingEnabled(true);
    }

    @Override
    public void onConfigure(SQLiteDatabase db) {
        super.onConfigure(db);
        db.enableWriteAheadLogging();
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS " + TABLE_CHECKPOINTS + " ("
            + "persist_key TEXT PRIMARY KEY, "
            + "context_json TEXT NOT NULL, "
            + "updated_at_ms INTEGER NOT NULL)"
        );
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS " + TABLE_EVENTS + " ("
            + "id INTEGER PRIMARY KEY AUTOINCREMENT, "
            + "timestamp_ms INTEGER NOT NULL, "
            + "run_id TEXT NOT NULL, "
            + "step_index INTEGER NOT NULL, "
            + "step_action TEXT NOT NULL, "
            + "from_state TEXT NOT NULL, "
            + "to_state TEXT NOT NULL, "
            + "duration_ms INTEGER NOT NULL, "
            + "reason TEXT NOT NULL, "
            + "error TEXT NOT NULL)"
        );
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_job_events_ts ON " + TABLE_EVENTS + "(id DESC)");
        ensureDedupTable(db);
        ensureRuntimeTemplatesTable(db);
        ensureNativeAuditTable(db);
        ensureNativeJobsTable(db);
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        // Additive schema evolution only.
        ensureDedupTable(db);
        ensureRuntimeTemplatesTable(db);
        ensureNativeAuditTable(db);
        ensureNativeJobsTable(db);
    }

    private static void ensureNativeAuditTable(SQLiteDatabase db) {
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS " + TABLE_NATIVE_AUDIT + " ("
            + "id INTEGER PRIMARY KEY AUTOINCREMENT, "
            + "timestamp_ms INTEGER NOT NULL, "
            + "capability TEXT NOT NULL, "
            + "action TEXT NOT NULL, "
            + "ok INTEGER NOT NULL, "
            + "outcome TEXT NOT NULL, "
            + "duration_ms INTEGER NOT NULL, "
            + "approval_used INTEGER NOT NULL)"
        );
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_native_audit_ts ON "
            + TABLE_NATIVE_AUDIT + "(id DESC)");
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_native_audit_cap ON "
            + TABLE_NATIVE_AUDIT + "(capability, id DESC)");
    }

    private static void ensureNativeJobsTable(SQLiteDatabase db) {
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS " + TABLE_NATIVE_JOBS + " ("
            + "job_id TEXT PRIMARY KEY, "
            + "android_job_id INTEGER NOT NULL, "
            + "mode TEXT NOT NULL, "
            + "action_type TEXT NOT NULL, "
            + "action_payload_json TEXT NOT NULL, "
            + "delay_ms INTEGER NOT NULL, "
            + "interval_ms INTEGER NOT NULL, "
            + "network_type TEXT NOT NULL, "
            + "requires_charging INTEGER NOT NULL, "
            + "requires_battery_not_low INTEGER NOT NULL, "
            + "requires_device_idle INTEGER NOT NULL, "
            + "persisted INTEGER NOT NULL, "
            + "status TEXT NOT NULL, "
            + "created_at_ms INTEGER NOT NULL, "
            + "last_run_at_ms INTEGER NOT NULL, "
            + "run_count INTEGER NOT NULL, "
            + "last_result TEXT NOT NULL)"
        );
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_native_jobs_android_id ON "
            + TABLE_NATIVE_JOBS + "(android_job_id)");
    }

    @Override
    public synchronized void appendNativeAudit(NativeCapabilityAuditLog.AuditRecord record) {
        if (record == null) return;
        SQLiteDatabase db = getWritableDatabase();
        ContentValues cv = new ContentValues();
        cv.put("timestamp_ms", record.timestampMs);
        cv.put("capability", record.capability);
        cv.put("action", record.action);
        cv.put("ok", record.ok ? 1 : 0);
        cv.put("outcome", record.outcome);
        cv.put("duration_ms", record.durationMs);
        cv.put("approval_used", record.approvalUsed ? 1 : 0);
        db.insert(TABLE_NATIVE_AUDIT, null, cv);
        db.execSQL(
            "DELETE FROM " + TABLE_NATIVE_AUDIT + " WHERE id NOT IN ("
            + "SELECT id FROM " + TABLE_NATIVE_AUDIT + " ORDER BY id DESC LIMIT " + MAX_STORED_NATIVE_AUDIT + ")"
        );
    }

    @Override
    public synchronized List<NativeCapabilityAuditLog.AuditRecord> recentNativeAudit(int limit, String capabilityFilter) {
        int cap = Math.max(1, Math.min(200, limit));
        String filter = capabilityFilter == null ? "" : capabilityFilter.trim();
        SQLiteDatabase db = getReadableDatabase();
        List<NativeCapabilityAuditLog.AuditRecord> out = new ArrayList<>();
        try (Cursor c = db.query(
                TABLE_NATIVE_AUDIT,
                new String[]{"id", "timestamp_ms", "capability", "action", "ok", "outcome", "duration_ms", "approval_used"},
                filter.isEmpty() ? null : "capability = ?",
                filter.isEmpty() ? null : new String[]{filter},
                null,
                null,
                "id DESC",
                String.valueOf(cap))) {
            while (c.moveToNext()) {
                out.add(new NativeCapabilityAuditLog.AuditRecord(
                    c.getLong(0),
                    c.getLong(1),
                    c.getString(2),
                    c.getString(3),
                    c.getInt(4) != 0,
                    c.getString(5),
                    c.getLong(6),
                    c.getInt(7) != 0
                ));
            }
        }
        Collections.reverse(out);
        return out;
    }

    @Override
    public synchronized void upsertNativeJob(NativeJobSchedulerStore.ScheduledJobRecord job) {
        if (job == null || job.jobId.isEmpty()) return;
        SQLiteDatabase db = getWritableDatabase();
        ContentValues cv = new ContentValues();
        cv.put("job_id", job.jobId);
        cv.put("android_job_id", job.androidJobId);
        cv.put("mode", job.mode);
        cv.put("action_type", job.actionType);
        cv.put("action_payload_json", job.actionPayloadJson);
        cv.put("delay_ms", job.delayMs);
        cv.put("interval_ms", job.intervalMs);
        cv.put("network_type", job.networkType);
        cv.put("requires_charging", job.requiresCharging ? 1 : 0);
        cv.put("requires_battery_not_low", job.requiresBatteryNotLow ? 1 : 0);
        cv.put("requires_device_idle", job.requiresDeviceIdle ? 1 : 0);
        cv.put("persisted", job.persisted ? 1 : 0);
        cv.put("status", job.status);
        cv.put("created_at_ms", job.createdAtMs);
        cv.put("last_run_at_ms", job.lastRunAtMs);
        cv.put("run_count", job.runCount);
        cv.put("last_result", job.lastResult);
        db.insertWithOnConflict(TABLE_NATIVE_JOBS, null, cv, SQLiteDatabase.CONFLICT_REPLACE);
    }

    @Override
    public synchronized NativeJobSchedulerStore.ScheduledJobRecord findNativeJobById(String jobId) {
        if (jobId == null || jobId.trim().isEmpty()) return null;
        SQLiteDatabase db = getReadableDatabase();
        try (Cursor c = db.query(
                TABLE_NATIVE_JOBS,
                NATIVE_JOB_COLUMNS,
                "job_id = ?",
                new String[]{jobId.trim()},
                null, null, null, "1")) {
            return c.moveToFirst() ? readNativeJobCursor(c) : null;
        }
    }

    @Override
    public synchronized NativeJobSchedulerStore.ScheduledJobRecord findNativeJobByAndroidId(int androidJobId) {
        SQLiteDatabase db = getReadableDatabase();
        try (Cursor c = db.query(
                TABLE_NATIVE_JOBS,
                NATIVE_JOB_COLUMNS,
                "android_job_id = ?",
                new String[]{String.valueOf(androidJobId)},
                null, null, "created_at_ms DESC", "1")) {
            return c.moveToFirst() ? readNativeJobCursor(c) : null;
        }
    }

    @Override
    public synchronized List<NativeJobSchedulerStore.ScheduledJobRecord> listNativeJobs(int limit) {
        int cap = Math.max(1, Math.min(200, limit));
        SQLiteDatabase db = getReadableDatabase();
        List<NativeJobSchedulerStore.ScheduledJobRecord> out = new ArrayList<>();
        try (Cursor c = db.query(
                TABLE_NATIVE_JOBS,
                NATIVE_JOB_COLUMNS,
                null, null, null, null,
                "created_at_ms DESC",
                String.valueOf(cap))) {
            while (c.moveToNext()) {
                out.add(readNativeJobCursor(c));
            }
        }
        return out;
    }

    @Override
    public synchronized boolean markNativeJobCancelled(String jobId) {
        if (jobId == null || jobId.trim().isEmpty()) return false;
        ContentValues cv = new ContentValues();
        cv.put("status", NativeJobSchedulerStore.STATUS_CANCELLED);
        int updated = getWritableDatabase().update(
            TABLE_NATIVE_JOBS,
            cv,
            "job_id = ?",
            new String[]{jobId.trim()}
        );
        return updated > 0;
    }

    @Override
    public synchronized int markAllNativeJobsCancelled() {
        ContentValues cv = new ContentValues();
        cv.put("status", NativeJobSchedulerStore.STATUS_CANCELLED);
        return getWritableDatabase().update(
            TABLE_NATIVE_JOBS,
            cv,
            "status = ?",
            new String[]{NativeJobSchedulerStore.STATUS_SCHEDULED}
        );
    }

    private static final String[] NATIVE_JOB_COLUMNS = new String[]{
        "job_id", "android_job_id", "mode", "action_type", "action_payload_json",
        "delay_ms", "interval_ms", "network_type", "requires_charging",
        "requires_battery_not_low", "requires_device_idle", "persisted",
        "status", "created_at_ms", "last_run_at_ms", "run_count", "last_result"
    };

    private static NativeJobSchedulerStore.ScheduledJobRecord readNativeJobCursor(Cursor c) {
        return new NativeJobSchedulerStore.ScheduledJobRecord(
            c.getString(0),
            c.getInt(1),
            c.getString(2),
            c.getString(3),
            c.getString(4),
            c.getLong(5),
            c.getLong(6),
            c.getString(7),
            c.getInt(8) != 0,
            c.getInt(9) != 0,
            c.getInt(10) != 0,
            c.getInt(11) != 0,
            c.getString(12),
            c.getLong(13),
            c.getLong(14),
            c.getInt(15),
            c.getString(16)
        );
    }

    private static void ensureRuntimeTemplatesTable(SQLiteDatabase db) {
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS " + TABLE_RUNTIME_TEMPLATES + " ("
            + "id TEXT PRIMARY KEY, "
            + "version TEXT NOT NULL, "
            + "expected_package TEXT NOT NULL, "
            + "execution_mode TEXT NOT NULL, "
            + "raw_json TEXT NOT NULL, "
            + "created_at_ms INTEGER NOT NULL, "
            + "updated_at_ms INTEGER NOT NULL)"
        );
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_runtime_tpl_updated ON "
            + TABLE_RUNTIME_TEMPLATES + "(updated_at_ms DESC)");
    }

    @Override
    public synchronized void save(RuntimeTemplateRegistry.PersistedTemplate row) {
        if (row == null || row.id.isEmpty()) return;
        SQLiteDatabase db = getWritableDatabase();
        ContentValues cv = new ContentValues();
        cv.put("id", row.id);
        cv.put("version", row.version);
        cv.put("expected_package", row.expectedPackage);
        cv.put("execution_mode", row.executionMode);
        cv.put("raw_json", row.rawJson);
        cv.put("created_at_ms", row.createdAtMs);
        cv.put("updated_at_ms", row.updatedAtMs);
        db.insertWithOnConflict(TABLE_RUNTIME_TEMPLATES, null, cv, SQLiteDatabase.CONFLICT_REPLACE);
    }

    @Override
    public synchronized boolean delete(String templateId) {
        String safeId = TemplateModel.safe(templateId).trim();
        if (safeId.isEmpty()) return false;
        int deleted = getWritableDatabase().delete(
            TABLE_RUNTIME_TEMPLATES,
            "id = ?",
            new String[]{safeId}
        );
        return deleted > 0;
    }

    @Override
    public synchronized List<RuntimeTemplateRegistry.PersistedTemplate> loadAll() {
        SQLiteDatabase db = getReadableDatabase();
        List<RuntimeTemplateRegistry.PersistedTemplate> out = new ArrayList<>();
        try (Cursor c = db.query(
                TABLE_RUNTIME_TEMPLATES,
                new String[]{"id", "version", "expected_package", "execution_mode", "raw_json", "created_at_ms", "updated_at_ms"},
                null, null, null, null, "created_at_ms ASC, id ASC")) {
            while (c.moveToNext()) {
                out.add(new RuntimeTemplateRegistry.PersistedTemplate(
                    c.getString(0),
                    c.getString(1),
                    c.getString(2),
                    c.getString(3),
                    c.getString(4),
                    c.getLong(5),
                    c.getLong(6)
                ));
            }
        }
        return out;
    }

    @Override
    public synchronized int count() {
        SQLiteDatabase db = getReadableDatabase();
        try (Cursor c = db.rawQuery("SELECT COUNT(*) FROM " + TABLE_RUNTIME_TEMPLATES, null)) {
            if (c.moveToFirst()) return c.getInt(0);
            return 0;
        }
    }

    private static void ensureDedupTable(SQLiteDatabase db) {
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS " + TABLE_DEDUP + " ("
            + "id INTEGER PRIMARY KEY AUTOINCREMENT, "
            + "flow_id TEXT NOT NULL, "
            + "target_key TEXT NOT NULL, "
            + "content_hash TEXT NOT NULL, "
            + "sent_at_ms INTEGER NOT NULL, "
            + "run_id TEXT NOT NULL, "
            + "UNIQUE(flow_id, target_key, content_hash))"
        );
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_dedup_flow_ts ON " + TABLE_DEDUP + "(flow_id, sent_at_ms DESC)");
    }

    @Override
    public synchronized boolean hasSent(String flowId, String targetKey, String contentHash) {
        SQLiteDatabase db = getReadableDatabase();
        try (Cursor c = db.query(
                TABLE_DEDUP,
                new String[]{"id"},
                "flow_id = ? AND target_key = ? AND content_hash = ?",
                new String[]{
                    TemplateModel.safe(flowId).trim(),
                    FlowDeduplicationStore.normalizeTargetKey(targetKey),
                    TemplateModel.safe(contentHash)
                },
                null,
                null,
                null,
                "1")) {
            return c.moveToFirst();
        }
    }

    @Override
    public synchronized boolean recordSent(FlowDeduplicationStore.DeliveryRecord record) {
        if (record == null) return false;
        try {
            SQLiteDatabase db = getWritableDatabase();
            ContentValues cv = new ContentValues();
            cv.put("flow_id", record.flowId);
            cv.put("target_key", record.targetKey);
            cv.put("content_hash", record.contentHash);
            cv.put("sent_at_ms", record.sentAtMs);
            cv.put("run_id", record.runId);
            long rowId = db.insertWithOnConflict(TABLE_DEDUP, null, cv, SQLiteDatabase.CONFLICT_REPLACE);
            return rowId != -1L;
        } catch (Exception error) {
            return false;
        }
    }

    @Override
    public synchronized List<FlowDeduplicationStore.DeliveryRecord> listByFlow(String flowId, int limit) {
        int cap = Math.max(1, Math.min(500, limit));
        String safeFlow = TemplateModel.safe(flowId).trim();
        SQLiteDatabase db = getReadableDatabase();
        List<FlowDeduplicationStore.DeliveryRecord> out = new ArrayList<>();
        try (Cursor c = db.query(
                TABLE_DEDUP,
                new String[]{"flow_id", "target_key", "content_hash", "sent_at_ms", "run_id"},
                safeFlow.isEmpty() ? null : "flow_id = ?",
                safeFlow.isEmpty() ? null : new String[]{safeFlow},
                null,
                null,
                "sent_at_ms DESC, id DESC",
                String.valueOf(cap))) {
            while (c.moveToNext()) {
                out.add(new FlowDeduplicationStore.DeliveryRecord(
                    c.getString(0),
                    c.getString(1),
                    c.getString(2),
                    c.getLong(3),
                    c.getString(4)
                ));
            }
        }
        return out;
    }

    @Override
    public synchronized int clearByFlow(String flowId) {
        String safeFlow = TemplateModel.safe(flowId).trim();
        if (safeFlow.isEmpty()) return 0;
        return getWritableDatabase().delete(
            TABLE_DEDUP,
            "flow_id = ?",
            new String[]{safeFlow}
        );
    }

    @Override
    public synchronized int clearAll() {
        return getWritableDatabase().delete(TABLE_DEDUP, null, null);
    }

    @Override
    public synchronized int countAll() {
        SQLiteDatabase db = getReadableDatabase();
        try (Cursor c = db.rawQuery("SELECT COUNT(*) FROM " + TABLE_DEDUP, null)) {
            if (c.moveToFirst()) return c.getInt(0);
            return 0;
        }
    }

    @Override
    public synchronized void save(String key, String json) {
        if (key == null || json == null) return;
        SQLiteDatabase db = getWritableDatabase();
        ContentValues cv = new ContentValues();
        cv.put("persist_key", key);
        cv.put("context_json", json);
        cv.put("updated_at_ms", System.currentTimeMillis());
        db.insertWithOnConflict(TABLE_CHECKPOINTS, null, cv, SQLiteDatabase.CONFLICT_REPLACE);
    }

    @Override
    public synchronized String load(String key) {
        if (key == null) return null;
        SQLiteDatabase db = getReadableDatabase();
        try (Cursor c = db.query(
                TABLE_CHECKPOINTS,
                new String[]{"context_json"},
                "persist_key = ?",
                new String[]{key},
                null,
                null,
                null)) {
            if (c.moveToFirst()) {
                return c.getString(0);
            }
            return null;
        }
    }

    @Override
    public synchronized void clear(String key) {
        if (key == null) return;
        getWritableDatabase().delete(TABLE_CHECKPOINTS, "persist_key = ?", new String[]{key});
    }

    @Override
    public synchronized void append(ExecutionStateMachine.LogEntry entry) {
        if (entry == null) return;
        SQLiteDatabase db = getWritableDatabase();
        ContentValues cv = new ContentValues();
        cv.put("timestamp_ms", entry.timestampMs);
        cv.put("run_id", entry.runId);
        cv.put("step_index", entry.stepIndex);
        cv.put("step_action", entry.stepAction);
        cv.put("from_state", entry.fromState == null ? "" : entry.fromState.name());
        cv.put("to_state", entry.toState == null ? "" : entry.toState.name());
        cv.put("duration_ms", entry.durationMs);
        cv.put("reason", entry.reason);
        cv.put("error", entry.error);
        db.insert(TABLE_EVENTS, null, cv);
        db.execSQL(
            "DELETE FROM " + TABLE_EVENTS + " WHERE id NOT IN ("
            + "SELECT id FROM " + TABLE_EVENTS + " ORDER BY id DESC LIMIT " + MAX_STORED_EVENTS + ")"
        );
    }

    @Override
    public synchronized List<ExecutionStateMachine.LogEntry> recent(int limit) {
        int cap = Math.max(1, Math.min(200, limit));
        SQLiteDatabase db = getReadableDatabase();
        List<ExecutionStateMachine.LogEntry> out = new ArrayList<>();
        try (Cursor c = db.query(
                TABLE_EVENTS,
                new String[]{"timestamp_ms", "run_id", "step_index", "step_action", "from_state", "to_state", "duration_ms", "reason", "error"},
                null,
                null,
                null,
                null,
                "id DESC",
                String.valueOf(cap))) {
            while (c.moveToNext()) {
                ExecutionStateMachine.State from = parseStateNullable(c.getString(4));
                ExecutionStateMachine.State to = parseStateNullable(c.getString(5));
                out.add(new ExecutionStateMachine.LogEntry(
                    c.getLong(0),
                    c.getString(1),
                    c.getInt(2),
                    c.getString(3),
                    from,
                    to,
                    c.getLong(6),
                    c.getString(7),
                    c.getString(8)
                ));
            }
        }
        Collections.reverse(out);
        return out;
    }

    private static ExecutionStateMachine.State parseStateNullable(String raw) {
        if (raw == null || raw.isEmpty()) return null;
        try {
            return ExecutionStateMachine.parseState(raw);
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }
}
