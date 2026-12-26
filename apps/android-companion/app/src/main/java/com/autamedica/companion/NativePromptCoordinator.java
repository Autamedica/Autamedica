package com.autamedica.companion;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Pure-Java thread-safe request/response coordinator for interactive native prompts
 * (dialog, biometric/on-screen approval, runtime permission prompt, focus-assisted clipboard read).
 *
 * Guarantees bounded timeouts, clean UI dismissal on timeout, and idempotent completion so late
 * UI callbacks can never corrupt state or hang caller threads.
 */
final class NativePromptCoordinator {

    static final class PromptResult {
        final boolean ok;
        final String action;
        final String reason;
        final String error;
        final String textValue;
        final Boolean booleanValue;
        final Integer selectedIndex;
        final String selectedValue;
        final List<Integer> selectedIndices;
        final List<String> selectedValues;
        final String method;
        final Map<String, Boolean> permissionGrants;

        private PromptResult(
                boolean ok,
                String action,
                String reason,
                String error,
                String textValue,
                Boolean booleanValue,
                Integer selectedIndex,
                String selectedValue,
                List<Integer> selectedIndices,
                List<String> selectedValues,
                String method,
                Map<String, Boolean> permissionGrants) {
            this.ok = ok;
            this.action = action == null ? "" : action;
            this.reason = reason == null ? "" : reason;
            this.error = error == null ? "" : error;
            this.textValue = textValue;
            this.booleanValue = booleanValue;
            this.selectedIndex = selectedIndex;
            this.selectedValue = selectedValue;
            this.selectedIndices = selectedIndices == null ? Collections.emptyList() : Collections.unmodifiableList(selectedIndices);
            this.selectedValues = selectedValues == null ? Collections.emptyList() : Collections.unmodifiableList(selectedValues);
            this.method = method == null ? "" : method;
            this.permissionGrants = permissionGrants == null
                ? Collections.emptyMap()
                : Collections.unmodifiableMap(new LinkedHashMap<>(permissionGrants));
        }

        static PromptResult confirm(boolean confirmed) {
            return new PromptResult(
                true, confirmed ? "yes" : "no", "", "",
                null, confirmed, null, null, null, null, "", null
            );
        }

        static PromptResult text(String value) {
            return new PromptResult(
                true, "submitted", "", "",
                value == null ? "" : value, null, null, null, null, null, "", null
            );
        }

        static PromptResult singleSelect(int index, String value) {
            return new PromptResult(
                true, "selected", "", "",
                null, null, index, value, Collections.singletonList(index), Collections.singletonList(value), "", null
            );
        }

        static PromptResult multiSelect(List<Integer> indices, List<String> values) {
            return new PromptResult(
                true, "selected", "", "",
                null, null,
                indices != null && !indices.isEmpty() ? indices.get(0) : null,
                values != null && !values.isEmpty() ? values.get(0) : null,
                indices, values, "", null
            );
        }

        static PromptResult approvalApproved(String method) {
            return new PromptResult(
                true, "approved", "", "",
                null, Boolean.TRUE, null, null, null, null, method, null
            );
        }

        static PromptResult approvalRejected(String method, String detail) {
            return new PromptResult(
                false, "rejected", NativeCapabilityPolicy.ERR_USER_REJECTED,
                detail == null || detail.isEmpty() ? "Aprobación rechazada por el usuario" : detail,
                null, Boolean.FALSE, null, null, null, null, method, null
            );
        }

        static PromptResult cancelled(String method, String detail) {
            return new PromptResult(
                false, "cancelled", NativeCapabilityPolicy.ERR_USER_CANCELLED,
                detail == null || detail.isEmpty() ? "Operación cancelada por el usuario" : detail,
                null, Boolean.FALSE, null, null, null, null, method, null
            );
        }

        static PromptResult timeout(long timeoutMs) {
            return new PromptResult(
                false, "timeout", NativeCapabilityPolicy.ERR_TIMEOUT,
                "La espera expiró luego de " + timeoutMs + " ms",
                null, Boolean.FALSE, null, null, null, null, "", null
            );
        }

