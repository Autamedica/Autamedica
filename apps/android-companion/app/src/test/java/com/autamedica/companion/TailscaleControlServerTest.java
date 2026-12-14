package com.autamedica.companion;

import org.junit.Test;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketAddress;
import java.net.SocketException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.Assert.*;

/**
 * Pure-Java unit and loopback integration tests for issue #1085:
 * - Tailscale 100.64.0.0/10 interface discovery (VPN-only, rejecting carrier CGNAT/LAN/Wi-Fi/IPv6)
 * - Strict bind & remote source IP defense-in-depth guards
 * - Non-duplicating listener lifecycle across connect, IP change, invalid candidate, and disconnect
 * - Constant-time Bearer auth returning 401 without/wrong token and 200 with valid token
 * - UI token masking helper never exposing full secret
 */
public class TailscaleControlServerTest {

    @Test
    public void selectsOnlyTailscaleVpnInterfaceInCgnatRange() throws Exception {
        List<TailscaleNetworkPolicy.InterfaceCandidate> candidates = Arrays.asList(
            new TailscaleNetworkPolicy.InterfaceCandidate(
                "lo", true, true, false,
                Collections.singletonList(InetAddress.getByName("127.0.0.1"))
            ),
            new TailscaleNetworkPolicy.InterfaceCandidate(
                "wlan0", true, false, false,
                Collections.singletonList(InetAddress.getByName("192.168.1.50"))
            ),
            // Carrier CGNAT interface must NEVER be selected even inside 100.64.0.0/10.
            new TailscaleNetworkPolicy.InterfaceCandidate(
                "rmnet_data0", true, false, true,
                Collections.singletonList(InetAddress.getByName("100.80.1.5"))
            ),
            new TailscaleNetworkPolicy.InterfaceCandidate(
                "ccmni0", true, false, true,
                Collections.singletonList(InetAddress.getByName("100.81.2.3"))
            ),
            new TailscaleNetworkPolicy.InterfaceCandidate(
                "eth0", true, false, false,
                Collections.singletonList(InetAddress.getByName("10.0.0.5"))
            ),
            new TailscaleNetworkPolicy.InterfaceCandidate(
                "tailscale1", false, false, true,
                Collections.singletonList(InetAddress.getByName("100.90.1.1"))
            ),
            new TailscaleNetworkPolicy.InterfaceCandidate(
                "tun0", true, false, true,
                Arrays.asList(
                    InetAddress.getByName("fd7a:115c:a1e0::1"),
                    InetAddress.getByName("100.63.255.255"),
                    InetAddress.getByName("100.128.0.0"),
                    InetAddress.getByName("100.73.239.40")
                )
            ),
            new TailscaleNetworkPolicy.InterfaceCandidate(
                "tailscale0", true, false, true,
                Collections.singletonList(InetAddress.getByName("100.124.201.43"))
            )
        );

        InetAddress selected = TailscaleNetworkPolicy.selectTailscaleAddress(candidates);
        assertNotNull(selected);
        assertEquals("100.124.201.43", selected.getHostAddress());

        // Fallback to tun0 when tailscale* interface is not present.
        List<TailscaleNetworkPolicy.InterfaceCandidate> tunOnly = Arrays.asList(
            candidates.get(2),
            candidates.get(6)
        );
        InetAddress tunSelected = TailscaleNetworkPolicy.selectTailscaleAddress(tunOnly);
        assertNotNull(tunSelected);
        assertEquals("100.73.239.40", tunSelected.getHostAddress());

        // Returns null when only non-VPN or out-of-range interfaces exist.
        List<TailscaleNetworkPolicy.InterfaceCandidate> rejectedOnly = Arrays.asList(
            candidates.get(0),
            candidates.get(1),
            candidates.get(2),
            candidates.get(3),
            candidates.get(4),
            candidates.get(5)
        );
        assertNull(TailscaleNetworkPolicy.selectTailscaleAddress(rejectedOnly));
    }

