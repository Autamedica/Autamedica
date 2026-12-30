package com.autamedica.android.presentation.doctors.signature

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas as AndroidCanvas
import android.graphics.Color as AndroidColor
import android.graphics.Paint
import android.graphics.Path as AndroidPath
import android.net.Uri
import android.webkit.MimeTypeMap
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.autamedica.android.R
import com.autamedica.android.domain.model.MAX_DOCTOR_VISUAL_ASSET_BYTES
import com.autamedica.android.domain.model.normalizeDoctorVisualAssetMime
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import kotlin.math.min
import kotlin.math.roundToInt

private const val MAX_SIGNATURE_BITMAP_WIDTH = 1000
private const val MAX_SIGNATURE_BITMAP_HEIGHT = 420

/**
 * Renders finger-drawn signature strokes into a transparent PNG byte array
 * sized safely below the backend's 500 KB limit.
 */
internal fun renderSignatureStrokesToPng(
    strokes: List<List<Offset>>,
    canvasWidth: Int,
    canvasHeight: Int,
): ByteArray? {
    val nonEmptyStrokes = strokes.filter { it.isNotEmpty() }
    if (nonEmptyStrokes.isEmpty() || canvasWidth <= 0 || canvasHeight <= 0) return null

    val scale = min(
        1f,
        min(
            MAX_SIGNATURE_BITMAP_WIDTH.toFloat() / canvasWidth.toFloat(),
            MAX_SIGNATURE_BITMAP_HEIGHT.toFloat() / canvasHeight.toFloat(),
        ),
    )
    val targetWidth = (canvasWidth * scale).roundToInt().coerceAtLeast(1)
    val targetHeight = (canvasHeight * scale).roundToInt().coerceAtLeast(1)

    val bitmap = Bitmap.createBitmap(targetWidth, targetHeight, Bitmap.Config.ARGB_8888)
    try {
        val canvas = AndroidCanvas(bitmap)
        canvas.drawColor(AndroidColor.TRANSPARENT)
        val paint = Paint().apply {
            color = AndroidColor.parseColor("#0F172A")
            isAntiAlias = true
            style = Paint.Style.STROKE
            strokeWidth = (6f * scale).coerceAtLeast(3f)
            strokeCap = Paint.Cap.ROUND
            strokeJoin = Paint.Join.ROUND
        }

        for (stroke in nonEmptyStrokes) {
            if (stroke.size == 1) {
                val p = stroke.first()
                canvas.drawPoint(p.x * scale, p.y * scale, paint)
            } else {
                val path = AndroidPath()
                val first = stroke.first()
                path.moveTo(first.x * scale, first.y * scale)
                for (index in 1 until stroke.size) {
                    val point = stroke[index]
                    path.lineTo(point.x * scale, point.y * scale)
                }
                canvas.drawPath(path, paint)
            }
        }

        val out = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
        return out.toByteArray().takeIf { it.isNotEmpty() && it.size <= MAX_DOCTOR_VISUAL_ASSET_BYTES }
    } finally {
        bitmap.recycle()
    }
}

/**
 * Ensures gallery images conform to the `/api/doctors/signature` contract
 * (PNG, WebP, or JPEG, <= 500 KB). Preserves original bytes when already valid
 * and downscales/compresses oversized phone photos cleanly.
 */
internal fun prepareDoctorVisualAssetBytes(
    bytes: ByteArray,
    rawMime: String?,
    maxBytes: Int = MAX_DOCTOR_VISUAL_ASSET_BYTES,
): Pair<ByteArray, String>? {
    val normalizedMime = normalizeDoctorVisualAssetMime(rawMime) ?: return null
    if (bytes.isEmpty()) return null
    if (bytes.size <= maxBytes) return bytes to normalizedMime

    val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: return null
    try {
        val maxDimensions = listOf(1280, 960, 720, 512)
        for (maxDim in maxDimensions) {
            val scale = min(
                1f,
                maxDim.toFloat() / maxOf(decoded.width, decoded.height).toFloat(),
            )
            val targetW = (decoded.width * scale).roundToInt().coerceAtLeast(1)
            val targetH = (decoded.height * scale).roundToInt().coerceAtLeast(1)
            val scaled = if (targetW == decoded.width && targetH == decoded.height) {
                decoded
            } else {
                Bitmap.createScaledBitmap(decoded, targetW, targetH, true)
            }
            try {
                if (normalizedMime == "image/png") {
                    val pngBytes = ByteArrayOutputStream().apply {
                        scaled.compress(Bitmap.CompressFormat.PNG, 100, this)
                    }.toByteArray()
                    if (pngBytes.size <= maxBytes) {
                        return pngBytes to "image/png"
                    }
                }
                for (quality in listOf(85, 72, 60)) {
                    val jpegBytes = ByteArrayOutputStream().apply {
                        scaled.compress(Bitmap.CompressFormat.JPEG, quality, this)
                    }.toByteArray()
                    if (jpegBytes.size <= maxBytes) {
                        return jpegBytes to "image/jpeg"
                    }
                }
            } finally {
                if (scaled !== decoded) {
                    scaled.recycle()
                }
            }
        }
        return null
    } finally {
        decoded.recycle()
    }
}

