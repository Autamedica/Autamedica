package com.autamedica.companion;

/**
 * Pure-Java security, clamping, state-classification, and backoff policy for the
 * persistent Shizuku bridge. Kept free of Android framework dependencies so every
 * invariant is covered directly by JVM JUnit tests.
 */
final class ShizukuBridgePolicy {
    static final String SHIZUKU_PACKAGE = "moe.shizuku.privileged.api";
    static final int DEFAULT_TIMEOUT_MS = 10_000;
    static final int MIN_TIMEOUT_MS = 200;
    static final int MAX_TIMEOUT_MS = 20_000;
    static final int DEFAULT_MAX_OUTPUT_BYTES = 65_536;
    static final int MIN_MAX_OUTPUT_BYTES = 1_024;
    static final int MAX_MAX_OUTPUT_BYTES = 262_144;
    static final int MAX_COMMAND_LENGTH = 16_384;
    static final long BIND_STALL_TIMEOUT_MS = 15_000L;
    static final long RECONNECT_WAIT_DEFAULT_MS = 5_000L;
    static final long RECONNECT_WAIT_MIN_MS = 500L;
    static final long RECONNECT_WAIT_MAX_MS = 15_000L;

    enum State {
        NOT_INSTALLED,
        STOPPED,
        PRE_V11_UNSUPPORTED,
        PERMISSION_REQUIRED,
        AWAITING_BIND,
        BINDING,
        READY
    }

    private ShizukuBridgePolicy() {}

    static boolean isExecutionAllowed(TailscaleNetworkPolicy.ListenerKind kind) {
        return kind == TailscaleNetworkPolicy.ListenerKind.LOOPBACK;
    }

    static int clampTimeoutMs(long requestedMs) {
        if (requestedMs <= 0L) return DEFAULT_TIMEOUT_MS;
        if (requestedMs < MIN_TIMEOUT_MS) return MIN_TIMEOUT_MS;
        if (requestedMs > MAX_TIMEOUT_MS) return MAX_TIMEOUT_MS;
        return (int) requestedMs;
    }

    static int clampMaxOutputBytes(int requestedBytes) {
        if (requestedBytes <= 0) return DEFAULT_MAX_OUTPUT_BYTES;
        if (requestedBytes < MIN_MAX_OUTPUT_BYTES) return MIN_MAX_OUTPUT_BYTES;
        if (requestedBytes > MAX_MAX_OUTPUT_BYTES) return MAX_MAX_OUTPUT_BYTES;
        return requestedBytes;
    }

    static long clampReconnectWaitMs(long requestedMs) {
        if (requestedMs <= 0L) return RECONNECT_WAIT_DEFAULT_MS;
        if (requestedMs < RECONNECT_WAIT_MIN_MS) return RECONNECT_WAIT_MIN_MS;
        if (requestedMs > RECONNECT_WAIT_MAX_MS) return RECONNECT_WAIT_MAX_MS;
        return requestedMs;
    }

    static String validateCommand(String command) {
        if (command == null || command.trim().isEmpty()) {
            throw new IllegalArgumentException("command must be a non-empty string");
        }
        if (command.length() > MAX_COMMAND_LENGTH) {
            throw new IllegalArgumentException(
                "command exceeds maximum length of " + MAX_COMMAND_LENGTH + " characters"
            );
        }
        return command;
    }

    static State classifyState(
            boolean installed,
            boolean binderAlive,
            boolean preV11,
            boolean permissionGranted,
            boolean userServiceBound,
            boolean bindingInProgress) {
        if (!installed) return State.NOT_INSTALLED;
        if (!binderAlive) return State.STOPPED;
        if (preV11) return State.PRE_V11_UNSUPPORTED;
        if (!permissionGranted) return State.PERMISSION_REQUIRED;
        if (userServiceBound) return State.READY;
        if (bindingInProgress) return State.BINDING;
        return State.AWAITING_BIND;
    }

    static long computeBackoffMs(int consecutiveFailures) {
        if (consecutiveFailures <= 0) return 0L;
        if (consecutiveFailures == 1) return 2_000L;
        if (consecutiveFailures == 2) return 4_000L;
        if (consecutiveFailures == 3) return 8_000L;
        if (consecutiveFailures == 4) return 15_000L;
        return 30_000L;
    }
}