    @Test
    public void enforcesBindAndRemoteAddressPolicies() throws Exception {
        String[] allowedTailscale = {"100.64.0.1", "100.73.239.40", "100.124.201.43", "100.127.255.254"};
        for (String ip : allowedTailscale) {
            InetAddress addr = InetAddress.getByName(ip);
            assertTrue("Expected bind allowed for " + ip,
                TailscaleNetworkPolicy.isAllowedBindAddress(TailscaleNetworkPolicy.ListenerKind.TAILSCALE, addr));
            assertTrue("Expected remote allowed for " + ip,
                TailscaleNetworkPolicy.isAllowedRemoteAddress(TailscaleNetworkPolicy.ListenerKind.TAILSCALE, addr));
            assertFalse("Expected loopback remote rejected for " + ip,
                TailscaleNetworkPolicy.isAllowedRemoteAddress(TailscaleNetworkPolicy.ListenerKind.LOOPBACK, addr));
        }

        String[] deniedTailscale = {
            "0.0.0.0", "::", "127.0.0.1", "192.168.1.20", "10.0.0.1",
            "172.16.0.1", "8.8.8.8", "100.63.255.255", "100.128.0.0",
            "fd7a:115c:a1e0::1"
        };
        for (String ip : deniedTailscale) {
            InetAddress addr = InetAddress.getByName(ip);
            assertFalse("Expected bind denied for " + ip,
                TailscaleNetworkPolicy.isAllowedBindAddress(TailscaleNetworkPolicy.ListenerKind.TAILSCALE, addr));
            assertFalse("Expected remote denied for " + ip,
                TailscaleNetworkPolicy.isAllowedRemoteAddress(TailscaleNetworkPolicy.ListenerKind.TAILSCALE, addr));
        }

        InetAddress loopback = InetAddress.getByName("127.0.0.1");
        assertTrue(TailscaleNetworkPolicy.isAllowedBindAddress(TailscaleNetworkPolicy.ListenerKind.LOOPBACK, loopback));
        assertTrue(TailscaleNetworkPolicy.isAllowedRemoteAddress(TailscaleNetworkPolicy.ListenerKind.LOOPBACK, loopback));
        assertFalse(TailscaleNetworkPolicy.isAllowedBindAddress(TailscaleNetworkPolicy.ListenerKind.LOOPBACK,
            InetAddress.getByName("0.0.0.0")));
    }

    @Test
    public void tailscaleSupervisorHandlesDisconnectConnectNoDuplicateAndIpChange() throws Exception {
        AtomicReference<InetAddress> candidate = new AtomicReference<>(null);
        CopyOnWriteArrayList<FakeServerSocket> created = new CopyOnWriteArrayList<>();

        ControlBridgeListenerManager manager = new ControlBridgeListenerManager(
            18765,
            candidate::get,
            () -> {
                FakeServerSocket socket = new FakeServerSocket();
                created.add(socket);
                return socket;
            },
            60_000L,
            (sock, kind) -> {},
            null
        );

        try {
            manager.start(false);
            long deadline = System.currentTimeMillis() + 2_000L;
            while (!manager.isLoopbackListening() && System.currentTimeMillis() < deadline) {
                Thread.sleep(10L);
            }
            assertTrue(manager.isLoopbackListening());
            assertFalse(manager.isTailscaleListening());

            // Absent Tailscale keeps loopback healthy with zero Tailscale binds.
            manager.reconcileTailscaleOnce();
            assertEquals(0, countTailscaleSockets(created));

            // Disallowed Wi-Fi and wildcard candidates are refused.
            candidate.set(InetAddress.getByName("192.168.1.50"));
            manager.reconcileTailscaleOnce();
            assertFalse(manager.isTailscaleListening());
            assertEquals(0, countTailscaleSockets(created));

            candidate.set(InetAddress.getByName("0.0.0.0"));
            manager.reconcileTailscaleOnce();
            assertFalse(manager.isTailscaleListening());
            assertEquals(0, countTailscaleSockets(created));

            // Connect Tailscale -> binds once.
            candidate.set(InetAddress.getByName("100.124.201.43"));
            manager.reconcileTailscaleOnce();
            assertTrue(manager.isTailscaleListening());
            assertEquals("100.124.201.43", manager.getTailscaleBindHost());
            assertEquals(1, countTailscaleSockets(created));

            // Repeated reconciles with same IP do NOT create duplicate listeners.
            manager.reconcileTailscaleOnce();
            manager.reconcileTailscaleOnce();
            assertEquals(1, countTailscaleSockets(created));

            // IP change closes old socket and binds the new Tailscale IP.
            FakeServerSocket first = findTailscaleSockets(created).get(0);
            candidate.set(InetAddress.getByName("100.125.10.20"));
            manager.reconcileTailscaleOnce();
            assertTrue(first.isClosed());
            assertTrue(manager.isTailscaleListening());
            assertEquals("100.125.10.20", manager.getTailscaleBindHost());
            assertEquals(2, countTailscaleSockets(created));

            // Disconnect closes Tailscale listener while loopback remains active.
            FakeServerSocket second = findTailscaleSockets(created).get(1);
            candidate.set(null);
            manager.reconcileTailscaleOnce();
            assertTrue(second.isClosed());
            assertFalse(manager.isTailscaleListening());
            assertEquals("", manager.getTailscaleBindHost());
            assertTrue(manager.isLoopbackListening());
        } finally {
            manager.stop();
        }
        assertFalse(manager.isLoopbackListening());
        assertFalse(manager.isTailscaleListening());
    }

