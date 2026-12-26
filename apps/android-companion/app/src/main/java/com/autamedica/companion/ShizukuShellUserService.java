package com.autamedica.companion;

import android.content.Context;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Privileged Shizuku UserService running inside the Shizuku server process (UID 2000 shell
 * on ADB / UID 0 on root). Executes bounded commands and terminates cleanly on destroy().
 */
public final class ShizukuShellUserService extends IShizukuShellService.Stub {
    private final Set<Process> activeProcesses = Collections.newSetFromMap(new ConcurrentHashMap<>());

    public ShizukuShellUserService() {}

    public ShizukuShellUserService(Context context) {
        // Intentionally avoid touching context/Application methods here because MIUI
        // LoadedApk.makeApplicationInner can throw when UserService runs in Shizuku's process.
    }

    @Override
    public void destroy() {
        for (Process proc : activeProcesses) {
            try {
                proc.destroyForcibly();
            } catch (Throwable ignored) {}
        }
        activeProcesses.clear();
        System.exit(0);
    }

    @Override
    public int pingUid() {
        return android.os.Process.myUid();
    }

    @Override
    public String execJson(String command, int timeoutMs, int maxOutputBytes) {
        long startNs = System.nanoTime();
        int uid = android.os.Process.myUid();
        try {
            ShizukuBridgePolicy.validateCommand(command);
        } catch (IllegalArgumentException invalid) {
            return errorJson("invalid_command", invalid.getMessage(), startNs, uid);
        }

        int effectiveTimeoutMs = ShizukuBridgePolicy.clampTimeoutMs(timeoutMs);
        int effectiveMaxBytes = ShizukuBridgePolicy.clampMaxOutputBytes(maxOutputBytes);
        Process process = null;
        try {
            process = new ProcessBuilder("/system/bin/sh", "-c", command)
                .redirectErrorStream(false)
                .start();
            activeProcesses.add(process);

            AtomicInteger remainingBytes = new AtomicInteger(effectiveMaxBytes);
            AtomicBoolean truncated = new AtomicBoolean(false);
            ByteArrayOutputStream stdoutBuf = new ByteArrayOutputStream();
            ByteArrayOutputStream stderrBuf = new ByteArrayOutputStream();

            final Process procRef = process;
            Thread stdoutReader = new Thread(
                () -> drainStream(procRef.getInputStream(), stdoutBuf, remainingBytes, truncated),
                "shizuku-stdout"
            );
            Thread stderrReader = new Thread(
                () -> drainStream(procRef.getErrorStream(), stderrBuf, remainingBytes, truncated),
                "shizuku-stderr"
            );
            stdoutReader.setDaemon(true);
            stderrReader.setDaemon(true);
            stdoutReader.start();
            stderrReader.start();

            boolean finished = process.waitFor(effectiveTimeoutMs, TimeUnit.MILLISECONDS);
            boolean timedOut = !finished;
            int exitCode = -1;
            if (timedOut) {
                process.destroyForcibly();
                process.waitFor(1_000L, TimeUnit.MILLISECONDS);
            } else {
                exitCode = process.exitValue();
            }

            stdoutReader.join(1_500L);
            stderrReader.join(1_500L);

            long durationMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startNs);
            return new JSONObject()
                .put("ok", !timedOut && exitCode == 0)
                .put("exitCode", exitCode)
                .put("timedOut", timedOut)
                .put("truncated", truncated.get())
                .put("stdout", new String(stdoutBuf.toByteArray(), StandardCharsets.UTF_8))
                .put("stderr", new String(stderrBuf.toByteArray(), StandardCharsets.UTF_8))
                .put("durationMs", durationMs)
                .put("uid", uid)
                .toString();
        } catch (Throwable error) {
            if (process != null) {
                try {
                    process.destroyForcibly();
                } catch (Throwable ignored) {}
            }
            String details = error.getClass().getSimpleName()
                + (error.getMessage() != null ? ": " + error.getMessage() : "");
            return errorJson("exec_failed", details, startNs, uid);
        } finally {
            if (process != null) {
                activeProcesses.remove(process);
            }
        }
    }

    private static void drainStream(
            InputStream stream,
            ByteArrayOutputStream sink,
            AtomicInteger remainingBytes,
            AtomicBoolean truncated) {
        byte[] buf = new byte[4096];
        try (InputStream in = stream) {
            int read;
            while ((read = in.read(buf)) != -1) {
                int granted = tryReserveBytes(remainingBytes, read);
                if (granted > 0) {
                    sink.write(buf, 0, granted);
                }
                if (granted < read) {
                    truncated.set(true);
                }
            }
        } catch (Throwable ignored) {}
    }

    private static int tryReserveBytes(AtomicInteger remainingBytes, int requested) {
        while (true) {
            int available = remainingBytes.get();
            if (available <= 0) return 0;
            int granted = Math.min(available, requested);
            if (remainingBytes.compareAndSet(available, available - granted)) {
                return granted;
            }
        }
    }

    private static String errorJson(String reason, String error, long startNs, int uid) {
        long durationMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startNs);
        try {
            return new JSONObject()
                .put("ok", false)
                .put("reason", reason)
                .put("error", error == null ? reason : error)
                .put("exitCode", -1)
                .put("timedOut", false)
                .put("truncated", false)
                .put("stdout", "")
                .put("stderr", "")
                .put("durationMs", durationMs)
                .put("uid", uid)
                .toString();
        } catch (Throwable ignored) {
            return "{\"ok\":false,\"reason\":\"exec_failed\",\"exitCode\":-1}";
        }
    }
}
