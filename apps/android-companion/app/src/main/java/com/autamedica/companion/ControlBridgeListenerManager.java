package com.autamedica.companion;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

/**
 * Pure-Java dual-listener manager for the Companion Control Bridge:
 * - Always keeps loopback (127.0.0.1:<port>) active.
 * - Dynamically binds an additional listener strictly on a validated Tailscale IPv4 address
 *   (100.64.0.0/10 on tailscale/tun/utun interface) when present, without duplicating sockets
 *   and cleanly rebinding/closing on IP change or disconnect.
 * - Enforces remote source IP policy before dispatching any accepted socket.
 */
final class ControlBridgeListenerManager {
    static final long DEFAULT_POLL_INTERVAL_MS = 3_000L;
    private static final int BACKLOG = 32;

    @FunctionalInterface
    interface ServerSocketFactory {
        ServerSocket create() throws IOException;
    }

    interface ClientHandler {
        void handle(Socket socket, TailscaleNetworkPolicy.ListenerKind kind);
    }

    interface LogSink {
        void warn(String message);
        void error(String message, Throwable error);
    }

    private final int configuredPort;
    private final Supplier<InetAddress> tailscaleAddressSupplier;
    private final ServerSocketFactory serverSocketFactory;
    private final long pollIntervalMs;
    private final ClientHandler clientHandler;
    private final LogSink log;
    private final Object tailscaleLock = new Object();

    private ExecutorService loopbackClients;
    private ExecutorService tailscaleClients;
    private volatile boolean running;
    private volatile ServerSocket loopbackSocket;
    private volatile ServerSocket tailscaleSocket;
    private volatile InetAddress tailscaleBindAddress;
    private volatile Thread loopbackThread;
    private volatile Thread supervisorThread;

    ControlBridgeListenerManager(
            int configuredPort,
            Supplier<InetAddress> tailscaleAddressSupplier,
            ServerSocketFactory serverSocketFactory,
            long pollIntervalMs,
            ClientHandler clientHandler,
            LogSink log) {
        this.configuredPort = configuredPort;
        this.tailscaleAddressSupplier = tailscaleAddressSupplier;
        this.serverSocketFactory = serverSocketFactory == null ? ServerSocket::new : serverSocketFactory;
        this.pollIntervalMs = Math.max(250L, pollIntervalMs);
        this.clientHandler = clientHandler;
        this.log = log;
    }

    synchronized void start() {
        start(true);
    }

    synchronized void start(boolean runSupervisor) {
        if (running) return;
        running = true;
        loopbackClients = new ThreadPoolExecutor(
            4, 24, 60L, TimeUnit.SECONDS, new LinkedBlockingQueue<>(64)
        );
        // Isolate Tailscale worker threads and queue so unauthenticated tailnet connections
        // can never starve loopback requests.
        tailscaleClients = new ThreadPoolExecutor(
            2, 8, 60L, TimeUnit.SECONDS, new LinkedBlockingQueue<>(16)
        );
        Thread loopThread = new Thread(this::runLoopbackAcceptLoop, "autamedica-local-loopback-accept");
        loopThread.setDaemon(true);
        loopbackThread = loopThread;
        loopThread.start();

        if (runSupervisor) {
            Thread supThread = new Thread(this::runTailscaleSupervisor, "autamedica-tailscale-supervisor");
            supThread.setDaemon(true);
            supervisorThread = supThread;
            supThread.start();
        }
    }

    synchronized void stop() {
        running = false;
        Thread sup = supervisorThread;
        supervisorThread = null;
        if (sup != null) sup.interrupt();

        Thread loop = loopbackThread;
        loopbackThread = null;
        if (loop != null) loop.interrupt();

        ServerSocket currentLoop = loopbackSocket;
        loopbackSocket = null;
        closeQuietly(currentLoop);

        synchronized (tailscaleLock) {
            closeTailscaleLocked();
        }

        ExecutorService loopPool = loopbackClients;
        loopbackClients = null;
        if (loopPool != null) loopPool.shutdownNow();

        ExecutorService tailPool = tailscaleClients;
        tailscaleClients = null;
        if (tailPool != null) tailPool.shutdownNow();
    }

    boolean isRunning() {
        return running;
    }

    boolean isLoopbackListening() {
        ServerSocket current = loopbackSocket;
        return running && current != null && !current.isClosed() && current.isBound();
    }

    boolean isTailscaleListening() {
        ServerSocket current = tailscaleSocket;
        InetAddress addr = tailscaleBindAddress;
        return running && current != null && !current.isClosed() && current.isBound() && addr != null;
    }

    String getTailscaleBindHost() {
        InetAddress addr = tailscaleBindAddress;
        return isTailscaleListening() && addr != null ? addr.getHostAddress() : "";
    }

    int getConfiguredPort() {
        return configuredPort;
    }

    int getLoopbackBoundPort() {
        ServerSocket current = loopbackSocket;
        if (current == null || current.isClosed() || !current.isBound()) return -1;
        return current.getLocalPort();
    }

