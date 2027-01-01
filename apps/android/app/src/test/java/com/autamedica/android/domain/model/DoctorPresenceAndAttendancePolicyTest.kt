package com.autamedica.android.domain.model

import com.google.common.truth.Truth.assertThat
import org.junit.Test
import java.time.Instant

class DoctorPresenceAndAttendancePolicyTest {

    private val fixedNow = Instant.parse("2026-12-30T12:00:00Z")

    private fun doctor(
        id: String,
        lastSeenAt: String? = null,
        hasRecentPresence: Boolean? = null,
        agendaPaused: Boolean = false,
    ) = DoctorBookingInfo(
        id = id,
        userId = "user-$id",
        name = "Dr. $id",
        specialty = "Clínica Médica",
        licenseNumber = "MN 1000",
        availableDays = setOf(1, 2, 3),
        lastSeenAt = lastSeenAt,
        hasRecentPresence = hasRecentPresence,
        agendaPaused = agendaPaused,
    )

    @Test
    fun `isDoctorPresenceRecent accepts timestamps within 14 days and rejects stale or blank`() {
        assertThat(isDoctorPresenceRecent("2026-12-29T18:00:00Z", now = fixedNow)).isTrue()
        assertThat(isDoctorPresenceRecent("2026-12-16T12:00:00Z", now = fixedNow)).isTrue()
        assertThat(isDoctorPresenceRecent("2026-12-16T11:59:59Z", now = fixedNow)).isFalse()
        assertThat(isDoctorPresenceRecent("2026-12-30T12:05:01Z", now = fixedNow)).isFalse()
        assertThat(isDoctorPresenceRecent("2026-12-15T11:59:59Z", now = fixedNow)).isFalse()
        assertThat(isDoctorPresenceRecent(null, now = fixedNow)).isFalse()
        assertThat(isDoctorPresenceRecent("   ", now = fixedNow)).isFalse()
        assertThat(isDoctorPresenceRecent("not-a-timestamp", now = fixedNow)).isFalse()
    }

    @Test
    fun `filterDoctorsByRecentPresencePolicy enforces 14-day recency and reports reachable denominator`() {
        val doctors = listOf(
            doctor("fresh-ts", lastSeenAt = "2026-12-28T10:00:00Z"),
            doctor("fresh-flag", hasRecentPresence = true),
            doctor("stale-ts", lastSeenAt = "2026-11-11T10:00:00Z"),
            doctor("no-presence-row", lastSeenAt = null),
            doctor("paused-despite-fresh", lastSeenAt = "2026-12-30T11:00:00Z", agendaPaused = true),
            doctor("explicit-false", lastSeenAt = "2026-12-30T11:00:00Z", hasRecentPresence = false),
        )

        val (reachable, summary) = filterDoctorsByRecentPresencePolicy(doctors, now = fixedNow)

        assertThat(reachable.map { it.id }).containsExactly("fresh-ts", "fresh-flag").inOrder()
        assertThat(summary.totalDirectoryDoctors).isEqualTo(6)
        assertThat(summary.reachableDoctors).isEqualTo(2)
        assertThat(summary.withRecentPresence).isEqualTo(2)
        assertThat(summary.pausedOrStaleDoctors).isEqualTo(4)
        assertThat(summary.policyWindowDays).isEqualTo(AGENDA_RECENT_PRESENCE_DAYS)
    }

    @Test
    fun `legacy directory without evidence cannot offer new bookings`() {
        val legacyDoctors = listOf(
            doctor("legacy-a"),
            doctor("legacy-b"),
        )

        val (reachable, summary) = filterDoctorsByRecentPresencePolicy(legacyDoctors, now = fixedNow)

        assertThat(reachable).isEmpty()
        assertThat(summary.totalDirectoryDoctors).isEqualTo(2)
        assertThat(summary.reachableDoctors).isEqualTo(0)
        assertThat(summary.withRecentPresence).isEqualTo(0)
        assertThat(summary.pausedOrStaleDoctors).isEqualTo(2)
    }

    @Test
    fun `selectUnreadPaidAppointmentNotices returns only unread payment confirmed notices`() {
        val notices = listOf(
            PortalNotification(
                id = "n-paid-unread",
                userId = "u-1",
                audience = "doctor",
                type = "event_appointment_payment_confirmed",
                title = "Consulta confirmada",
                body = "Paciente confirmó consulta.",
                readAt = null,
            ),
            PortalNotification(
                id = "n-paid-read",
                userId = "u-1",
                audience = "doctor",
                type = "event_appointment_payment_confirmed",
                title = "Consulta confirmada",
                body = "Ya leída.",
                readAt = "2026-12-30T10:00:00Z",
            ),
            PortalNotification(
                id = "n-other",
                userId = "u-1",
                audience = "doctor",
                type = "event_appointment_scheduled",
                title = "Turno agendado",
                body = "Sin pago confirmado.",
                readAt = null,
            ),
        )

        val filtered = selectUnreadPaidAppointmentNotices(
            notices + listOf(
                notices.first().copy(id = "other-account", userId = "u-2"),
                notices.first().copy(id = "other-audience", audience = "patient"),
            ),
            doctorUserId = "u-1",
        )

        assertThat(filtered.map { it.id }).containsExactly("n-paid-unread")
    }
}
