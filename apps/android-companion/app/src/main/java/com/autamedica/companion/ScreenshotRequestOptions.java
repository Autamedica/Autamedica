package com.autamedica.companion;

import java.util.Map;

/**
 * Resolves GET /v1/screenshot query parameters (#1112).
 *
 * Default (no params): compressed preview, JPEG quality 70, at most 540 px wide (about 10x
 * smaller than the 1080x2400 PNG). {@code ?full=1} returns the legacy full-resolution PNG.
 * Explicit {@code format}, {@code quality}, {@code scale} and {@code max_width} (0 = unbounded)
 * override the defaults when {@code full} is not set.
 */
final class ScreenshotRequestOptions {
    static final String DEFAULT_FORMAT = "jpeg";
    static final int DEFAULT_QUALITY = 70;
    static final int DEFAULT_MAX_WIDTH = 540;

    final boolean full;
    final String format;
    final float scale;
    final int quality;
    final int maxWidth;

    private ScreenshotRequestOptions(boolean full, String format, float scale, int quality, int maxWidth) {
        this.full = full;
        this.format = format;
        this.scale = scale;
        this.quality = quality;
        this.maxWidth = maxWidth;
    }

    static ScreenshotRequestOptions fromQuery(Map<String, String> query) {
        if (isTruthy(query.get("full"))) {
            return new ScreenshotRequestOptions(true, "png", 1.0f, 100, 0);
        }
        String rawFormat = query.get("format");
        String format = rawFormat == null || rawFormat.trim().isEmpty() ? DEFAULT_FORMAT : rawFormat.trim();
        float scale = parseFloat(query.get("scale"), 1.0f);
        int quality = (int) parseLong(query.get("quality"), DEFAULT_QUALITY);
        int maxWidth = query.containsKey("max_width")
            ? (int) Math.max(0L, parseLong(query.get("max_width"), DEFAULT_MAX_WIDTH))
            : DEFAULT_MAX_WIDTH;
        return new ScreenshotRequestOptions(false, format, scale, quality, maxWidth);
    }

    private static boolean isTruthy(String v) {
        return "1".equals(v) || "true".equalsIgnoreCase(v);
    }

    private static float parseFloat(String value, float fallback) {
        if (value == null || value.isEmpty()) return fallback;
        try { return Float.parseFloat(value); }
        catch (NumberFormatException ignored) { return fallback; }
    }

    private static long parseLong(String value, long fallback) {
        if (value == null || value.isEmpty()) return fallback;
        try { return Long.parseLong(value.trim()); }
        catch (NumberFormatException ignored) { return fallback; }
    }
}
