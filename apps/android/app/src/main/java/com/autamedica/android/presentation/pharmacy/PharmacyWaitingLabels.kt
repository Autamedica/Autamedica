package com.autamedica.android.presentation.pharmacy

/**
 * Formats authoritative server queue rank and wait estimate.
 * Never fabricates #1 or a minute value when the server has not returned one.
 */
internal fun queuePositionLabel(confirmedPosition: Int): String =
    if (confirmedPosition > 0) "#$confirmedPosition" else "—"

internal fun waitingTimeLabel(confirmedMinutes: Int): String =
    if (confirmedMinutes > 0) "~$confirmedMinutes min" else "—"

internal enum class QueuePositionDisplayMode {
    CONFIRMED,
    CALCULATING,
    UNAVAILABLE,
}

internal fun resolveQueueDisplayMode(
    confirmedValue: Int,
    isUnavailable: Boolean,
): QueuePositionDisplayMode = when {
    confirmedValue > 0 -> QueuePositionDisplayMode.CONFIRMED
    isUnavailable -> QueuePositionDisplayMode.UNAVAILABLE
    else -> QueuePositionDisplayMode.CALCULATING
}
