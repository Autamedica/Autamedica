package com.autamedica.companion;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

/**
 * Pure-Java HTTP/1.1 keep-alive framing, peer-IP guard, and constant-time Bearer gate
 * shared between LocalControlServer and JUnit tests.
 */
final class BridgeHttpFraming {
    static final int MAX_BODY = 1024 * 1024;
    static final int MAX_HEADER_COUNT = 64;
    static final int MAX_KEEPALIVE_REQUESTS = 64;
    static final int SOCKET_TIMEOUT_MS = 30_000;
    static final int UNAUTHENTICATED_TAILSCALE_TIMEOUT_MS = 5_000;

    interface TokenSupplier {
        String getExpectedToken();
    }

    interface RequestDispatcher {
        void dispatch(
                String method,
                String path,
                Map<String, String> query,
                byte[] body,
                OutputStream output,
                boolean keepAlive) throws Exception;
    }

    interface LogSink {
        void warn(String message);
    }

    private BridgeHttpFraming() {}

    static void handleSocket(
            Socket socket,
            TailscaleNetworkPolicy.ListenerKind kind,
            BooleanSupplier isRunning,
            TokenSupplier tokenSupplier,
            RequestDispatcher dispatcher,
            LogSink log) {
        handleSocket(socket, kind, isRunning, tokenSupplier, dispatcher, log, UNAUTHENTICATED_TAILSCALE_TIMEOUT_MS);
    }

    static void handleSocket(
            Socket socket,
            TailscaleNetworkPolicy.ListenerKind kind,
            BooleanSupplier isRunning,
            TokenSupplier tokenSupplier,
            RequestDispatcher dispatcher,
            LogSink log,
            int preAuthTimeoutMs) {
        if (socket == null) return;
        int effectivePreAuthMs = Math.max(1, preAuthTimeoutMs);
        try (Socket client = socket) {
            // Defense in depth: reject unauthorized peer source before reading any bytes.
            if (!TailscaleNetworkPolicy.isAllowedRemoteAddress(kind, client.getInetAddress())) {
                if (log != null) {
                    log.warn("Rejected unauthorized peer source on " + (kind == null ? "UNKNOWN" : kind.name()));
                }
                return;
            }
            client.setTcpNoDelay(true);
            boolean isTailscale = kind == TailscaleNetworkPolicy.ListenerKind.TAILSCALE;
            client.setSoTimeout(isTailscale ? effectivePreAuthMs : SOCKET_TIMEOUT_MS);
            boolean authenticated = !isTailscale;
            long preAuthDeadlineNanos = isTailscale
                ? System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(effectivePreAuthMs)
                : 0L;
            InputStream input = new BufferedInputStream(client.getInputStream(), 8192);
            OutputStream output = client.getOutputStream();
            for (int reqCount = 0; reqCount < MAX_KEEPALIVE_REQUESTS && isRunning.getAsBoolean(); reqCount++) {
                RequestOutcome outcome = handleSingleRequest(
                    client,
                    kind,
                    authenticated,
                    authenticated ? 0L : preAuthDeadlineNanos,
                    input,
                    output,
                    reqCount < MAX_KEEPALIVE_REQUESTS - 1,
                    tokenSupplier,
                    dispatcher,
                    log
                );
                authenticated = outcome.authenticated;
                if (!outcome.keepAlive) break;
            }
        } catch (SocketTimeoutException ignored) {
            // Normal idle keep-alive or pre-auth deadline close.
        } catch (Exception error) {
            if (log != null) {
                log.warn("Bridge connection closed: " + error.getClass().getSimpleName());
            }
        }
    }

    private static final class RequestOutcome {
        final boolean keepAlive;
        final boolean authenticated;

        RequestOutcome(boolean keepAlive, boolean authenticated) {
            this.keepAlive = keepAlive;
            this.authenticated = authenticated;
        }
    }