@Composable
internal fun rememberDoctorVisualAssetPickerLauncher(
    onPicked: (bytes: ByteArray, mimeType: String) -> Unit,
    onError: (errorRes: Int) -> Unit,
): () -> Unit {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    val launcher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetContent(),
    ) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            val prepared = withContext(Dispatchers.IO) {
                val resolver = context.contentResolver
                val rawMime = resolver.getType(uri)
                    ?: MimeTypeMap.getSingleton().getMimeTypeFromExtension(
                        MimeTypeMap.getFileExtensionFromUrl(uri.toString()).lowercase(),
                    )
                val normalizedMime = normalizeDoctorVisualAssetMime(rawMime)
                    ?: return@withContext Result.failure<Pair<ByteArray, String>>(
                        IllegalArgumentException("invalid_image_format"),
                    )
                val rawBytes = runCatching {
                    resolver.openInputStream(uri)?.use { it.readBytes() }
                }.getOrNull()
                if (rawBytes == null || rawBytes.isEmpty()) {
                    return@withContext Result.failure<Pair<ByteArray, String>>(
                        IllegalArgumentException("invalid_image_format"),
                    )
                }
                val fitted = prepareDoctorVisualAssetBytes(rawBytes, normalizedMime)
                    ?: return@withContext Result.failure<Pair<ByteArray, String>>(
                        IllegalArgumentException("image_too_large"),
                    )
                Result.success(fitted)
            }

            prepared.fold(
                onSuccess = { (bytes, mime) -> onPicked(bytes, mime) },
                onFailure = { err ->
                    val errorRes = when (err.message) {
                        "image_too_large" -> R.string.doctor_visual_asset_error_too_large
                        else -> R.string.doctor_visual_asset_error_format
                    }
                    onError(errorRes)
                },
            )
        }
    }

    return { launcher.launch("image/*") }
}

/**
 * Captures a fresh photo of the doctor's physical signature or rubber stamp
 * directly from the phone camera, compresses it to `<= 500 KB`, and removes
 * the temporary cache file immediately afterwards.
 */
@Composable
internal fun rememberDoctorCameraPhotoLauncher(
    onCaptured: (bytes: ByteArray, mimeType: String) -> Unit,
    onError: (errorRes: Int) -> Unit,
): () -> Unit {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var pendingFile by remember { mutableStateOf<File?>(null) }

    val takePictureLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.TakePicture(),
    ) { saved ->
        val captureFile = pendingFile
        pendingFile = null
        if (!saved || captureFile == null) {
            runCatching { captureFile?.delete() }
            return@rememberLauncherForActivityResult
        }
        scope.launch {
            val prepared = withContext(Dispatchers.IO) {
                try {
                    val rawBytes = runCatching { captureFile.readBytes() }.getOrNull()
                    if (rawBytes == null || rawBytes.isEmpty()) {
                        return@withContext Result.failure<Pair<ByteArray, String>>(
                            IllegalArgumentException("invalid_image_format"),
                        )
                    }
                    val fitted = prepareDoctorVisualAssetBytes(rawBytes, "image/jpeg")
                        ?: return@withContext Result.failure<Pair<ByteArray, String>>(
                            IllegalArgumentException("image_too_large"),
                        )
                    Result.success(fitted)
                } finally {
                    runCatching { captureFile.delete() }
                }
            }

            prepared.fold(
                onSuccess = { (bytes, mime) -> onCaptured(bytes, mime) },
                onFailure = { err ->
                    val errorRes = when (err.message) {
                        "image_too_large" -> R.string.doctor_visual_asset_error_too_large
                        else -> R.string.doctor_visual_asset_error_format
                    }
                    onError(errorRes)
                },
            )
        }
    }

    val launchCamera: () -> Unit = {
        runCatching {
            val captureDir = File(context.cacheDir, "doctor_visual_captures").apply { mkdirs() }
            val file = File.createTempFile("doctor_visual_", ".jpg", captureDir)
            val uri = FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                file,
            )
            pendingFile = file
            takePictureLauncher.launch(uri)
        }.onFailure {
            runCatching { pendingFile?.delete() }
            pendingFile = null
            onError(R.string.doctor_visual_camera_unavailable)
        }
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) {
            launchCamera()
        } else {
            onError(R.string.doctor_visual_camera_permission_denied)
        }
    }

    return {
        val granted = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.CAMERA,
        ) == PackageManager.PERMISSION_GRANTED
        if (granted) {
            launchCamera()
        } else {
            permissionLauncher.launch(Manifest.permission.CAMERA)
        }
    }
}
