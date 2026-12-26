package com.autamedica.companion;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Deque;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Privacy-safe audit trail for native capability invocations (#1322).
 *
 * Records ONLY capability name, action, outcome, duration, timestamp, and whether on-screen
 * approval (capability 12) was used. NEVER stores or formats sensitive content (clipboard text,
 * coordinates, photos, notification text, dialog inputs, or tokens).
 */
final class NativeCapabilityAuditLog {
    static final int DEFAULT_MAX_IN_MEMORY = 500;

    static final class AuditRecord {
        final long id;
        final long timestampMs;
        final String capability;
        final String action;
        final boolean ok;
        final String outcome;
        final long durationMs;
        final boolean approvalUsed;

        AuditRecord(
                long id,
                long timestampMs,
                String capability,
                String action,
                boolean ok,
                String outcome,
                long durationMs,
                boolean approvalUsed) {
            this.id = id;
            this.timestampMs = timestampMs;
            this.capability = sanitizeToken(capability, "unknown");
            this.action = sanitizeToken(action, "invoke");
            this.ok = ok;
            this.outcome = sanitizeToken(outcome, ok ? "ok" : "error");
            this.durationMs = Math.max(0L, durationMs);
            this.approvalUsed = approvalUsed;
        }
    }

    interface Backend {
        void appendNativeAudit(AuditRecord record);

        List<AuditRecord> recentNativeAudit(int limit, String capabilityFilter);
    }

    private final int maxInMemory;
    private final AtomicLong seq = new AtomicLong(0L);
    private final Deque<AuditRecord> ring = new ArrayDeque<>();
    private Backend backend;

    NativeCapabilityAuditLog() {
        this(DEFAULT_MAX_IN_MEMORY);
    }

    NativeCapabilityAuditLog(int maxInMemory) {
        this.maxInMemory = Math.max(10, maxInMemory);
    }

    synchronized void attachBackend(Backend newBackend) {
        this.backend = newBackend;
    }

    AuditRecord record(
            long timestampMs,
            String capability,
            String action,
            boolean ok,
            String outcome,
            long durationMs,
            boolean approvalUsed) {
        AuditRecord entry = new AuditRecord(
            seq.incrementAndGet(),
            timestampMs,
            capability,
            action,
            ok,
            outcome,
            durationMs,
            approvalUsed
        );
        Backend targetBackend;
        synchronized (this) {
            ring.addLast(entry);
            while (ring.size() > maxInMemory) {
                ring.removeFirst();
            }
            targetBackend = this.backend;
        }
        if (targetBackend != null) {
            try {
                targetBackend.appendNativeAudit(entry);
            } catch (Exception ignored) {
                // Never fail a capability call due to audit storage errors.
            }
        }
        return entry;
    }

    List<AuditRecord> recent(int limit, String capabilityFilter) {
        int cap = Math.max(1, Math.min(200, limit));
        String filter = capabilityFilter == null ? "" : capabilityFilter.trim().toLowerCase(Locale.ROOT);
        Backend targetBackend;
        synchronized (this) {
            targetBackend = this.backend;
        }
        if (targetBackend != null) {
            try {
                return targetBackend.recentNativeAudit(cap, filter);
            } catch (Exception ignored) {
                // Fallback to in-memory ring below.
            }
        }
        synchronized (this) {
            List<AuditRecord> out = new ArrayList<>();
            List<AuditRecord> all = new ArrayList<>(ring);
            for (int i = all.size() - 1; i >= 0 && out.size() < cap; i--) {
                AuditRecord rec = all.get(i);
                if (filter.isEmpty() || rec.capability.equals(filter)) {
                    out.add(rec);
                }
            }
            Collections.reverse(out);
            return out;
        }
    }

    synchronized int inMemoryCount() {
        return ring.size();
    }

    static String formatSafeLogLine(AuditRecord rec) {
        if (rec == null) return "native_cap empty";
        return "native_cap cap=" + rec.capability
            + " action=" + rec.action
            + " ok=" + rec.ok
            + " outcome=" + rec.outcome
            + " duration_ms=" + rec.durationMs
            + " approval=" + rec.approvalUsed;
    }

    private static String sanitizeToken(String raw, String fallback) {
        if (raw == null) return fallback;
        String cleaned = raw.trim().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_.-]", "_");
        if (cleaned.isEmpty()) return fallback;
        return cleaned.length() > 48 ? cleaned.substring(0, 48) : cleaned;
    }
}
