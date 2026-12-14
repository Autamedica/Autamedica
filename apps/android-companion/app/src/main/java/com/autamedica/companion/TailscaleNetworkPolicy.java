package com.autamedica.companion;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.SocketException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Enumeration;
import java.util.List;
import java.util.Locale;

/**
 * Pure-Java network isolation and Bearer authentication policy for the Companion Control Bridge.
 *
 * Guarantees that:
 * - Loopback listener only binds 127.0.0.1 and only serves IPv4 loopback peers.
 * - Tailscale listener only binds IPv4 addresses inside 100.64.0.0/10 on VPN/Tailscale
 *   interfaces (never Wi-Fi, LAN, cellular CGNAT rmnet/ccmni, IPv6, or 0.0.0.0), and only
 *   accepts remote peers inside 100.64.0.0/10.
 * - Bearer validation runs in constant time and UI helpers never expose the full secret.
 */
final class TailscaleNetworkPolicy {
    enum ListenerKind {
        LOOPBACK,
        TAILSCALE
    }

    static final class InterfaceCandidate {
        final String name;
        final boolean up;
        final boolean loopback;
        final boolean pointToPoint;
        final List<InetAddress> addresses;

        InterfaceCandidate(
                String name,
                boolean up,
                boolean loopback,
                boolean pointToPoint,
                List<InetAddress> addresses) {
            this.name = name == null ? "" : name;
            this.up = up;
            this.loopback = loopback;
            this.pointToPoint = pointToPoint;
            this.addresses = addresses == null
                ? Collections.emptyList()
                : Collections.unmodifiableList(new ArrayList<>(addresses));
        }
    }

    private TailscaleNetworkPolicy() {}

    /** True iff address is IPv4 inside RFC 6598 / Tailscale CGNAT space (100.64.0.0/10). */
    static boolean isTailscaleIpv4(InetAddress address) {
        if (!(address instanceof Inet4Address)) return false;
        byte[] octets = address.getAddress();
        if (octets.length != 4) return false;
        int b0 = octets[0] & 0xFF;
        int b1 = octets[1] & 0xFF;
        return b0 == 100 && (b1 & 0xC0) == 64;
    }

    /** True iff address is IPv4 loopback (127.0.0.0/8). */
    static boolean isLoopbackIpv4(InetAddress address) {
        if (!(address instanceof Inet4Address)) return false;
        byte[] octets = address.getAddress();
        return octets.length == 4 && (octets[0] & 0xFF) == 127;
    }

    static boolean isAllowedBindAddress(ListenerKind kind, InetAddress bindAddress) {
        if (kind == null || bindAddress == null || bindAddress.isAnyLocalAddress()) {
            return false;
        }
        if (kind == ListenerKind.LOOPBACK) {
            return bindAddress instanceof Inet4Address && "127.0.0.1".equals(bindAddress.getHostAddress());
        }
        return isTailscaleIpv4(bindAddress);
    }

    static boolean isAllowedRemoteAddress(ListenerKind kind, InetAddress remoteAddress) {
        if (kind == null || remoteAddress == null) {
            return false;
        }
        if (kind == ListenerKind.LOOPBACK) {
            return isLoopbackIpv4(remoteAddress);
        }
        return isTailscaleIpv4(remoteAddress);
    }

    /**
     * Restricts Tailscale discovery to VPN/Tailscale interface names so mobile carrier CGNAT
     * interfaces (rmnet*, ccmni*) that also use 100.64.0.0/10 can never be bound.
     */
    static boolean isTailscaleInterfaceName(String rawName) {
        if (rawName == null) return false;
        String name = rawName.trim().toLowerCase(Locale.ROOT);
        if (name.isEmpty()) return false;
        return name.startsWith("tailscale") || name.startsWith("tun") || name.startsWith("utun");
    }

    private static int interfacePriority(String rawName) {
        String name = rawName == null ? "" : rawName.trim().toLowerCase(Locale.ROOT);
        if (name.startsWith("tailscale")) return 0;
        if (name.startsWith("tun")) return 1;
        if (name.startsWith("utun")) return 2;
        return 3;
    }

    static InetAddress selectTailscaleAddress(List<InterfaceCandidate> candidates) {
        if (candidates == null || candidates.isEmpty()) return null;

        List<CandidateAddress> matches = new ArrayList<>();
        for (InterfaceCandidate candidate : candidates) {
            if (candidate == null || !candidate.up || candidate.loopback) continue;
            if (!isTailscaleInterfaceName(candidate.name)) continue;
            for (InetAddress address : candidate.addresses) {
                if (isTailscaleIpv4(address) && isAllowedBindAddress(ListenerKind.TAILSCALE, address)) {
                    matches.add(new CandidateAddress(candidate.name, address));
                }
            }
        }
        if (matches.isEmpty()) return null;

        matches.sort(Comparator
            .comparingInt((CandidateAddress c) -> interfacePriority(c.interfaceName))
            .thenComparing(c -> c.interfaceName.toLowerCase(Locale.ROOT))
            .thenComparing(c -> c.address.getHostAddress()));
        return matches.get(0).address;
    }

    static InetAddress discoverTailscaleBindAddress() {
        List<InterfaceCandidate> candidates = new ArrayList<>();
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            if (interfaces == null) return null;
            while (interfaces.hasMoreElements()) {
                NetworkInterface nif = interfaces.nextElement();
                if (nif == null) continue;
                try {
                    if (!nif.isUp() || nif.isLoopback()) continue;
                    String name = nif.getName();
                    if (!isTailscaleInterfaceName(name)) continue;
                    List<InetAddress> addrs = Collections.list(nif.getInetAddresses());
                    candidates.add(new InterfaceCandidate(name, true, false, nif.isPointToPoint(), addrs));
                } catch (SocketException ignored) {
                    // Skip transient or restricted interface without failing discovery.
                }
            }
        } catch (SocketException ignored) {
            return null;
        }
        return selectTailscaleAddress(candidates);
    }

    static boolean isAuthorizedBearer(String expectedToken, String authorizationHeader) {
        if (expectedToken == null || expectedToken.isEmpty()
                || authorizationHeader == null || authorizationHeader.isEmpty()) {
            return false;
        }
        byte[] expectedBytes = ("Bearer " + expectedToken).getBytes(StandardCharsets.UTF_8);
        byte[] suppliedBytes = authorizationHeader.getBytes(StandardCharsets.UTF_8);
        return MessageDigest.isEqual(expectedBytes, suppliedBytes);
    }

    static String maskToken(String token) {
        if (token == null || token.isEmpty()) return "(sin token)";
        if (token.length() <= 10) return "•••••••• (" + token.length() + " caracteres)";
        return token.substring(0, 4) + "…" + token.substring(token.length() - 4)
            + " (" + token.length() + " caracteres)";
    }

    private static final class CandidateAddress {
        final String interfaceName;
        final InetAddress address;

        CandidateAddress(String interfaceName, InetAddress address) {
            this.interfaceName = interfaceName;
            this.address = address;
        }
    }
}