    private void runLoopbackAcceptLoop() {
        while (running) {
            ServerSocket candidate = null;
            try {
                InetAddress loopbackAddr = InetAddress.getByName("127.0.0.1");
                if (!TailscaleNetworkPolicy.isAllowedBindAddress(TailscaleNetworkPolicy.ListenerKind.LOOPBACK, loopbackAddr)) {
                    throw new SecurityException("Disallowed loopback bind address");
                }
                candidate = serverSocketFactory.create();
                candidate.setReuseAddress(true);
                candidate.bind(new InetSocketAddress(loopbackAddr, configuredPort), BACKLOG);
                loopbackSocket = candidate;
                acceptLoop(candidate, TailscaleNetworkPolicy.ListenerKind.LOOPBACK);
            } catch (Exception error) {
                if (running) {
                    logError("Loopback control listener failed; retrying", error);
                    sleepQuietly(1500L);
                }
            } finally {
                if (loopbackSocket == candidate) {
                    loopbackSocket = null;
                }
                closeQuietly(candidate);
            }
        }
    }

    private void runTailscaleSupervisor() {
        while (running) {
            reconcileTailscaleOnce();
            if (!running) break;
            sleepQuietly(pollIntervalMs);
        }
    }

    /**
     * Reconciles the optional Tailscale listener exactly once. Safe to call repeatedly:
     * never creates duplicate sockets for the same address, refuses non-100.64.0.0/10
     * candidates, rebinds on IP change, and closes cleanly on disconnect.
     */
    void reconcileTailscaleOnce() {
        synchronized (tailscaleLock) {
            if (!running) {
                closeTailscaleLocked();
                return;
            }
            InetAddress candidate = null;
            try {
                candidate = tailscaleAddressSupplier == null ? null : tailscaleAddressSupplier.get();
            } catch (RuntimeException error) {
                logWarn("Tailscale address discovery failed: " + error.getClass().getSimpleName());
                closeTailscaleLocked();
                return;
            }

            if (candidate == null) {
                closeTailscaleLocked();
                return;
            }
            if (!TailscaleNetworkPolicy.isAllowedBindAddress(TailscaleNetworkPolicy.ListenerKind.TAILSCALE, candidate)) {
                logWarn("Refused Tailscale bind candidate outside 100.64.0.0/10");
                closeTailscaleLocked();
                return;
            }

            if (tailscaleSocket != null && !tailscaleSocket.isClosed()
                    && tailscaleBindAddress != null && tailscaleBindAddress.equals(candidate)) {
                return;
            }

            closeTailscaleLocked();

            ServerSocket server = null;
            try {
                server = serverSocketFactory.create();
                server.setReuseAddress(true);
                server.bind(new InetSocketAddress(candidate, configuredPort), BACKLOG);
                final ServerSocket boundServer = server;
                tailscaleSocket = boundServer;
                tailscaleBindAddress = candidate;
                Thread acceptThread = new Thread(
                    () -> runTailscaleAcceptLoop(boundServer),
                    "autamedica-tailscale-accept"
                );
                acceptThread.setDaemon(true);
                acceptThread.start();
            } catch (Exception error) {
                closeQuietly(server);
                tailscaleSocket = null;
                tailscaleBindAddress = null;
                logError("Tailscale control listener bind failed", error);
            }
        }
    }

    private void runTailscaleAcceptLoop(ServerSocket server) {
        try {
            acceptLoop(server, TailscaleNetworkPolicy.ListenerKind.TAILSCALE);
        } catch (Exception error) {
            if (running && tailscaleSocket == server) {
                logWarn("Tailscale control listener closed: " + error.getClass().getSimpleName());
            }
        } finally {
            closeQuietly(server);
            synchronized (tailscaleLock) {
                if (tailscaleSocket == server) {
                    tailscaleSocket = null;
                    tailscaleBindAddress = null;
                }
            }
        }
    }

    private void acceptLoop(ServerSocket server, TailscaleNetworkPolicy.ListenerKind kind) throws IOException {
        while (running && !server.isClosed()) {
            Socket socket = server.accept();
            if (socket == null) continue;
            if (!TailscaleNetworkPolicy.isAllowedRemoteAddress(kind, socket.getInetAddress())) {
                closeSocketQuietly(socket);
                logWarn("Rejected unauthorized peer source on " + kind.name());
                continue;
            }
            if (!trySubmitClient(kind, () -> clientHandler.handle(socket, kind))) {
                closeSocketQuietly(socket);
                logWarn("Rejected connection due to executor saturation on " + kind.name());
            }
        }
    }

    boolean trySubmitClient(TailscaleNetworkPolicy.ListenerKind kind, Runnable task) {
        ExecutorService pool = kind == TailscaleNetworkPolicy.ListenerKind.TAILSCALE
            ? tailscaleClients
            : loopbackClients;
        if (pool == null || pool.isShutdown()) {
            return false;
        }
        try {
            pool.execute(task);
            return true;
        } catch (RuntimeException rejected) {
            return false;
        }
    }

    private void closeTailscaleLocked() {
        ServerSocket current = tailscaleSocket;
        tailscaleSocket = null;
        tailscaleBindAddress = null;
        closeQuietly(current);
    }

    private void logWarn(String message) {
        if (log != null) log.warn(message);
    }

    private void logError(String message, Throwable error) {
        if (log != null) log.error(message, error);
    }

    private static void sleepQuietly(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        }
    }

    private static void closeQuietly(ServerSocket server) {
        if (server == null) return;
        try {
            server.close();
        } catch (Exception ignored) {}
    }

    private static void closeSocketQuietly(Socket socket) {
        if (socket == null) return;
        try {
            socket.close();
        } catch (Exception ignored) {}
    }
}