    @Test
    public void tailscaleListenerRejectsNonTailscaleRemoteSocketBeforeHttpRead() throws Exception {
        byte[] rawReq = ("GET /v1/health HTTP/1.1\r\nHost: 100.124.201.43:18765\r\nConnection: close\r\n\r\n")
            .getBytes(StandardCharsets.US_ASCII);
        TrackingSocket lanSocket = new TrackingSocket(InetAddress.getByName("192.168.1.55"), rawReq);
        AtomicBoolean dispatched = new AtomicBoolean(false);

        BridgeHttpFraming.handleSocket(
            lanSocket,
            TailscaleNetworkPolicy.ListenerKind.TAILSCALE,
            () -> true,
            () -> "secret-token",
            (m, p, q, b, o, ka) -> dispatched.set(true),
            null
        );

        assertTrue(lanSocket.closed);
        assertFalse("Must close disallowed remote socket before reading bytes", lanSocket.readCalled);
        assertFalse("Must never dispatch disallowed remote socket", dispatched.get());
        assertEquals(0, lanSocket.output.size());

        // Allowed Tailscale peer passes IP guard and receives 401 when Authorization is missing.
        TrackingSocket peerSocket = new TrackingSocket(InetAddress.getByName("100.73.239.40"), rawReq);
        BridgeHttpFraming.handleSocket(
            peerSocket,
            TailscaleNetworkPolicy.ListenerKind.TAILSCALE,
            () -> true,
            () -> "secret-token",
            (m, p, q, b, o, ka) -> dispatched.set(true),
            null
        );
        assertTrue(peerSocket.closed);
        assertTrue(peerSocket.readCalled);
        assertFalse(dispatched.get());
        String response = peerSocket.output.toString(StandardCharsets.UTF_8.name());
        assertTrue(response.startsWith("HTTP/1.1 401 Unauthorized\r\n"));
        assertTrue(response.contains("\"error\":\"unauthorized\""));
        assertTrue(response.contains("Connection: close\r\n"));
        assertEquals(Collections.singletonList(BridgeHttpFraming.UNAUTHENTICATED_TAILSCALE_TIMEOUT_MS),
            peerSocket.timeoutsSet);
    }

