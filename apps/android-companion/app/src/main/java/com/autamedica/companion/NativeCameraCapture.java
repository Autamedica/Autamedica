package com.autamedica.companion;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.ImageFormat;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.CaptureResult;
import android.hardware.camera2.TotalCaptureResult;
import android.hardware.camera2.params.OutputConfiguration;
import android.hardware.camera2.params.SessionConfiguration;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.Image;
import android.media.ImageReader;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.SystemClock;
import android.util.Base64;
import android.util.Size;
import android.view.Surface;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Capability 7: Headless Camera2 still photo capture (back/front) without opening the system
 * camera app (#1322).
 *
 * Uses a lightweight YUV warmup ImageReader alongside the JPEG ImageReader so AE/AWB converge
 * without requiring an EGL context or visible preview, then saves the JPEG into app-private
 * storage with strict bounded retention.
 */
final class NativeCameraCapture {
    private static final String PHOTOS_DIR = "native_photos";
    private static final long AE_WARMUP_MAX_MS = 1_200L;
    private static final long AE_WARMUP_MIN_MS = 350L;
    private static final Object CAPTURE_LOCK = new Object();
    private static final AtomicBoolean BUSY = new AtomicBoolean(false);

    static final class CaptureOutcome {
        final boolean ok;
        final String reason;
        final String error;
        final JSONObject payload;

        CaptureOutcome(boolean ok, String reason, String error, JSONObject payload) {
            this.ok = ok;
            this.reason = reason == null ? "" : reason;
            this.error = error == null ? "" : error;
            this.payload = payload;
        }

        static CaptureOutcome fail(String reason, String error) {
            return new CaptureOutcome(false, reason, error, null);
        }
    }

    private NativeCameraCapture() {}

    static JSONArray listCameras(Context context) throws Exception {
        JSONArray out = new JSONArray();
        CameraManager cm = (CameraManager) context.getSystemService(Context.CAMERA_SERVICE);
        if (cm == null) return out;
        String[] ids = cm.getCameraIdList();
        for (String id : ids) {
            CameraCharacteristics cc = cm.getCameraCharacteristics(id);
            Integer lensFacing = cc.get(CameraCharacteristics.LENS_FACING);
            String facingStr = lensFacing == null ? "unknown"
                : lensFacing == CameraCharacteristics.LENS_FACING_FRONT ? "front"
                : lensFacing == CameraCharacteristics.LENS_FACING_BACK ? "back"
                : lensFacing == CameraCharacteristics.LENS_FACING_EXTERNAL ? "external"
                : "unknown";
            Boolean flash = cc.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
            Integer orientation = cc.get(CameraCharacteristics.SENSOR_ORIENTATION);
            StreamConfigurationMap map = cc.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            Size maxJpeg = pickMaxSize(map == null ? null : map.getOutputSizes(ImageFormat.JPEG));
            JSONObject item = new JSONObject()
                .put("id", id)
                .put("facing", facingStr)
                .put("hasFlash", Boolean.TRUE.equals(flash))
                .put("sensorOrientation", orientation == null ? 0 : orientation);
            if (maxJpeg != null) {
                item.put("maxJpegWidth", maxJpeg.getWidth());
                item.put("maxJpegHeight", maxJpeg.getHeight());
            }
            out.put(item);
        }
        return out;
    }

    static CaptureOutcome capturePhoto(
            Context context,
            String facing,
            String explicitCameraId,
            int quality,
            int maxWidth,
            long timeoutMs,
            boolean includeBase64) {
        if (!BUSY.compareAndSet(false, true)) {
            return CaptureOutcome.fail(NativeCapabilityPolicy.ERR_BUSY, "Otra captura de cámara ya está en curso");
        }
        synchronized (CAPTURE_LOCK) {
            HandlerThread bgThread = null;
            CameraDevice cameraDevice = null;
            CameraCaptureSession captureSession = null;
            ImageReader jpegReader = null;
            ImageReader warmupReader = null;
            try {
                CameraManager cm = (CameraManager) context.getSystemService(Context.CAMERA_SERVICE);
                if (cm == null) {
                    return CaptureOutcome.fail(NativeCapabilityPolicy.ERR_HARDWARE_UNAVAILABLE, "CameraManager no disponible");
                }
                String cameraId = resolveCameraId(cm, facing, explicitCameraId);
                if (cameraId == null) {
                    return CaptureOutcome.fail(
                        NativeCapabilityPolicy.ERR_HARDWARE_UNAVAILABLE,
                        "No se encontró una cámara para facing=" + facing
                    );
                }

                CameraCharacteristics cc = cm.getCameraCharacteristics(cameraId);
                StreamConfigurationMap map = cc.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
                if (map == null) {
                    return CaptureOutcome.fail(NativeCapabilityPolicy.ERR_HARDWARE_UNAVAILABLE, "StreamConfigurationMap no disponible");
                }
                Size jpegSize = pickBestJpegSize(map.getOutputSizes(ImageFormat.JPEG), maxWidth);
                if (jpegSize == null) {
                    return CaptureOutcome.fail(NativeCapabilityPolicy.ERR_HARDWARE_UNAVAILABLE, "La cámara no soporta salida JPEG");
                }
                Size warmupSize = pickSmallestYuvSize(map.getOutputSizes(ImageFormat.YUV_420_888));
                Integer sensorOrientationObj = cc.get(CameraCharacteristics.SENSOR_ORIENTATION);
                int sensorOrientation = sensorOrientationObj == null ? 0 : sensorOrientationObj;

                bgThread = new HandlerThread("companion-camera2-capture");
                bgThread.start();
                final Handler bgHandler = new Handler(bgThread.getLooper());
                long deadlineMs = SystemClock.uptimeMillis() + timeoutMs;

                jpegReader = ImageReader.newInstance(jpegSize.getWidth(), jpegSize.getHeight(), ImageFormat.JPEG, 2);
                final CompletableFuture<byte[]> jpegFuture = new CompletableFuture<>();
                jpegReader.setOnImageAvailableListener(reader -> {
                    Image img = null;
                    try {
                        img = reader.acquireLatestImage();
                        if (img != null && img.getPlanes().length > 0) {
                            ByteBuffer buf = img.getPlanes()[0].getBuffer();
                            byte[] bytes = new byte[buf.remaining()];
                            buf.get(bytes);
                            jpegFuture.complete(bytes);
                        }
                    } catch (Throwable err) {
                        jpegFuture.completeExceptionally(err);
                    } finally {
                        if (img != null) {
                            try { img.close(); } catch (Exception ignored) {}
                        }
                    }
                }, bgHandler);

                if (warmupSize != null) {
                    warmupReader = ImageReader.newInstance(warmupSize.getWidth(), warmupSize.getHeight(), ImageFormat.YUV_420_888, 2);
                    warmupReader.setOnImageAvailableListener(reader -> {
                        Image img = null;
                        try {
                            img = reader.acquireLatestImage();
                        } catch (Exception ignored) {
                        } finally {
                            if (img != null) {
                                try { img.close(); } catch (Exception ignored) {}
                            }
                        }
                    }, bgHandler);
                }

                // Step 1: Open camera device
                final CompletableFuture<CameraDevice> openFuture = new CompletableFuture<>();
                cm.openCamera(cameraId, new CameraDevice.StateCallback() {
                    @Override public void onOpened(CameraDevice camera) {
                        openFuture.complete(camera);
                    }

                    @Override public void onDisconnected(CameraDevice camera) {
                        openFuture.completeExceptionally(new IllegalStateException("camera_disconnected"));
                        try { camera.close(); } catch (Exception ignored) {}
                    }

                    @Override public void onError(CameraDevice camera, int error) {
                        openFuture.completeExceptionally(new IllegalStateException("camera_error_" + error));
                        try { camera.close(); } catch (Exception ignored) {}
                    }
                }, bgHandler);

                cameraDevice = openFuture.get(remainingMs(deadlineMs), TimeUnit.MILLISECONDS);

                // Step 2: Configure capture session
                final List<Surface> surfaces = new ArrayList<>();
                surfaces.add(jpegReader.getSurface());
                if (warmupReader != null) {
                    surfaces.add(warmupReader.getSurface());
                }

                final CompletableFuture<CameraCaptureSession> sessionFuture = new CompletableFuture<>();
                CameraCaptureSession.StateCallback sessionCallback = new CameraCaptureSession.StateCallback() {
                    @Override public void onConfigured(CameraCaptureSession session) {
                        sessionFuture.complete(session);
                    }

                    @Override public void onConfigureFailed(CameraCaptureSession session) {
                        sessionFuture.completeExceptionally(new IllegalStateException("camera_session_configure_failed"));
                    }
                };
                createCaptureSessionCompat(cameraDevice, surfaces, sessionCallback, bgHandler);
                captureSession = sessionFuture.get(remainingMs(deadlineMs), TimeUnit.MILLISECONDS);

                // Step 3: Brief AE/AWB warmup on YUV surface so the JPEG is properly exposed
                if (warmupReader != null && remainingMs(deadlineMs) > 1_500L) {
                    runWarmup(cameraDevice, captureSession, warmupReader.getSurface(), bgHandler,
                        Math.min(AE_WARMUP_MAX_MS, remainingMs(deadlineMs) - 1_000L));
                }

                // Step 4: Trigger still JPEG capture
                CaptureRequest.Builder stillBuilder = cameraDevice.createCaptureRequest(CameraDevice.TEMPLATE_STILL_CAPTURE);
                stillBuilder.addTarget(jpegReader.getSurface());
                stillBuilder.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
                stillBuilder.set(CaptureRequest.CONTROL_AE_MODE, CaptureRequest.CONTROL_AE_MODE_ON);
                stillBuilder.set(CaptureRequest.JPEG_QUALITY, (byte) quality);
                stillBuilder.set(CaptureRequest.JPEG_ORIENTATION, sensorOrientation);

                try {
                    captureSession.stopRepeating();
                } catch (Exception ignored) {}
                captureSession.capture(stillBuilder.build(), new CameraCaptureSession.CaptureCallback() {}, bgHandler);

                byte[] jpegBytes = jpegFuture.get(remainingMs(deadlineMs), TimeUnit.MILLISECONDS);
                if (jpegBytes == null || jpegBytes.length == 0) {
                    return CaptureOutcome.fail(NativeCapabilityPolicy.ERR_INTERNAL_ERROR, "La cámara devolvió una imagen vacía");
                }

                // Optional downscale if device ignored preferred maxWidth
                int finalWidth = jpegSize.getWidth();
                int finalHeight = jpegSize.getHeight();
                BitmapFactory.Options bounds = new BitmapFactory.Options();
                bounds.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(jpegBytes, 0, jpegBytes.length, bounds);
                if (bounds.outWidth > 0 && bounds.outHeight > 0) {
                    finalWidth = bounds.outWidth;
                    finalHeight = bounds.outHeight;
                    if (maxWidth > 0 && bounds.outWidth > maxWidth) {
                        Bitmap decoded = BitmapFactory.decodeByteArray(jpegBytes, 0, jpegBytes.length);
                        if (decoded != null) {
                            try {
                                int scaledH = Math.max(1, Math.round(decoded.getHeight() * (maxWidth / (float) decoded.getWidth())));
                                Bitmap scaled = Bitmap.createScaledBitmap(decoded, maxWidth, scaledH, true);
                                try {
                                    ByteArrayOutputStream baos = new ByteArrayOutputStream();
                                    scaled.compress(Bitmap.CompressFormat.JPEG, quality, baos);
                                    jpegBytes = baos.toByteArray();
                                    finalWidth = scaled.getWidth();
                                    finalHeight = scaled.getHeight();
                                } finally {
                                    if (scaled != decoded) scaled.recycle();
                                }
                            } finally {
                                decoded.recycle();
                            }
                        }
                    }
                }

                // Persist to app-private directory and prune older photos
                File dir = new File(context.getFilesDir(), PHOTOS_DIR);
                if (!dir.exists() && !dir.mkdirs()) {
                    return CaptureOutcome.fail(NativeCapabilityPolicy.ERR_INTERNAL_ERROR, "No se pudo crear el directorio de fotos");
                }
                String photoId = "cam_" + System.currentTimeMillis() + "_"
                    + UUID.randomUUID().toString().replace("-", "").substring(0, 8);
                File outFile = new File(dir, photoId + ".jpg");
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(jpegBytes);
                    fos.flush();
                }
                pruneOldPhotos(dir, NativeCapabilityPolicy.CAMERA_MAX_STORED_PHOTOS);

                JSONObject payload = new JSONObject()
                    .put("ok", true)
                    .put("capability", NativeCapabilityPolicy.CAP_CAMERA)
                    .put("photoId", photoId)
                    .put("cameraId", cameraId)
                    .put("facing", facing)
                    .put("filePath", outFile.getAbsolutePath())
                    .put("downloadPath", "/v1/native/camera/photo?id=" + photoId)
                    .put("mimeType", "image/jpeg")
                    .put("sizeBytes", jpegBytes.length)
                    .put("width", finalWidth)
                    .put("height", finalHeight)
                    .put("capturedAtMs", System.currentTimeMillis());
                if (includeBase64) {
                    payload.put("base64", Base64.encodeToString(jpegBytes, Base64.NO_WRAP));
                }
                return new CaptureOutcome(true, "", "", payload);
            } catch (TimeoutException timeout) {
                return CaptureOutcome.fail(
                    NativeCapabilityPolicy.ERR_TIMEOUT,
                    "Captura de cámara excedió el timeout de " + timeoutMs + " ms"
                );
            } catch (SecurityException secErr) {
                return CaptureOutcome.fail(
                    NativeCapabilityPolicy.ERR_PERMISSION_DENIED,
                    "Permiso CAMERA denegado o bloqueado por política del sistema"
                );
            } catch (CameraAccessException camErr) {
                int code = camErr.getReason();
                if (code == CameraAccessException.CAMERA_IN_USE || code == CameraAccessException.MAX_CAMERAS_IN_USE) {
                    return CaptureOutcome.fail(NativeCapabilityPolicy.ERR_BUSY, "Cámara ocupada por otra aplicación");
                }
                if (code == CameraAccessException.CAMERA_DISABLED) {
                    return CaptureOutcome.fail(
                        NativeCapabilityPolicy.ERR_BACKGROUND_RESTRICTED,
                        "Android bloqueó el acceso a cámara en segundo plano o por política del dispositivo"
                    );
                }
                return CaptureOutcome.fail(
                    NativeCapabilityPolicy.ERR_HARDWARE_UNAVAILABLE,
                    "Cámara no disponible (CameraAccessException reason=" + code + ")"
                );
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                return CaptureOutcome.fail(NativeCapabilityPolicy.ERR_TIMEOUT, "Captura de cámara interrumpida");
            } catch (Exception err) {
                Throwable cause = err.getCause() != null ? err.getCause() : err;
                return CaptureOutcome.fail(
                    NativeCapabilityPolicy.ERR_INTERNAL_ERROR,
                    cause.getClass().getSimpleName() + ": " + cause.getMessage()
                );
            } finally {
                if (captureSession != null) {
                    try { captureSession.close(); } catch (Exception ignored) {}
                }
                if (cameraDevice != null) {
                    try { cameraDevice.close(); } catch (Exception ignored) {}
                }
                if (jpegReader != null) {
                    try { jpegReader.close(); } catch (Exception ignored) {}
                }
                if (warmupReader != null) {
                    try { warmupReader.close(); } catch (Exception ignored) {}
                }
                if (bgThread != null) {
                    try { bgThread.quitSafely(); } catch (Exception ignored) {}
                }
                BUSY.set(false);
            }
        }
    }

    static byte[] readPhotoBytes(Context context, String photoId) throws Exception {
        if (!NativeCapabilityPolicy.isValidPhotoId(photoId)) {
            return null;
        }
        File file = new File(new File(context.getFilesDir(), PHOTOS_DIR), photoId + ".jpg");
        if (!file.exists() || !file.isFile()) return null;
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        try (FileInputStream fis = new FileInputStream(file)) {
            int n;
            while ((n = fis.read(buf)) >= 0) {
                baos.write(buf, 0, n);
            }
        }
        return baos.toByteArray();
    }

    @SuppressWarnings("deprecation")
    private static void createCaptureSessionCompat(
            CameraDevice cameraDevice,
            List<Surface> surfaces,
            CameraCaptureSession.StateCallback callback,
            Handler bgHandler) throws CameraAccessException {
        if (Build.VERSION.SDK_INT >= 28) {
            List<OutputConfiguration> outputs = new ArrayList<>(surfaces.size());
            for (Surface surface : surfaces) {
                outputs.add(new OutputConfiguration(surface));
            }
            SessionConfiguration config = new SessionConfiguration(
                SessionConfiguration.SESSION_REGULAR,
                outputs,
                r -> bgHandler.post(r),
                callback
            );
            cameraDevice.createCaptureSession(config);
        } else {
            cameraDevice.createCaptureSession(surfaces, callback, bgHandler);
        }
    }

    private static void runWarmup(
            CameraDevice cameraDevice,
            CameraCaptureSession session,
            Surface warmupSurface,
            Handler bgHandler,
            long maxWarmupMs) {
        if (maxWarmupMs <= 100L) return;
        try {
            CaptureRequest.Builder previewBuilder = cameraDevice.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
            previewBuilder.addTarget(warmupSurface);
            previewBuilder.set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE);
            previewBuilder.set(CaptureRequest.CONTROL_AE_MODE, CaptureRequest.CONTROL_AE_MODE_ON);

            final long startMs = SystemClock.uptimeMillis();
            final CompletableFuture<Boolean> converged = new CompletableFuture<>();
            session.setRepeatingRequest(previewBuilder.build(), new CameraCaptureSession.CaptureCallback() {
                @Override public void onCaptureCompleted(
                        CameraCaptureSession s, CaptureRequest req, TotalCaptureResult result) {
                    long elapsed = SystemClock.uptimeMillis() - startMs;
                    if (elapsed < AE_WARMUP_MIN_MS) return;
                    Integer aeState = result.get(CaptureResult.CONTROL_AE_STATE);
                    if (aeState == null
                            || aeState == CaptureResult.CONTROL_AE_STATE_CONVERGED
                            || aeState == CaptureResult.CONTROL_AE_STATE_LOCKED
                            || aeState == CaptureResult.CONTROL_AE_STATE_FLASH_REQUIRED) {
                        converged.complete(true);
                    }
                }
            }, bgHandler);
            try {
                converged.get(maxWarmupMs, TimeUnit.MILLISECONDS);
            } catch (TimeoutException ignored) {
                // Warmup budget reached; proceed to capture with current AE/AWB state.
            }
        } catch (Exception ignored) {
            // Proceed to still capture even if repeating preview warmup is unsupported.
        }
    }

    private static String resolveCameraId(CameraManager cm, String facing, String explicitCameraId)
            throws CameraAccessException {
        String[] ids = cm.getCameraIdList();
        if (ids == null || ids.length == 0) return null;
        if (explicitCameraId != null && !explicitCameraId.trim().isEmpty()) {
            String target = explicitCameraId.trim();
            for (String id : ids) {
                if (id.equals(target)) return id;
            }
            return null;
        }
        int wanted = "front".equals(facing)
            ? CameraCharacteristics.LENS_FACING_FRONT
            : CameraCharacteristics.LENS_FACING_BACK;
        for (String id : ids) {
            CameraCharacteristics cc = cm.getCameraCharacteristics(id);
            Integer lens = cc.get(CameraCharacteristics.LENS_FACING);
            if (lens != null && lens == wanted) {
                return id;
            }
        }
        return null;
    }

    private static Size pickBestJpegSize(Size[] sizes, int maxWidth) {
        if (sizes == null || sizes.length == 0) return null;
        int cap = maxWidth > 0 ? maxWidth : NativeCapabilityPolicy.CAMERA_DEFAULT_MAX_WIDTH;
        Size bestUnderCap = null;
        Size smallestOverall = sizes[0];
        for (Size s : sizes) {
            if (s.getWidth() * s.getHeight() < smallestOverall.getWidth() * smallestOverall.getHeight()) {
                smallestOverall = s;
            }
            if (s.getWidth() <= cap) {
                if (bestUnderCap == null
                        || (long) s.getWidth() * s.getHeight() > (long) bestUnderCap.getWidth() * bestUnderCap.getHeight()) {
                    bestUnderCap = s;
                }
            }
        }
        return bestUnderCap != null ? bestUnderCap : smallestOverall;
    }

    private static Size pickMaxSize(Size[] sizes) {
        if (sizes == null || sizes.length == 0) return null;
        Size best = sizes[0];
        for (Size s : sizes) {
            if ((long) s.getWidth() * s.getHeight() > (long) best.getWidth() * best.getHeight()) {
                best = s;
            }
        }
        return best;
    }

    private static Size pickSmallestYuvSize(Size[] sizes) {
        if (sizes == null || sizes.length == 0) return null;
        Size best = null;
        for (Size s : sizes) {
            if (s.getWidth() >= 160 && s.getHeight() >= 120) {
                if (best == null || (long) s.getWidth() * s.getHeight() < (long) best.getWidth() * best.getHeight()) {
                    best = s;
                }
            }
        }
        return best != null ? best : sizes[0];
    }

    private static long remainingMs(long deadlineMs) throws TimeoutException {
        long rem = deadlineMs - SystemClock.uptimeMillis();
        if (rem <= 0L) throw new TimeoutException("camera deadline exceeded");
        return rem;
    }

    private static void pruneOldPhotos(File dir, int maxKeep) {
        File[] files = dir.listFiles((d, name) -> name.endsWith(".jpg"));
        if (files == null || files.length <= maxKeep) return;
        Arrays.sort(files, Comparator.comparingLong(File::lastModified));
        int toDelete = files.length - maxKeep;
        for (int i = 0; i < toDelete; i++) {
            try { files[i].delete(); } catch (Exception ignored) {}
        }
    }
}
