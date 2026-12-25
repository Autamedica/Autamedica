package com.autamedica.android.presentation.theme

import android.content.Context
import android.provider.Settings
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.FiniteAnimationSpec
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.IntOffset
import kotlin.math.roundToInt

/**
 * AutaMedica Motion design system tokens.
 *
 * Principles for clinical work in ER / on-duty contexts:
 * - Orienting, crisp, and fast (all durations <= 280 ms) so motion never slows the clinician down.
 * - Strictly respects Android system "Remove animations" (`ANIMATOR_DURATION_SCALE == 0f`) via
 *   [LocalReducedMotion] by collapsing every duration to [Duration.Instant] (0 ms) and removing
 *   spatial displacement.
 */
@Immutable
object AutamedicaMotion {

    /**
     * Named duration tokens in milliseconds.
     */
    @Immutable
    object Duration {
        /** Zero-latency fallback when system reduced motion is enabled. */
        const val Instant: Int = 0

        /** Micro feedback: filter chip selection tint, border highlight, icon swaps. */
        const val Micro: Int = 100

        /** Fast state transitions: filter list updates, loading/error/empty swaps, clear buttons. */
        const val Quick: Int = 150

        /** Standard spatial orientation: tab/segment changes, expandable detail cards, list entries. */
        const val Standard: Int = 220

        /** Emphasized hierarchy change: detail screen push/pop and modal reveals. */
        const val Emphasized: Int = 280
    }

    /**
     * Named easing curves calibrated for crisp clinical deceleration without bounce or overshoot.
     */
    @Immutable
    object Easing {
        /** Balanced deceleration for in-place changes (tabs, filters, expand/collapse). */
        val Standard: androidx.compose.animation.core.Easing = CubicBezierEasing(0.2f, 0.0f, 0.0f, 1.0f)

        /** Fast-start deceleration for entering surfaces, detail screens, and list items. */
        val Decelerate: androidx.compose.animation.core.Easing = CubicBezierEasing(0.0f, 0.0f, 0.0f, 1.0f)

        /** Crisp acceleration for exiting surfaces and dismissed panels. */
        val Accelerate: androidx.compose.animation.core.Easing = CubicBezierEasing(0.3f, 0.0f, 1.0f, 1.0f)

        /** Linear curve for subtle opacity and color crossfades. */
        val Linear: androidx.compose.animation.core.Easing = LinearEasing
    }

    /**
     * Resolves an effective duration in milliseconds honoring system reduced motion.
     */
    fun resolveDuration(durationMs: Int, reducedMotion: Boolean): Int =
        if (reducedMotion) Duration.Instant else durationMs

    fun <T> microTween(
        reducedMotion: Boolean,
        easing: androidx.compose.animation.core.Easing = Easing.Standard,
    ): FiniteAnimationSpec<T> = tween(
        durationMillis = resolveDuration(Duration.Micro, reducedMotion),
        easing = easing,
    )

    fun <T> quickTween(
        reducedMotion: Boolean,
        easing: androidx.compose.animation.core.Easing = Easing.Standard,
    ): FiniteAnimationSpec<T> = tween(
        durationMillis = resolveDuration(Duration.Quick, reducedMotion),
        easing = easing,
    )

    fun <T> standardTween(
        reducedMotion: Boolean,
        easing: androidx.compose.animation.core.Easing = Easing.Standard,
    ): FiniteAnimationSpec<T> = tween(
        durationMillis = resolveDuration(Duration.Standard, reducedMotion),
        easing = easing,
    )

    /**
     * Directional tab & segment transition (subtle 4% horizontal shift + fade).
     * Direction > 0 slides forward (right-to-left); direction < 0 slides backward; 0 crossfades.
     */
    fun tabTransitionSpec(
        direction: Int,
        reducedMotion: Boolean,
    ): ContentTransform {
        if (reducedMotion || direction == 0) {
            return fadeIn(
                animationSpec = tween(resolveDuration(Duration.Quick, reducedMotion), easing = Easing.Linear),
            ) togetherWith fadeOut(
                animationSpec = tween(resolveDuration(Duration.Micro, reducedMotion), easing = Easing.Linear),
            )
        }
        val sign = if (direction > 0) 1 else -1
        val enterDuration = resolveDuration(Duration.Standard, reducedMotion = false)
        val exitDuration = resolveDuration(Duration.Quick, reducedMotion = false)
        return (
            slideInHorizontally(
                animationSpec = tween(enterDuration, easing = Easing.Standard),
                initialOffsetX = { width -> (width * 0.04f).roundToInt() * sign },
            ) + fadeIn(
                animationSpec = tween(enterDuration, easing = Easing.Decelerate),
            )
            ) togetherWith (
            slideOutHorizontally(
                animationSpec = tween(exitDuration, easing = Easing.Accelerate),
                targetOffsetX = { width -> -(width * 0.03f).roundToInt() * sign },
            ) + fadeOut(
                animationSpec = tween(exitDuration, easing = Easing.Linear),
            )
            )
    }