    @Test
    public void tailscaleEnforcesShortPreAuthTimeoutClosesOn401AndIsolatesFromLoopbackPool() throws Exception {
        final String token = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

        // 1. Unauthenticated Tailscale peer asking for keep-alive still gets 401 + Connection: close at 5s timeout.
        byte[] unauthKeepAliveReq = ("GET /v1/health HTTP/1.1\r\nHost: 100.124.201.43:18765\r\nConnection: keep-alive\r\n\r\n")
            .getBytes(StandardCharsets.US_ASCII);
        TrackingSocket unauthTailscale = new TrackingSocket(InetAddress.getByName("100.73.239.40"), unauthKeepAliveReq);
        AtomicBoolean unauthDispatched = new AtomicBoolean(false);
        BridgeHttpFraming.handleSocket(
            unauthTailscale,
            TailscaleNetworkPolicy.ListenerKind.TAILSCALE,
            () -> true,
            () -> token,
            (m, p, q, b, o, ka) -> unauthDispatched.set(true),
            null
        );
        String unauthResp = unauthTailscale.output.toString(StandardCharsets.UTF_8.name());
        assertTrue(unauthTailscale.closed);
        assertFalse(unauthDispatched.get());
        assertTrue(unauthResp.startsWith("HTTP/1.1 401 Unauthorized\r\n"));
        assertTrue(unauthResp.contains("Connection: close\r\n"));
        assertEquals(Collections.singletonList(BridgeHttpFraming.UNAUTHENTICATED_TAILSCALE_TIMEOUT_MS),
            unauthTailscale.timeoutsSet);

        // 2. Authenticated Tailscale peer starts at 5s pre-auth timeout, then promotes to 30s.
        byte[] authReq = ("GET /v1/health HTTP/1.1\r\nHost: 100.124.201.43:18765\r\nAuthorization: Bearer "
            + token + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII);
        TrackingSocket authTailscale = new TrackingSocket(InetAddress.getByName("100.73.239.40"), authReq);
        BridgeHttpFraming.handleSocket(
            authTailscale,
            TailscaleNetworkPolicy.ListenerKind.TAILSCALE,
            () -> true,
            () -> token,
            (m, p, q, b, o, ka) -> BridgeHttpFraming.writeResponse(
                o, 200, "application/json; charset=utf-8", "",
                "{\"ok\":true}".getBytes(StandardCharsets.UTF_8), ka
            ),
            null
        );
        String authResp = authTailscale.output.toString(StandardCharsets.UTF_8.name());
        assertTrue(authResp.startsWith("HTTP/1.1 200 OK\r\n"));
        assertEquals(Arrays.asList(
            BridgeHttpFraming.UNAUTHENTICATED_TAILSCALE_TIMEOUT_MS,
            BridgeHttpFraming.SOCKET_TIMEOUT_MS
        ), authTailscale.timeoutsSet);

        // 3. Saturating the isolated Tailscale pool (8 workers + 16 queue) MUST NOT starve loopback.
        CountDownLatch releaseBlocker = new CountDownLatch(1);
        CountDownLatch activeWorkersStarted = new CountDownLatch(8);
        ControlBridgeListenerManager manager = new ControlBridgeListenerManager(
            0,
            () -> null,
            ServerSocket::new,
            60_000L,
            (sock, kind) -> BridgeHttpFraming.handleSocket(
                sock,
                kind,
                () -> true,
                () -> token,
                (m, p, q, b, o, ka) -> BridgeHttpFraming.writeResponse(
                    o, 200, "application/json; charset=utf-8", "",
                    "{\"ok\":true,\"pool\":\"loopback\"}".getBytes(StandardCharsets.UTF_8), ka
                ),
                null
            ),
            null
        );
        try {
            manager.start(false);
            long deadline = System.currentTimeMillis() + 3_000L;
            while ((!manager.isLoopbackListening() || manager.getLoopbackBoundPort() <= 0)
                    && System.currentTimeMillis() < deadline) {
                Thread.sleep(15L);
            }
            int port = manager.getLoopbackBoundPort();
            assertTrue(port > 0);

            int acceptedTailscale = 0;
            for (int i = 0; i < 40; i++) {
                boolean accepted = manager.trySubmitClient(TailscaleNetworkPolicy.ListenerKind.TAILSCALE, () -> {
                    activeWorkersStarted.countDown();
                    try {
                        releaseBlocker.await(10, TimeUnit.SECONDS);
                    } catch (InterruptedException interrupted) {
                        Thread.currentThread().interrupt();
                    }
                });
                if (accepted) acceptedTailscale++;
            }
            assertTrue("Tailscale pool must saturate and reject overflow", acceptedTailscale > 0 && acceptedTailscale <= 24);
            assertTrue("Tailscale max workers should be engaged", activeWorkersStarted.await(2, TimeUnit.SECONDS));
            assertFalse("Additional Tailscale task must be rejected while saturated",
                manager.trySubmitClient(TailscaleNetworkPolicy.ListenerKind.TAILSCALE, () -> {}));

            // Loopback HTTP request MUST still succeed with 200 OK while Tailscale pool is 100% full.
            String loopbackResp = sendRawHttp(port, "Bearer " + token);
            assertTrue(loopbackResp.startsWith("HTTP/1.1 200 OK\r\n"));
            assertTrue(loopbackResp.contains("\"pool\":\"loopback\""));
        } finally {
            releaseBlocker.countDown();
            manager.stop();
        }
    }

