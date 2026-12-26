package com.autamedica.companion;

import org.junit.Test;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.Assert.*;

/**
 * Pure-Java unit tests for {@link ShizukuBridgePolicy} and loopback-only enforcement
 * on Shizuku control/execution routes through {@link BridgeHttpFraming}.
 */
public class ShizukuBridgePolicyTest {

    @Test
    public void executionAllowedOnlyOnLoopback() {
        assertTrue(ShizukuBridgePolicy.isExecutionAllowed(TailscaleNetworkPolicy.ListenerKind.LOOPBACK));
        assertFalse(ShizukuBridgePolicy.isExecutionAllowed(TailscaleNetworkPolicy.ListenerKind.TAILSCALE));
        assertFalse(ShizukuBridgePolicy.isExecutionAllowed(null));
    }

    @Test
    public void timeoutClampingRespectsBoundsAndDefault() {
        assertEquals(ShizukuBridgePolicy.DEFAULT_TIMEOUT_MS, ShizukuBridgePolicy.clampTimeoutMs(0));
        assertEquals(ShizukuBridgePolicy.DEFAULT_TIMEOUT_MS, ShizukuBridgePolicy.clampTimeoutMs(-5));
        assertEquals(ShizukuBridgePolicy.MIN_TIMEOUT_MS, ShizukuBridgePolicy.clampTimeoutMs(50));
        assertEquals(10_000, ShizukuBridgePolicy.clampTimeoutMs(10_000));
        assertEquals(ShizukuBridgePolicy.MAX_TIMEOUT_MS, ShizukuBridgePolicy.clampTimeoutMs(99_999));

        assertEquals(ShizukuBridgePolicy.RECONNECT_WAIT_DEFAULT_MS, ShizukuBridgePolicy.clampReconnectWaitMs(0));
        assertEquals(ShizukuBridgePolicy.RECONNECT_WAIT_MIN_MS, ShizukuBridgePolicy.clampReconnectWaitMs(100));
        assertEquals(ShizukuBridgePolicy.RECONNECT_WAIT_MAX_MS, ShizukuBridgePolicy.clampReconnectWaitMs(60_000));
    }

    @Test
    public void maxOutputBytesClampingRespectsBinderSafeCap() {
        assertEquals(ShizukuBridgePolicy.DEFAULT_MAX_OUTPUT_BYTES, ShizukuBridgePolicy.clampMaxOutputBytes(0));
        assertEquals(ShizukuBridgePolicy.DEFAULT_MAX_OUTPUT_BYTES, ShizukuBridgePolicy.clampMaxOutputBytes(-10));
        assertEquals(ShizukuBridgePolicy.MIN_MAX_OUTPUT_BYTES, ShizukuBridgePolicy.clampMaxOutputBytes(128));
        assertEquals(65_536, ShizukuBridgePolicy.clampMaxOutputBytes(65_536));
        assertEquals(ShizukuBridgePolicy.MAX_MAX_OUTPUT_BYTES, ShizukuBridgePolicy.clampMaxOutputBytes(2_000_000));
    }

    @Test
    public void commandValidationRejectsInvalidInputs() {
        assertEquals("id", ShizukuBridgePolicy.validateCommand("id"));

        try {
            ShizukuBridgePolicy.validateCommand(null);
            fail("Expected IllegalArgumentException for null command");
        } catch (IllegalArgumentException expected) {}

        try {
            ShizukuBridgePolicy.validateCommand("");
            fail("Expected IllegalArgumentException for empty command");
        } catch (IllegalArgumentException expected) {}

        try {
            ShizukuBridgePolicy.validateCommand("   \t\n  ");
            fail("Expected IllegalArgumentException for whitespace command");
        } catch (IllegalArgumentException expected) {}

        StringBuilder tooLong = new StringBuilder();
        for (int i = 0; i < ShizukuBridgePolicy.MAX_COMMAND_LENGTH + 1; i++) {
            tooLong.append('a');
        }
        try {
            ShizukuBridgePolicy.validateCommand(tooLong.toString());
            fail("Expected IllegalArgumentException for oversized command");
        } catch (IllegalArgumentException expected) {}
    }

    @Test
    public void stateClassificationCoversLifecycle() {
        assertEquals(
            ShizukuBridgePolicy.State.NOT_INSTALLED,
            ShizukuBridgePolicy.classifyState(false, false, false, false, false, false)
        );
        assertEquals(
            ShizukuBridgePolicy.State.STOPPED,
            ShizukuBridgePolicy.classifyState(true, false, false, true, false, false)
        );
        assertEquals(
            ShizukuBridgePolicy.State.PRE_V11_UNSUPPORTED,
            ShizukuBridgePolicy.classifyState(true, true, true, true, false, false)
        );
        assertEquals(
            ShizukuBridgePolicy.State.PERMISSION_REQUIRED,
            ShizukuBridgePolicy.classifyState(true, true, false, false, false, false)
        );
        assertEquals(
            ShizukuBridgePolicy.State.AWAITING_BIND,
            ShizukuBridgePolicy.classifyState(true, true, false, true, false, false)
        );
        assertEquals(
            ShizukuBridgePolicy.State.BINDING,
            ShizukuBridgePolicy.classifyState(true, true, false, true, false, true)
        );
        assertEquals(
            ShizukuBridgePolicy.State.READY,
            ShizukuBridgePolicy.classifyState(true, true, false, true, true, false)
        );
    }