    /**
     * Filter update transition (fast fade + micro vertical settle, zero spatial shift when reduced).
     */
    fun filterContentTransitionSpec(reducedMotion: Boolean): ContentTransform {
        if (reducedMotion) {
            return fadeIn(tween(Duration.Instant)) togetherWith fadeOut(tween(Duration.Instant))
        }
        return (
            fadeIn(
                animationSpec = tween(Duration.Quick, easing = Easing.Decelerate),
            ) + slideInVertically(
                animationSpec = tween(Duration.Quick, easing = Easing.Decelerate),
                initialOffsetY = { (it * 0.015f).roundToInt().coerceAtMost(12) },
            )
            ) togetherWith fadeOut(
            animationSpec = tween(Duration.Micro, easing = Easing.Linear),
        )
    }

    /**
     * Loading / Error / Empty / Content state swap transition.
     */
    fun stateTransitionSpec(reducedMotion: Boolean): ContentTransform =
        fadeIn(
            animationSpec = tween(resolveDuration(Duration.Quick, reducedMotion), easing = Easing.Decelerate),
        ) togetherWith fadeOut(
            animationSpec = tween(resolveDuration(Duration.Micro, reducedMotion), easing = Easing.Linear),
        )

    /**
     * Inline card/detail expansion enter transition.
     */
    fun detailExpandEnter(reducedMotion: Boolean): EnterTransition {
        if (reducedMotion) {
            return fadeIn(tween(Duration.Instant))
        }
        return expandVertically(
            animationSpec = tween(Duration.Standard, easing = Easing.Decelerate),
            expandFrom = Alignment.Top,
        ) + fadeIn(
            animationSpec = tween(Duration.Quick, easing = Easing.Linear),
        )
    }

    /**
     * Inline card/detail collapse exit transition.
     */
    fun detailCollapseExit(reducedMotion: Boolean): ExitTransition {
        if (reducedMotion) {
            return fadeOut(tween(Duration.Instant))
        }
        return shrinkVertically(
            animationSpec = tween(Duration.Quick, easing = Easing.Accelerate),
            shrinkTowards = Alignment.Top,
        ) + fadeOut(
            animationSpec = tween(Duration.Micro, easing = Easing.Linear),
        )
    }

    /**
     * Screen-level push/pop transitions for [androidx.navigation.compose.NavHost].
     */
    fun detailScreenEnter(reducedMotion: Boolean): EnterTransition {
        if (reducedMotion) return fadeIn(tween(Duration.Instant))
        return slideInHorizontally(
            animationSpec = tween(Duration.Emphasized, easing = Easing.Decelerate),
            initialOffsetX = { (it * 0.06f).roundToInt() },
        ) + fadeIn(
            animationSpec = tween(Duration.Standard, easing = Easing.Decelerate),
        )
    }

    fun detailScreenExit(reducedMotion: Boolean): ExitTransition {
        if (reducedMotion) return fadeOut(tween(Duration.Instant))
        return slideOutHorizontally(
            animationSpec = tween(Duration.Quick, easing = Easing.Accelerate),
            targetOffsetX = { -(it * 0.03f).roundToInt() },
        ) + fadeOut(
            animationSpec = tween(Duration.Quick, easing = Easing.Linear),
        )
    }

    fun detailScreenPopEnter(reducedMotion: Boolean): EnterTransition {
        if (reducedMotion) return fadeIn(tween(Duration.Instant))
        return slideInHorizontally(
            animationSpec = tween(Duration.Standard, easing = Easing.Decelerate),
            initialOffsetX = { -(it * 0.04f).roundToInt() },
        ) + fadeIn(
            animationSpec = tween(Duration.Standard, easing = Easing.Decelerate),
        )
    }

    fun detailScreenPopExit(reducedMotion: Boolean): ExitTransition {
        if (reducedMotion) return fadeOut(tween(Duration.Instant))
        return slideOutHorizontally(
            animationSpec = tween(Duration.Quick, easing = Easing.Accelerate),
            targetOffsetX = { (it * 0.06f).roundToInt() },
        ) + fadeOut(
            animationSpec = tween(Duration.Quick, easing = Easing.Linear),
        )
    }

    /**
     * LazyColumn item animation specs (`Modifier.animateItem(...)`) for list entry and filter updates.
     */
    fun listFadeInSpec(reducedMotion: Boolean): FiniteAnimationSpec<Float> =
        tween(resolveDuration(Duration.Standard, reducedMotion), easing = Easing.Decelerate)