    @Test
    public void realLoopbackHttpServerReturns401WithoutToken401WrongTokenAnd200WithBearer() throws Exception {
        final String token = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        ControlBridgeListenerManager manager = new ControlBridgeListenerManager(
            0,
            () -> null,
            ServerSocket::new,
            60_000L,
            (sock, kind) -> BridgeHttpFraming.handleSocket(
                sock,
                kind,
                () -> true,
                () -> token,
                (method, path, query, body, output, keepAlive) -> {
                    byte[] payload = "{\"ok\":true,\"bind\":\"127.0.0.1\"}".getBytes(StandardCharsets.UTF_8);
                    BridgeHttpFraming.writeResponse(output, 200, "application/json; charset=utf-8", "", payload, keepAlive);
                },
                null
            ),
            null
        );

        try {
            manager.start(false);
            long deadline = System.currentTimeMillis() + 3_000L;
            while ((!manager.isLoopbackListening() || manager.getLoopbackBoundPort() <= 0)
                    && System.currentTimeMillis() < deadline) {
                Thread.sleep(15L);
            }
            int port = manager.getLoopbackBoundPort();
            assertTrue("Loopback server should bind an ephemeral port", port > 0);

            String noAuth = sendRawHttp(port, null);
            assertTrue(noAuth.startsWith("HTTP/1.1 401 Unauthorized\r\n"));
            assertTrue(noAuth.contains("\"error\":\"unauthorized\""));

            String wrongAuth = sendRawHttp(port, "Bearer wrong-token");
            assertTrue(wrongAuth.startsWith("HTTP/1.1 401 Unauthorized\r\n"));
            assertTrue(wrongAuth.contains("\"error\":\"unauthorized\""));

            String validAuth = sendRawHttp(port, "Bearer " + token);
            assertTrue(validAuth.startsWith("HTTP/1.1 200 OK\r\n"));
            assertTrue(validAuth.contains("\"ok\":true"));
            assertTrue(validAuth.contains("\"bind\":\"127.0.0.1\""));
        } finally {
            manager.stop();
        }
    }

