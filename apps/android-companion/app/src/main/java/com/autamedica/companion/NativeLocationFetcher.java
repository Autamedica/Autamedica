package com.autamedica.companion;

import android.content.Context;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * Capability 8: Native Android LocationManager fetcher with accuracy selection, bounded timeout,
 * reading age calculation, and zero coordinate logging (#1322).
 */
final class NativeLocationFetcher {

    static final class LocationOutcome {
        final boolean ok;
        final String reason;
        final String error;
        final JSONObject payload;

        LocationOutcome(boolean ok, String reason, String error, JSONObject payload) {
            this.ok = ok;
            this.reason = reason == null ? "" : reason;
            this.error = error == null ? "" : error;
            this.payload = payload;
        }

        static LocationOutcome fail(String reason, String error) {
            return new LocationOutcome(false, reason, error, null);
        }
    }

    private NativeLocationFetcher() {}

    static LocationOutcome fetchLocation(
            Context context,
            String accuracy,
            long timeoutMs,
            long maxAgeMs,
            boolean fallbackLastKnown) {
        LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) {
            return LocationOutcome.fail(NativeCapabilityPolicy.ERR_HARDWARE_UNAVAILABLE, "LocationManager no disponible");
        }
        if (Build.VERSION.SDK_INT >= 28 && !lm.isLocationEnabled()) {
            return LocationOutcome.fail(
                NativeCapabilityPolicy.ERR_HARDWARE_UNAVAILABLE,
                "Los servicios de ubicación están desactivados en el dispositivo"
            );
        }

        List<String> providers = resolveProviders(lm, accuracy);
        if (providers.isEmpty()) {
            return LocationOutcome.fail(
                NativeCapabilityPolicy.ERR_HARDWARE_UNAVAILABLE,
                "No hay proveedores de ubicación habilitados para accuracy=" + accuracy
            );
        }

        try {
            // Optional fast-path: caller explicitly allows a recent cached fix within maxAgeMs
            if (maxAgeMs > 0L) {
                Location recent = findBestLastKnown(lm, providers);
                if (recent != null && computeAgeMs(recent) <= maxAgeMs) {
                    return new LocationOutcome(true, "", "", formatLocation(recent, accuracy, true));
                }
            }

            Location fresh = requestFreshLocation(lm, providers, timeoutMs);
            if (fresh != null) {
                return new LocationOutcome(true, "", "", formatLocation(fresh, accuracy, false));
            }
            if (fallbackLastKnown) {
                Location fallback = findBestLastKnown(lm, providers);
                if (fallback != null) {
                    return new LocationOutcome(true, "", "", formatLocation(fallback, accuracy, true));
                }
            }
            return LocationOutcome.fail(
                NativeCapabilityPolicy.ERR_TIMEOUT,
                "No se obtuvo ubicación dentro del timeout de " + timeoutMs + " ms"
            );
        } catch (SecurityException secErr) {
            return LocationOutcome.fail(
                NativeCapabilityPolicy.ERR_PERMISSION_DENIED,
                "Permiso de ubicación denegado por el sistema"
            );
        } catch (TimeoutException timeout) {
            if (fallbackLastKnown) {
                try {
                    Location fallback = findBestLastKnown(lm, providers);
                    if (fallback != null) {
                        return new LocationOutcome(true, "", "", formatLocation(fallback, accuracy, true));
                    }
                } catch (Exception ignored) {}
            }
            return LocationOutcome.fail(
                NativeCapabilityPolicy.ERR_TIMEOUT,
                "No se obtuvo ubicación dentro del timeout de " + timeoutMs + " ms"
            );
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return LocationOutcome.fail(NativeCapabilityPolicy.ERR_TIMEOUT, "Consulta de ubicación interrumpida");
        } catch (Exception err) {
            return LocationOutcome.fail(
                NativeCapabilityPolicy.ERR_INTERNAL_ERROR,
                err.getClass().getSimpleName() + ": " + err.getMessage()
            );
        }
    }

    private static List<String> resolveProviders(LocationManager lm, String accuracy) {
        List<String> out = new ArrayList<>();
        boolean hasFused = Build.VERSION.SDK_INT >= 31
            && lm.getAllProviders().contains(LocationManager.FUSED_PROVIDER)
            && isProviderEnabledSafe(lm, LocationManager.FUSED_PROVIDER);
        boolean hasGps = isProviderEnabledSafe(lm, LocationManager.GPS_PROVIDER);
        boolean hasNetwork = isProviderEnabledSafe(lm, LocationManager.NETWORK_PROVIDER);

        if ("high".equals(accuracy)) {
            if (hasFused) out.add(LocationManager.FUSED_PROVIDER);
            if (hasGps) out.add(LocationManager.GPS_PROVIDER);
            if (hasNetwork) out.add(LocationManager.NETWORK_PROVIDER);
        } else if ("balanced".equals(accuracy)) {
            if (hasFused) out.add(LocationManager.FUSED_PROVIDER);
            if (hasNetwork) out.add(LocationManager.NETWORK_PROVIDER);
            if (hasGps) out.add(LocationManager.GPS_PROVIDER);
        } else {
            // coarse
            if (hasNetwork) out.add(LocationManager.NETWORK_PROVIDER);
            if (hasFused) out.add(LocationManager.FUSED_PROVIDER);
        }
        return out;
    }

    private static boolean isProviderEnabledSafe(LocationManager lm, String provider) {
        try {
            return lm.isProviderEnabled(provider);
        } catch (Exception ignored) {
            return false;
        }
    }

    @SuppressWarnings("deprecation")
    private static Location requestFreshLocation(LocationManager lm, List<String> providers, long timeoutMs)
            throws Exception {
        final CompletableFuture<Location> future = new CompletableFuture<>();
        final Handler mainHandler = new Handler(Looper.getMainLooper());
        final List<CancellationSignal> signals = new ArrayList<>();
        final List<LocationListener> legacyListeners = new ArrayList<>();

        try {
            if (Build.VERSION.SDK_INT >= 30) {
                for (String provider : providers) {
                    CancellationSignal signal = new CancellationSignal();
                    signals.add(signal);
                    lm.getCurrentLocation(
                        provider,
                        signal,
                        r -> mainHandler.post(r),
                        location -> {
                            if (location != null) {
                                future.complete(location);
                            }
                        }
                    );
                }
            } else {
                for (String provider : providers) {
                    LocationListener listener = new LocationListener() {
                        @Override public void onLocationChanged(Location location) {
                            if (location != null) {
                                future.complete(location);
                            }
                        }
                        @Override public void onStatusChanged(String p, int status, Bundle extras) {}
                        @Override public void onProviderEnabled(String p) {}
                        @Override public void onProviderDisabled(String p) {}
                    };
                    legacyListeners.add(listener);
                    mainHandler.post(() -> {
                        try {
                            lm.requestSingleUpdate(provider, listener, Looper.getMainLooper());
                        } catch (SecurityException secErr) {
                            future.completeExceptionally(secErr);
                        } catch (Exception ignored) {}
                    });
                }
            }
            return future.get(timeoutMs, TimeUnit.MILLISECONDS);
        } finally {
            for (CancellationSignal signal : signals) {
                try { signal.cancel(); } catch (Exception ignored) {}
            }
            if (!legacyListeners.isEmpty()) {
                mainHandler.post(() -> {
                    for (LocationListener listener : legacyListeners) {
                        try { lm.removeUpdates(listener); } catch (Exception ignored) {}
                    }
                });
            }
        }
    }

    private static Location findBestLastKnown(LocationManager lm, List<String> providers) {
        Location best = null;
        for (String provider : providers) {
            Location candidate = null;
            try {
                candidate = lm.getLastKnownLocation(provider);
            } catch (Exception ignored) {}
            if (candidate == null) continue;
            if (best == null || computeAgeMs(candidate) < computeAgeMs(best)) {
                best = candidate;
            }
        }
        return best;
    }

    static long computeAgeMs(Location location) {
        long elapsedNanos = location.getElapsedRealtimeNanos();
        if (elapsedNanos > 0L) {
            long deltaNanos = SystemClock.elapsedRealtimeNanos() - elapsedNanos;
            return Math.max(0L, deltaNanos / 1_000_000L);
        }
        return Math.max(0L, System.currentTimeMillis() - location.getTime());
    }

    @SuppressWarnings("deprecation")
    private static JSONObject formatLocation(Location loc, String requestedAccuracy, boolean fromCache) throws Exception {
        long ageMs = computeAgeMs(loc);
        boolean isMock = Build.VERSION.SDK_INT >= 31 ? loc.isMock() : loc.isFromMockProvider();
        JSONObject out = new JSONObject()
            .put("ok", true)
            .put("capability", NativeCapabilityPolicy.CAP_LOCATION)
            .put("latitude", loc.getLatitude())
            .put("longitude", loc.getLongitude())
            .put("accuracyMeters", loc.hasAccuracy() ? loc.getAccuracy() : -1.0f)
            .put("ageMs", ageMs)
            .put("timestampMs", loc.getTime())
            .put("provider", loc.getProvider() == null ? "" : loc.getProvider())
            .put("requestedAccuracy", requestedAccuracy)
            .put("fromCache", fromCache)
            .put("isMock", isMock);
        if (loc.hasAltitude()) out.put("altitudeMeters", loc.getAltitude());
        if (loc.hasSpeed()) out.put("speedMps", loc.getSpeed());
        if (loc.hasBearing()) out.put("bearingDeg", loc.getBearing());
        return out;
    }
}