    private static RequestOutcome handleSingleRequest(
            Socket client,
            TailscaleNetworkPolicy.ListenerKind kind,
            boolean alreadyAuthenticated,
            long preAuthDeadlineNanos,
            InputStream input,
            OutputStream output,
            boolean allowKeepAlive,
            TokenSupplier tokenSupplier,
            RequestDispatcher dispatcher,
            LogSink log) {
        boolean isTailscale = kind == TailscaleNetworkPolicy.ListenerKind.TAILSCALE;
        boolean keepAlive = false;
        boolean authenticated = alreadyAuthenticated;
        try {
            String requestLine = readLine(client, input, preAuthDeadlineNanos);
            if (requestLine == null || requestLine.isEmpty()) {
                return new RequestOutcome(false, authenticated);
            }
            String[] parts = requestLine.split(" ");
            if (parts.length < 2) {
                writeResponse(output, 400, "application/json", "", jsonErrorBytes("bad request"), false);
                return new RequestOutcome(false, authenticated);
            }
            String method = parts[0].toUpperCase(Locale.ROOT);
            String httpVersion = parts.length >= 3 ? parts[2].toUpperCase(Locale.ROOT) : "HTTP/1.1";
            String[] pathAndQuery = parts[1].split("\\?", 2);
            String path = pathAndQuery[0];
            Map<String, String> query = parseQuery(pathAndQuery.length > 1 ? pathAndQuery[1] : "");
            Map<String, String> headers = new HashMap<>();
            int headerCount = 0;
            String line;
            while ((line = readLine(client, input, preAuthDeadlineNanos)) != null && !line.isEmpty()) {
                headerCount++;
                if (headerCount > MAX_HEADER_COUNT) {
                    writeResponse(output, 400, "application/json", "", jsonErrorBytes("too many headers"), false);
                    return new RequestOutcome(false, authenticated);
                }
                int separator = line.indexOf(':');
                if (separator > 0) {
                    headers.put(
                        line.substring(0, separator).trim().toLowerCase(Locale.ROOT),
                        line.substring(separator + 1).trim()
                    );
                }
            }
            String connHeader = headers.getOrDefault("connection", "").toLowerCase(Locale.ROOT);
            keepAlive = allowKeepAlive && shouldKeepAlive(httpVersion, connHeader);

            int contentLength = 0;
            try {
                contentLength = Integer.parseInt(headers.getOrDefault("content-length", "0"));
            } catch (NumberFormatException ignored) {}

            // Authorize BEFORE reading any request body bytes so unauthenticated peers
            // cannot hold workers open by streaming or trickling a body.
            String expected = tokenSupplier == null ? "" : tokenSupplier.getExpectedToken();
            String supplied = headers.getOrDefault("authorization", "");
            if (!TailscaleNetworkPolicy.isAuthorizedBearer(expected, supplied)) {
                boolean responseKeepAlive = !isTailscale && keepAlive && contentLength == 0;
                writeResponse(output, 401, "application/json", "", jsonErrorBytes("unauthorized"), responseKeepAlive);
                return new RequestOutcome(responseKeepAlive, authenticated);
            }

            if (isTailscale && !authenticated) {
                authenticated = true;
                client.setSoTimeout(SOCKET_TIMEOUT_MS);
            }

            if (contentLength < 0 || contentLength > MAX_BODY) {
                writeResponse(output, 413, "application/json", "", jsonErrorBytes("body too large"), false);
                return new RequestOutcome(false, authenticated);
            }
            byte[] body = readBytes(input, contentLength);

            dispatcher.dispatch(method, path, query, body, output, keepAlive);
            return new RequestOutcome(keepAlive, authenticated);
        } catch (SocketTimeoutException timeout) {
            return new RequestOutcome(false, authenticated);
        } catch (Exception error) {
            if (log != null) {
                log.warn("Bridge request failed: " + error.getClass().getSimpleName());
            }
            try {
                String safeError = jsonEscape(error.getMessage() == null ? error.getClass().getSimpleName() : error.getMessage());
                writeResponse(
                    output,
                    500,
                    "application/json; charset=utf-8",
                    "",
                    ("{\"ok\":false,\"error\":\"" + safeError + "\"}").getBytes(StandardCharsets.UTF_8),
                    false
                );
            } catch (Exception ignored) {}
            return new RequestOutcome(false, authenticated);
        }
    }

    static boolean shouldKeepAlive(String httpVersion, String connectionHeaderLower) {
        if (connectionHeaderLower != null && connectionHeaderLower.contains("close")) return false;
        if (connectionHeaderLower != null && connectionHeaderLower.contains("keep-alive")) return true;
        return httpVersion != null && httpVersion.contains("1.1");
    }