    @Test
    public void unauthenticatedTailscaleRequestWithBodyReturns401WithoutReadingBody() throws Exception {
        final byte[] headerBytes = (
            "POST /v1/click HTTP/1.1\r\n"
            + "Host: 100.124.201.43:18765\r\n"
            + "Content-Length: 1024\r\n"
            + "Connection: keep-alive\r\n\r\n"
        ).getBytes(StandardCharsets.US_ASCII);
        AtomicInteger bodyBytesRead = new AtomicInteger(0);
        InputStream headerThenCountedBody = new InputStream() {
            private int headerOffset = 0;

            @Override public int read() {
                if (headerOffset < headerBytes.length) {
                    return headerBytes[headerOffset++] & 0xFF;
                }
                bodyBytesRead.incrementAndGet();
                return -1;
            }

            @Override public int read(byte[] b, int off, int len) {
                if (headerOffset < headerBytes.length) {
                    int n = Math.min(len, headerBytes.length - headerOffset);
                    System.arraycopy(headerBytes, headerOffset, b, off, n);
                    headerOffset += n;
                    return n;
                }
                bodyBytesRead.addAndGet(Math.max(1, len));
                return -1;
            }

            @Override public int available() {
                return Math.max(0, headerBytes.length - headerOffset);
            }
        };

        TrackingSocket socket = new TrackingSocket(InetAddress.getByName("100.73.239.40"), headerThenCountedBody);
        AtomicBoolean dispatched = new AtomicBoolean(false);
        BridgeHttpFraming.handleSocket(
            socket,
            TailscaleNetworkPolicy.ListenerKind.TAILSCALE,
            () -> true,
            () -> "valid-token",
            (m, p, q, b, o, ka) -> dispatched.set(true),
            null
        );

        String resp = socket.output.toString(StandardCharsets.UTF_8.name());
        assertTrue(socket.closed);
        assertFalse(dispatched.get());
        assertEquals("Unauthorized Tailscale request must never read body bytes", 0, bodyBytesRead.get());
        assertTrue(resp.startsWith("HTTP/1.1 401 Unauthorized\r\n"));
        assertTrue(resp.contains("Connection: close\r\n"));
    }

    @Test
    public void unauthenticatedTailscaleSlowTrickleHitsCumulativePreAuthDeadline() throws Exception {
        final byte[] rawReq = (
            "GET /v1/health HTTP/1.1\r\n"
            + "Host: 100.124.201.43:18765\r\n"
            + "Connection: close\r\n\r\n"
        ).getBytes(StandardCharsets.US_ASCII);
        InputStream slowTrickle = new InputStream() {
            private int offset = 0;

            @Override public int read() throws IOException {
                if (offset >= rawReq.length) return -1;
                try {
                    Thread.sleep(25L);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    return -1;
                }
                return rawReq[offset++] & 0xFF;
            }

            @Override public int read(byte[] b, int off, int len) throws IOException {
                if (len <= 0) return 0;
                int next = read();
                if (next < 0) return -1;
                b[off] = (byte) next;
                return 1;
            }

            @Override public int available() {
                return 0;
            }
        };

        TrackingSocket socket = new TrackingSocket(InetAddress.getByName("100.73.239.40"), slowTrickle);
        AtomicBoolean dispatched = new AtomicBoolean(false);
        long startMs = System.currentTimeMillis();
        BridgeHttpFraming.handleSocket(
            socket,
            TailscaleNetworkPolicy.ListenerKind.TAILSCALE,
            () -> true,
            () -> "valid-token",
            (m, p, q, b, o, ka) -> dispatched.set(true),
            null,
            80
        );
        long elapsedMs = System.currentTimeMillis() - startMs;

        assertTrue(socket.closed);
        assertFalse(dispatched.get());
        assertEquals(0, socket.output.size());
        assertTrue("Slow trickle must abort on cumulative deadline (elapsed=" + elapsedMs + "ms)", elapsedMs < 1_000L);
        assertTrue("Socket timeout should tighten toward remaining pre-auth deadline", !socket.timeoutsSet.isEmpty());
    }

    @Test
    public void maskTokenNeverExposesFullSecret() {
        assertEquals("(sin token)", TailscaleNetworkPolicy.maskToken(null));
        assertEquals("(sin token)", TailscaleNetworkPolicy.maskToken(""));
        String shortMasked = TailscaleNetworkPolicy.maskToken("abc12345");
        assertFalse(shortMasked.contains("abc12345"));
        assertTrue(shortMasked.contains("8 caracteres"));

        String fullToken = "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789";
        String masked = TailscaleNetworkPolicy.maskToken(fullToken);
        assertFalse(masked.contains(fullToken));
        assertTrue(masked.startsWith("abcd…6789"));
        assertTrue(masked.contains("64 caracteres"));
    }