    @Test
    public void backoffIsExponentialAndCapped() {
        assertEquals(0L, ShizukuBridgePolicy.computeBackoffMs(0));
        assertEquals(2_000L, ShizukuBridgePolicy.computeBackoffMs(1));
        assertEquals(4_000L, ShizukuBridgePolicy.computeBackoffMs(2));
        assertEquals(8_000L, ShizukuBridgePolicy.computeBackoffMs(3));
        assertEquals(15_000L, ShizukuBridgePolicy.computeBackoffMs(4));
        assertEquals(30_000L, ShizukuBridgePolicy.computeBackoffMs(5));
        assertEquals(30_000L, ShizukuBridgePolicy.computeBackoffMs(9));
    }

    @Test
    public void bridgeFramingTailscaleCallerIsDeniedByShizukuPolicy() throws Exception {
        final String token = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        final String bodyJson = "{\"command\":\"id\"}";
        final byte[] bodyBytes = bodyJson.getBytes(StandardCharsets.UTF_8);

        byte[] tailscaleReq = (
            "POST /v1/shizuku/exec HTTP/1.1\r\n"
            + "Host: 100.124.201.43:18765\r\n"
            + "Authorization: Bearer " + token + "\r\n"
            + "Content-Type: application/json\r\n"
            + "Content-Length: " + bodyBytes.length + "\r\n"
            + "Connection: close\r\n\r\n"
            + bodyJson
        ).getBytes(StandardCharsets.UTF_8);

        AtomicBoolean tailscaleExecuted = new AtomicBoolean(false);
        FakePeerSocket tailscaleSocket = new FakePeerSocket(
            InetAddress.getByName("100.73.239.40"), tailscaleReq
        );
        BridgeHttpFraming.handleSocket(
            tailscaleSocket,
            TailscaleNetworkPolicy.ListenerKind.TAILSCALE,
            () -> true,
            () -> token,
            (method, path, query, body, output, keepAlive) -> {
                if ("/v1/shizuku/exec".equals(path)
                        && !ShizukuBridgePolicy.isExecutionAllowed(TailscaleNetworkPolicy.ListenerKind.TAILSCALE)) {
                    byte[] denied = "{\"ok\":false,\"reason\":\"loopback_only\"}".getBytes(StandardCharsets.UTF_8);
                    BridgeHttpFraming.writeResponse(output, 403, "application/json; charset=utf-8", "", denied, keepAlive);
                    return;
                }
                tailscaleExecuted.set(true);
            },
            null
        );

        String tailscaleResp = tailscaleSocket.output.toString(StandardCharsets.UTF_8.name());
        assertFalse(tailscaleExecuted.get());
        assertTrue(tailscaleResp.startsWith("HTTP/1.1 403 "));
        assertTrue(tailscaleResp.contains("\"reason\":\"loopback_only\""));

        byte[] loopbackReq = (
            "POST /v1/shizuku/exec HTTP/1.1\r\n"
            + "Host: 127.0.0.1:18765\r\n"
            + "Authorization: Bearer " + token + "\r\n"
            + "Content-Type: application/json\r\n"
            + "Content-Length: " + bodyBytes.length + "\r\n"
            + "Connection: close\r\n\r\n"
            + bodyJson
        ).getBytes(StandardCharsets.UTF_8);

        AtomicBoolean loopbackExecuted = new AtomicBoolean(false);
        FakePeerSocket loopbackSocket = new FakePeerSocket(
            InetAddress.getByName("127.0.0.1"), loopbackReq
        );
        BridgeHttpFraming.handleSocket(
            loopbackSocket,
            TailscaleNetworkPolicy.ListenerKind.LOOPBACK,
            () -> true,
            () -> token,
            (method, path, query, body, output, keepAlive) -> {
                if ("/v1/shizuku/exec".equals(path)
                        && !ShizukuBridgePolicy.isExecutionAllowed(TailscaleNetworkPolicy.ListenerKind.LOOPBACK)) {
                    byte[] denied = "{\"ok\":false,\"reason\":\"loopback_only\"}".getBytes(StandardCharsets.UTF_8);
                    BridgeHttpFraming.writeResponse(output, 403, "application/json; charset=utf-8", "", denied, keepAlive);
                    return;
                }
                loopbackExecuted.set(true);
                byte[] ok = "{\"ok\":true,\"exitCode\":0,\"uid\":2000}".getBytes(StandardCharsets.UTF_8);
                BridgeHttpFraming.writeResponse(output, 200, "application/json; charset=utf-8", "", ok, keepAlive);
            },
            null
        );

        String loopbackResp = loopbackSocket.output.toString(StandardCharsets.UTF_8.name());
        assertTrue(loopbackExecuted.get());
        assertTrue(loopbackResp.startsWith("HTTP/1.1 200 OK\r\n"));
        assertTrue(loopbackResp.contains("\"uid\":2000"));
    }

    private static final class FakePeerSocket extends Socket {
        private final InetAddress remoteAddress;
        private final InputStream input;
        final ByteArrayOutputStream output = new ByteArrayOutputStream();

        FakePeerSocket(InetAddress remoteAddress, byte[] rawInput) {
            this.remoteAddress = remoteAddress;
            this.input = new ByteArrayInputStream(rawInput);
        }

        @Override public InetAddress getInetAddress() {
            return remoteAddress;
        }

        @Override public void setTcpNoDelay(boolean on) {}

        @Override public void setSoTimeout(int timeout) {}

        @Override public InputStream getInputStream() {
            return input;
        }

        @Override public OutputStream getOutputStream() {
            return output;
        }

        @Override public synchronized void close() {}
    }
}
