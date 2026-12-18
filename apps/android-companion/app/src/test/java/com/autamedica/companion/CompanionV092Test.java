package com.autamedica.companion;

import org.junit.Test;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

import static org.junit.Assert.*;

/**
 * Unit tests for Companion v0.9.2 (#1112) pure logic:
 * - ScreenshotRequestOptions defaults / full / overrides
 * - Notification dedup key normalization and duplicate collapsing
 */
public class CompanionV092Test {

    @Test
    public void screenshotDefaultsAreCompressedPreview() {
        ScreenshotRequestOptions o = ScreenshotRequestOptions.fromQuery(Collections.emptyMap());
        assertFalse(o.full);
        assertEquals("jpeg", o.format);
        assertEquals(70, o.quality);
        assertEquals(540, o.maxWidth);
        assertEquals(1.0f, o.scale, 0.0001f);
    }

    @Test
    public void screenshotFullReturnsLegacyPng() {
        Map<String, String> q = new HashMap<>();
        q.put("full", "1");
        ScreenshotRequestOptions o = ScreenshotRequestOptions.fromQuery(q);
        assertTrue(o.full);
        assertEquals("png", o.format);
        assertEquals(100, o.quality);
        assertEquals(0, o.maxWidth);
    }

    @Test
    public void screenshotOverridesAndBadValuesFallBack() {
        Map<String, String> q = new HashMap<>();
        q.put("format", "png");
        q.put("quality", "85");
        q.put("max_width", "720");
        q.put("scale", "0.5");
        ScreenshotRequestOptions o = ScreenshotRequestOptions.fromQuery(q);
        assertFalse(o.full);
        assertEquals("png", o.format);
        assertEquals(85, o.quality);
        assertEquals(720, o.maxWidth);
        assertEquals(0.5f, o.scale, 0.0001f);

        Map<String, String> bad = new HashMap<>();
        bad.put("quality", "abc");
        bad.put("scale", "xyz");
        ScreenshotRequestOptions b = ScreenshotRequestOptions.fromQuery(bad);
        assertEquals(70, b.quality);
        assertEquals(1.0f, b.scale, 0.0001f);
    }

    @Test
    public void dedupKeyNormalizesWhitespaceAndNulls() {
        assertEquals(
            CompanionNotificationListener.dedupKey("com.whatsapp", "Ma", "hola  mundo"),
            CompanionNotificationListener.dedupKey(" com.whatsapp ", "Ma", "hola mundo"));
        assertEquals(
            CompanionNotificationListener.dedupKey(null, null, null),
            CompanionNotificationListener.dedupKey("", "", ""));
        assertNotEquals(
            CompanionNotificationListener.dedupKey("com.whatsapp", "Ma", "hola"),
            CompanionNotificationListener.dedupKey("com.whatsapp", "Ma", "chau"));
    }

    @Test
    public void collapseDuplicatesCountsAndCaps() {
        int[] counts = CompanionNotificationListener.collapseDuplicates(
            Arrays.asList("a", "b", "a", "a", "c", "b"), 10);
        assertArrayEquals(new int[]{3, 2, 0, 0, 1, 0}, counts);

        int[] capped = CompanionNotificationListener.collapseDuplicates(
            Arrays.asList("a", "b", "c", "c"), 2);
        assertArrayEquals(new int[]{1, 1, 0, 0}, capped);

        assertEquals(0, CompanionNotificationListener.collapseDuplicates(
            Collections.emptyList(), 5).length);
    }
}