    private static String sendRawHttp(int port, String authorizationHeader) throws Exception {
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress("127.0.0.1", port), 2_000);
            socket.setSoTimeout(2_000);
            StringBuilder req = new StringBuilder();
            req.append("GET /v1/health HTTP/1.1\r\n");
            req.append("Host: 127.0.0.1:").append(port).append("\r\n");
            if (authorizationHeader != null) {
                req.append("Authorization: ").append(authorizationHeader).append("\r\n");
            }
            req.append("Connection: close\r\n\r\n");
            OutputStream out = socket.getOutputStream();
            out.write(req.toString().getBytes(StandardCharsets.US_ASCII));
            out.flush();

            ByteArrayOutputStream resp = new ByteArrayOutputStream();
            InputStream in = socket.getInputStream();
            byte[] buf = new byte[1024];
            int n;
            while ((n = in.read(buf)) >= 0) {
                resp.write(buf, 0, n);
            }
            return resp.toString(StandardCharsets.UTF_8.name());
        }
    }

    private static int countTailscaleSockets(List<FakeServerSocket> all) {
        return findTailscaleSockets(all).size();
    }

    private static List<FakeServerSocket> findTailscaleSockets(List<FakeServerSocket> all) {
        java.util.ArrayList<FakeServerSocket> out = new java.util.ArrayList<>();
        for (FakeServerSocket s : all) {
            if (s.boundAddress != null && !s.boundAddress.isLoopbackAddress()) {
                out.add(s);
            }
        }
        return out;
    }

    private static final class FakeServerSocket extends ServerSocket {
        private final CountDownLatch closedLatch = new CountDownLatch(1);
        private volatile boolean closed;
        private volatile boolean bound;
        private volatile InetAddress boundAddress;
        private volatile int boundPort = -1;

        FakeServerSocket() throws IOException {
            super();
        }

        @Override public void setReuseAddress(boolean on) {}

        @Override public void bind(SocketAddress endpoint, int backlog) {
            InetSocketAddress isa = (InetSocketAddress) endpoint;
            boundAddress = isa.getAddress();
            boundPort = isa.getPort();
            bound = true;
            closed = false;
        }

        @Override public Socket accept() throws IOException {
            try {
                closedLatch.await(10, TimeUnit.SECONDS);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
            }
            throw new SocketException("closed");
        }

        @Override public void close() {
            closed = true;
            closedLatch.countDown();
        }

        @Override public boolean isClosed() {
            return closed;
        }

        @Override public boolean isBound() {
            return bound;
        }

        @Override public int getLocalPort() {
            return boundPort;
        }
    }

    private static final class TrackingSocket extends Socket {
        private final InetAddress remoteAddress;
        private final InputStream input;
        final ByteArrayOutputStream output = new ByteArrayOutputStream();
        final List<Integer> timeoutsSet = new ArrayList<>();
        volatile boolean closed;
        volatile boolean readCalled;

        TrackingSocket(InetAddress remoteAddress, byte[] rawInput) {
            this(remoteAddress, new ByteArrayInputStream(rawInput));
        }

        TrackingSocket(InetAddress remoteAddress, InputStream delegate) {
            this.remoteAddress = remoteAddress;
            this.input = new InputStream() {
                @Override public int read() throws IOException {
                    readCalled = true;
                    return delegate.read();
                }

                @Override public int read(byte[] b, int off, int len) throws IOException {
                    readCalled = true;
                    return delegate.read(b, off, len);
                }

                @Override public int available() throws IOException {
                    return delegate.available();
                }
            };
        }

        @Override public InetAddress getInetAddress() {
            return remoteAddress;
        }

        @Override public void setTcpNoDelay(boolean on) {}

        @Override public void setSoTimeout(int timeout) {
            timeoutsSet.add(timeout);
        }

        @Override public InputStream getInputStream() {
            return input;
        }

        @Override public OutputStream getOutputStream() {
            return output;
        }

        @Override public synchronized void close() {
            closed = true;
        }
    }
}
