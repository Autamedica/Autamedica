package com.autamedica.companion;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Pure-Java persistent delivery deduplication registry (#1090).
 * Prevents duplicate sends across runs keyed by (flow_id, normalized_target_key, content_hash).
 * Backed by SQLite WAL in production and InMemoryBackend in JVM unit tests.
 */
final class FlowDeduplicationStore {
    static final class DeliveryRecord {
        final String flowId;
        final String targetKey;
        final String contentHash;
        final long sentAtMs;
        final String runId;

        DeliveryRecord(String flowId, String targetKey, String contentHash, long sentAtMs, String runId) {
            this.flowId = TemplateModel.safe(flowId).trim();
            this.targetKey = normalizeTargetKey(targetKey);
            this.contentHash = TemplateModel.safe(contentHash);
            this.sentAtMs = sentAtMs;
            this.runId = TemplateModel.safe(runId);
        }

        String toJson() {
            return "{\"flowId\":" + TemplateModel.JsonUtil.quote(flowId)
                + ",\"targetKey\":" + TemplateModel.JsonUtil.quote(targetKey)
                + ",\"contentHash\":" + TemplateModel.JsonUtil.quote(contentHash)
                + ",\"sentAtMs\":" + sentAtMs
                + ",\"runId\":" + TemplateModel.JsonUtil.quote(runId)
                + "}";
        }
    }

    interface Backend {
        boolean hasSent(String flowId, String targetKey, String contentHash);
        boolean recordSent(DeliveryRecord record);
        List<DeliveryRecord> listByFlow(String flowId, int limit);
        int clearByFlow(String flowId);
        int clearAll();
        int countAll();
    }

    static final class InMemoryBackend implements Backend {
        private final Map<String, DeliveryRecord> records = new LinkedHashMap<>();

        @Override public synchronized boolean hasSent(String flowId, String targetKey, String contentHash) {
            return records.containsKey(compositeKey(flowId, targetKey, contentHash));
        }

        @Override public synchronized boolean recordSent(DeliveryRecord record) {
            if (record == null) return false;
            records.put(compositeKey(record.flowId, record.targetKey, record.contentHash), record);
            return true;
        }

        @Override public synchronized List<DeliveryRecord> listByFlow(String flowId, int limit) {
            int cap = Math.max(1, Math.min(500, limit));
            String safeFlow = TemplateModel.safe(flowId).trim();
            List<DeliveryRecord> out = new ArrayList<>();
            for (DeliveryRecord record : records.values()) {
                if (safeFlow.isEmpty() || record.flowId.equals(safeFlow)) {
                    out.add(record);
                }
            }
            Collections.reverse(out);
            return out.size() > cap ? new ArrayList<>(out.subList(0, cap)) : out;
        }

        @Override public synchronized int clearByFlow(String flowId) {
            String safeFlow = TemplateModel.safe(flowId).trim();
            if (safeFlow.isEmpty()) return 0;
            int before = records.size();
            records.entrySet().removeIf(entry -> entry.getValue().flowId.equals(safeFlow));
            return before - records.size();
        }

        @Override public synchronized int clearAll() {
            int count = records.size();
            records.clear();
            return count;
        }

        @Override public synchronized int countAll() {
            return records.size();
        }
    }

    private volatile Backend backend;

    FlowDeduplicationStore(Backend backend) {
        this.backend = backend == null ? new InMemoryBackend() : backend;
    }

    void attachBackend(Backend backend) {
        if (backend != null) {
            this.backend = backend;
        }
    }

    boolean hasSent(String flowId, String targetKey, String contentHash) {
        return backend.hasSent(
            TemplateModel.safe(flowId).trim(),
            normalizeTargetKey(targetKey),
            TemplateModel.safe(contentHash)
        );
    }

    boolean recordSent(String flowId, String targetKey, String contentHash, long sentAtMs, String runId) {
        try {
            return backend.recordSent(new DeliveryRecord(flowId, targetKey, contentHash, sentAtMs, runId));
        } catch (RuntimeException error) {
            return false;
        }
    }

    List<DeliveryRecord> listByFlow(String flowId, int limit) {
        return backend.listByFlow(TemplateModel.safe(flowId).trim(), limit);
    }

    int clearByFlow(String flowId) {
        return backend.clearByFlow(TemplateModel.safe(flowId).trim());
    }

    int clearScoped(String flowId, boolean all) {
        if (all) {
            return clearAll();
        }
        String safeFlow = TemplateModel.safe(flowId).trim();
        if (safeFlow.isEmpty()) {
            throw new IllegalArgumentException("flow_id_or_all_required");
        }
        return clearByFlow(safeFlow);
    }

    int clearAll() {
        return backend.clearAll();
    }

    int countAll() {
        return backend.countAll();
    }

    static String normalizeTargetKey(String raw) {
        if (raw == null) return "";
        return raw.trim().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
    }

    static String compositeKey(String flowId, String targetKey, String contentHash) {
        return TemplateModel.safe(flowId).trim() + "\u001f"
            + normalizeTargetKey(targetKey) + "\u001f"
            + TemplateModel.safe(contentHash);
    }

    static String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(TemplateModel.safe(input).getBytes(StandardCharsets.UTF_8));
            StringBuilder out = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                out.append(String.format(Locale.ROOT, "%02x", b));
            }
            return out.toString();
        } catch (Exception error) {
            throw new IllegalStateException("SHA-256 unavailable", error);
        }
    }
}