    fun listPlacementSpec(reducedMotion: Boolean): FiniteAnimationSpec<IntOffset> =
        tween(resolveDuration(Duration.Standard, reducedMotion), easing = Easing.Standard)

    fun listFadeOutSpec(reducedMotion: Boolean): FiniteAnimationSpec<Float> =
        tween(resolveDuration(Duration.Micro, reducedMotion), easing = Easing.Linear)
}

/**
 * Inspects Android system accessibility reduced-motion setting (`ANIMATOR_DURATION_SCALE == 0f`).
 */
fun isSystemReducedMotionEnabled(context: Context): Boolean = runCatching {
    val scale = Settings.Global.getFloat(
        context.contentResolver,
        Settings.Global.ANIMATOR_DURATION_SCALE,
        1f,
    )
    scale == 0f
}.getOrDefault(false)

/**
 * CompositionLocal propagating system reduced-motion state throughout [AutamedicaTheme].
 */
val LocalReducedMotion = staticCompositionLocalOf { false }

/**
 * Canonical animated expand/collapse wrapper respecting [AutamedicaMotion] and [LocalReducedMotion].
 */
@Composable
fun AuExpandableContent(
    visible: Boolean,
    modifier: Modifier = Modifier,
    label: String = "AuExpandableContent",
    content: @Composable AnimatedVisibilityScope.() -> Unit,
) {
    val reducedMotion = LocalReducedMotion.current
    AnimatedVisibility(
        visible = visible,
        modifier = modifier,
        enter = AutamedicaMotion.detailExpandEnter(reducedMotion),
        exit = AutamedicaMotion.detailCollapseExit(reducedMotion),
        label = label,
        content = content,
    )
}

/**
 * Canonical state transition wrapper for Loading / Error / Empty / Content states.
 */
@Composable
fun <T> AuStateTransition(
    targetState: T,
    modifier: Modifier = Modifier,
    label: String = "AuStateTransition",
    contentKey: (T) -> Any? = { it },
    content: @Composable (T) -> Unit,
) {
    val reducedMotion = LocalReducedMotion.current
    AnimatedContent(
        targetState = targetState,
        modifier = modifier,
        transitionSpec = { AutamedicaMotion.stateTransitionSpec(reducedMotion) },
        contentKey = contentKey,
        label = label,
    ) { state ->
        content(state)
    }
}

/**
 * Canonical tab & segment transition wrapper with automatic directional awareness computed from
 * [orderOf] between `initialState` and `targetState` (zero extra `SideEffect` recompositions).
 */
@Composable
fun <T> AuTabTransition(
    targetState: T,
    orderOf: (T) -> Int,
    modifier: Modifier = Modifier,
    label: String = "AuTabTransition",
    contentKey: (T) -> Any? = { it },
    content: @Composable (T) -> Unit,
) {
    val reducedMotion = LocalReducedMotion.current
    AnimatedContent(
        targetState = targetState,
        modifier = modifier,
        transitionSpec = {
            val direction = orderOf(this.targetState).compareTo(orderOf(this.initialState))
            AutamedicaMotion.tabTransitionSpec(direction, reducedMotion)
        },
        contentKey = contentKey,
        label = label,
    ) { state ->
        content(state)
    }
}

/**
 * Canonical tab & segment transition wrapper with explicit directional hint.
 */
@Composable
fun <T> AuTabTransition(
    targetState: T,
    direction: Int,
    modifier: Modifier = Modifier,
    label: String = "AuTabTransition",
    contentKey: (T) -> Any? = { it },
    content: @Composable (T) -> Unit,
) {
    val reducedMotion = LocalReducedMotion.current
    AnimatedContent(
        targetState = targetState,
        modifier = modifier,
        transitionSpec = { AutamedicaMotion.tabTransitionSpec(direction, reducedMotion) },
        contentKey = contentKey,
        label = label,
    ) { state ->
        content(state)
    }
}

/**
 * Canonical filter-change transition wrapper for document and patient lists.
 */
@Composable
fun <T> AuFilterTransition(
    targetState: T,
    modifier: Modifier = Modifier,
    label: String = "AuFilterTransition",
    contentKey: (T) -> Any? = { it },
    content: @Composable (T) -> Unit,
) {
    val reducedMotion = LocalReducedMotion.current
    AnimatedContent(
        targetState = targetState,
        modifier = modifier,
        transitionSpec = { AutamedicaMotion.filterContentTransitionSpec(reducedMotion) },
        contentKey = contentKey,
        label = label,
    ) { state ->
        content(state)
    }
}