    static Map<String, String> parseQuery(String qs) {
        Map<String, String> out = new HashMap<>();
        if (qs == null || qs.isEmpty()) return out;
        for (String pair : qs.split("&")) {
            int eq = pair.indexOf('=');
            try {
                if (eq > 0) {
                    out.put(
                        URLDecoder.decode(pair.substring(0, eq), "UTF-8"),
                        URLDecoder.decode(pair.substring(eq + 1), "UTF-8")
                    );
                } else if (!pair.isEmpty()) {
                    out.put(URLDecoder.decode(pair, "UTF-8"), "1");
                }
            } catch (Exception ignored) {}
        }
        return out;
    }

    static String readLine(Socket client, InputStream input, long deadlineNanos) throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        int previous = -1;
        if (deadlineNanos > 0L && System.nanoTime() >= deadlineNanos) {
            throw new SocketTimeoutException("pre-auth deadline exceeded");
        }
        while (bytes.size() < 8192) {
            if (deadlineNanos > 0L && input.available() == 0) {
                long remainingNanos = deadlineNanos - System.nanoTime();
                if (remainingNanos <= 0L) {
                    throw new SocketTimeoutException("pre-auth deadline exceeded");
                }
                int remainingMs = (int) Math.min(Integer.MAX_VALUE, Math.max(1L, (remainingNanos + 999_999L) / 1_000_000L));
                client.setSoTimeout(remainingMs);
            }
            int value = input.read();
            if (deadlineNanos > 0L && System.nanoTime() >= deadlineNanos) {
                throw new SocketTimeoutException("pre-auth deadline exceeded");
            }
            if (value < 0) break;
            if (previous == 13 && value == 10) {
                byte[] data = bytes.toByteArray();
                return new String(data, 0, Math.max(0, data.length - 1), StandardCharsets.US_ASCII);
            }
            bytes.write(value);
            previous = value;
        }
        return bytes.size() == 0 ? null : bytes.toString(StandardCharsets.US_ASCII.name());
    }

    static byte[] readBytes(InputStream input, int count) throws Exception {
        byte[] data = new byte[count];
        int offset = 0;
        while (offset < count) {
            int read = input.read(data, offset, count - offset);
            if (read < 0) throw new IllegalStateException("incomplete HTTP body");
            offset += read;
        }
        return data;
    }

    static void writeResponse(
            OutputStream output,
            int status,
            String type,
            String extraHeaders,
            byte[] body,
            boolean keepAlive) throws Exception {
        String label = status == 200 ? "OK" : status == 201 ? "Created" : status == 400 ? "Bad Request" :
            status == 401 ? "Unauthorized" : status == 403 ? "Forbidden" :
            status == 404 ? "Not Found" : status == 408 ? "Request Timeout" :
            status == 409 ? "Action Failed" : status == 413 ? "Payload Too Large" :
            status == 503 ? "Service Unavailable" : "Internal Server Error";
        String conn = keepAlive
            ? "Connection: keep-alive\r\nKeep-Alive: timeout=30, max=" + MAX_KEEPALIVE_REQUESTS + "\r\n"
            : "Connection: close\r\n";
        String headers = "HTTP/1.1 " + status + " " + label + "\r\n"
            + "Content-Type: " + type + "\r\n"
            + "Content-Length: " + body.length + "\r\n"
            + "Cache-Control: no-store\r\n"
            + (extraHeaders == null ? "" : extraHeaders)
            + conn + "\r\n";
        output.write(headers.getBytes(StandardCharsets.US_ASCII));
        output.write(body);
        output.flush();
    }

    static byte[] jsonErrorBytes(String message) {
        String safe = jsonEscape(message == null ? "error" : message);
        return ("{\"ok\":false,\"error\":\"" + safe + "\"}").getBytes(StandardCharsets.UTF_8);
    }

    private static String jsonEscape(String raw) {
        StringBuilder out = new StringBuilder(raw.length() + 8);
        for (int i = 0; i < raw.length(); i++) {
            char c = raw.charAt(i);
            if (c == '\\' || c == '"') {
                out.append('\\').append(c);
            } else if (c == '\r') {
                out.append("\\r");
            } else if (c == '\n') {
                out.append("\\n");
            } else if (c == '\t') {
                out.append("\\t");
            } else if (c < 0x20) {
                out.append(String.format(Locale.ROOT, "\\u%04x", (int) c));
            } else {
                out.append(c);
            }
        }
        return out.toString();
    }
}
