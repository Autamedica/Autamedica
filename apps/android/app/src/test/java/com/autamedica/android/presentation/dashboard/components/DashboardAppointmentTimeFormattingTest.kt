package com.autamedica.android.presentation.dashboard.components

import java.time.ZoneId
import java.util.Locale
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class DashboardAppointmentTimeFormattingTest {

    private val spZone = ZoneId.of("America/Sao_Paulo")
    private val baZone = ZoneId.of("America/Argentina/Buenos_Aires")

    @Test
    fun `hero and card format UTC appointment in Sao Paulo without +3h drift`() {
        val utcStart = "2026-12-08T13:00:00+00:00"
        val ptBr = Locale("pt", "BR")

        assertEquals("10:00 h", formatHeroAppointmentTime(utcStart, targetZone = spZone, locale = ptBr))
        assertEquals("10:00", formatAppointmentCardTime(utcStart, targetZone = spZone, locale = ptBr))
        assertTrue(formatHeroAppointmentDate(utcStart, targetZone = spZone, locale = ptBr).contains("8"))
        assertTrue(formatAppointmentCardDate(utcStart, targetZone = spZone, locale = ptBr).contains("8"))
    }

    @Test
    fun `hero and card format UTC appointment in Buenos Aires without +3h drift`() {
        val utcStart = "2026-12-08T13:00:00+00:00"
        val esAr = Locale("es", "AR")

        assertEquals("10:00 hs", formatHeroAppointmentTime(utcStart, targetZone = baZone, locale = esAr))
        assertEquals("10:00", formatAppointmentCardTime(utcStart, targetZone = baZone, locale = esAr))
    }

    @Test
    fun `late evening UTC-3 appointment crossing UTC midnight displays local previous day`() {
        val utcNextDay = "2026-12-09T01:30:00Z"
        val ptBr = Locale("pt", "BR")

        assertEquals("22:30 h", formatHeroAppointmentTime(utcNextDay, targetZone = spZone, locale = ptBr))
        assertEquals("22:30", formatAppointmentCardTime(utcNextDay, targetZone = spZone, locale = ptBr))
        assertTrue(formatHeroAppointmentDate(utcNextDay, targetZone = spZone, locale = ptBr).contains("8"))
        assertTrue(formatAppointmentCardDate(utcNextDay, targetZone = spZone, locale = ptBr).contains("8"))
    }

    @Test
    fun `invalid ISO strings fall back safely without throwing`() {
        assertEquals("", formatHeroAppointmentTime("not-a-timestamp", targetZone = spZone))
        assertEquals("", formatAppointmentCardTime("not-a-timestamp", targetZone = spZone))
        assertEquals("2026-12-08", formatHeroAppointmentDate("2026-12-08", targetZone = spZone))
    }
}