        static PromptResult unavailable(String detail) {
            return new PromptResult(
                false, "unavailable", NativeCapabilityPolicy.ERR_HARDWARE_UNAVAILABLE,
                detail == null || detail.isEmpty() ? "Hardware o servicio no disponible" : detail,
                null, Boolean.FALSE, null, null, null, null, "", null
            );
        }

        static PromptResult permissions(Map<String, Boolean> grants) {
            return new PromptResult(
                true, "permissions_result", "", "",
                null, null, null, null, null, null, "", grants
            );
        }

        static PromptResult failure(String reason, String error) {
            return new PromptResult(
                false, "error", reason, error,
                null, null, null, null, null, null, "", null
            );
        }
    }

    private static final class PendingEntry {
        final CompletableFuture<PromptResult> future = new CompletableFuture<>();
        final AtomicBoolean cancelDispatched = new AtomicBoolean(false);
        volatile boolean cancelled = false;
        volatile Runnable cancelUi;

        void runCancelUiOnce() {
            Runnable r = cancelUi;
            if (r != null && cancelDispatched.compareAndSet(false, true)) {
                try { r.run(); } catch (Exception ignored) {}
            }
        }
    }

    private static final NativePromptCoordinator SHARED = new NativePromptCoordinator();

    private final ConcurrentHashMap<String, PendingEntry> pending = new ConcurrentHashMap<>();

    static NativePromptCoordinator shared() {
        return SHARED;
    }

    String createRequest() {
        String id = UUID.randomUUID().toString();
        pending.put(id, new PendingEntry());
        return id;
    }

    void attachCancelHandler(String requestId, Runnable cancelUi) {
        if (requestId == null) return;
        PendingEntry entry = pending.get(requestId);
        if (entry == null) {
            if (cancelUi != null) {
                try { cancelUi.run(); } catch (Exception ignored) {}
            }
            return;
        }
        entry.cancelUi = cancelUi;
        if (entry.cancelled) {
            entry.runCancelUiOnce();
        }
    }

    boolean complete(String requestId, PromptResult result) {
        if (requestId == null || result == null) return false;
        PendingEntry entry = pending.get(requestId);
        if (entry == null) return false;
        return entry.future.complete(result);
    }

    void cancelPending(String requestId, PromptResult reasonResult) {
        if (requestId == null) return;
        PendingEntry entry = pending.remove(requestId);
        if (entry == null) return;
        boolean won = reasonResult == null || entry.future.complete(reasonResult);
        if (won) {
            entry.cancelled = true;
            entry.runCancelUiOnce();
        }
    }

    PromptResult awaitResult(String requestId, long timeoutMs) {
        if (requestId == null) {
            return PromptResult.failure(NativeCapabilityPolicy.ERR_INTERNAL_ERROR, "Prompt request not found");
        }
        PendingEntry entry = pending.get(requestId);
        if (entry == null) {
            return PromptResult.failure(NativeCapabilityPolicy.ERR_INTERNAL_ERROR, "Prompt request not found");
        }
        long clamped = Math.max(100L, timeoutMs);
        try {
            return entry.future.get(clamped, TimeUnit.MILLISECONDS);
        } catch (TimeoutException timeout) {
            PromptResult timeoutResult = PromptResult.timeout(clamped);
            cancelPending(requestId, timeoutResult);
            return entry.future.getNow(timeoutResult);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            PromptResult cancelResult = PromptResult.cancelled("", "Interrumpido mientras esperaba respuesta");
            cancelPending(requestId, cancelResult);
            return entry.future.getNow(cancelResult);
        } catch (ExecutionException execErr) {
            Throwable cause = execErr.getCause() != null ? execErr.getCause() : execErr;
            return PromptResult.failure(
                NativeCapabilityPolicy.ERR_INTERNAL_ERROR,
                cause.getClass().getSimpleName() + ": " + cause.getMessage()
            );
        } finally {
            pending.remove(requestId, entry);
        }
    }

    int activeCount() {
        return pending.size();
    }
}
