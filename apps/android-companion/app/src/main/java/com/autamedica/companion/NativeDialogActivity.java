package com.autamedica.companion;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.LinearLayout;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Capability 6: Translucent activity presenting native Android dialogs (confirm yes/no,
 * free text input, single/multi selection) with bounded timeout and distinguishable cancel (#1322).
 *
 * NEVER logs prompt text, options, or user-entered input.
 */
public final class NativeDialogActivity extends Activity {
    static final String EXTRA_REQUEST_ID = "request_id";
    static final String EXTRA_DIALOG_TYPE = "dialog_type";
    static final String EXTRA_TITLE = "title";
    static final String EXTRA_MESSAGE = "message";
    static final String EXTRA_POSITIVE_LABEL = "positive_label";
    static final String EXTRA_NEGATIVE_LABEL = "negative_label";
    static final String EXTRA_HINT = "hint";
    static final String EXTRA_INITIAL_TEXT = "initial_text";
    static final String EXTRA_INPUT_TYPE = "input_type";
    static final String EXTRA_MULTILINE = "multiline";
    static final String EXTRA_OPTIONS = "options";
    static final String EXTRA_MULTI_SELECT = "multi_select";

    private final AtomicBoolean completed = new AtomicBoolean(false);
    private String requestId = "";
    private AlertDialog activeDialog;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applyTurnScreenOn();
        handleIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        dismissCurrentDialog();
        handleIntent(intent);
    }

    @SuppressWarnings("deprecation")
    private void applyTurnScreenOn() {
        if (Build.VERSION.SDK_INT >= 27) {
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
    }

    private void handleIntent(Intent intent) {
        if (intent == null) {
            finish();
            return;
        }
        requestId = intent.getStringExtra(EXTRA_REQUEST_ID);
        if (requestId == null || requestId.isEmpty()) {
            finish();
            return;
        }
        completed.set(false);
        NativePromptCoordinator.shared().attachCancelHandler(requestId, () -> runOnUiThread(this::dismissAndFinish));

        String dialogType = intent.getStringExtra(EXTRA_DIALOG_TYPE);
        if (dialogType == null) dialogType = "confirm";
        String title = nonNull(intent.getStringExtra(EXTRA_TITLE));
        String message = nonNull(intent.getStringExtra(EXTRA_MESSAGE));
        String positiveLabel = nonEmpty(intent.getStringExtra(EXTRA_POSITIVE_LABEL), "confirm".equals(dialogType) ? "Sí" : "Aceptar");
        String negativeLabel = nonEmpty(intent.getStringExtra(EXTRA_NEGATIVE_LABEL), "confirm".equals(dialogType) ? "No" : "Cancelar");

        AlertDialog.Builder builder = new AlertDialog.Builder(this, android.R.style.Theme_Material_Light_Dialog_Alert);
        if (!title.isEmpty()) builder.setTitle(title);

        if ("text".equals(dialogType)) {
            if (!message.isEmpty()) builder.setMessage(message);
            EditText input = new EditText(this);
            input.setHint(nonNull(intent.getStringExtra(EXTRA_HINT)));
            String initial = nonNull(intent.getStringExtra(EXTRA_INITIAL_TEXT));
            if (!initial.isEmpty()) {
                input.setText(initial);
                input.setSelection(initial.length());
            }
            String inputMode = nonNull(intent.getStringExtra(EXTRA_INPUT_TYPE));
            boolean multiline = intent.getBooleanExtra(EXTRA_MULTILINE, false);
            int flags;
            if ("number".equalsIgnoreCase(inputMode)) {
                flags = InputType.TYPE_CLASS_NUMBER;
            } else if ("password".equalsIgnoreCase(inputMode)) {
                flags = InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD;
            } else {
                flags = InputType.TYPE_CLASS_TEXT;
                if (multiline) {
                    flags |= InputType.TYPE_TEXT_FLAG_MULTI_LINE;
                }
            }
            input.setInputType(flags);
            input.setSingleLine(!multiline);

            LinearLayout wrapper = new LinearLayout(this);
            wrapper.setOrientation(LinearLayout.VERTICAL);
            int pad = Math.round(18 * getResources().getDisplayMetrics().density);
            wrapper.setPadding(pad, pad / 2, pad, pad / 2);
            wrapper.addView(input);
            builder.setView(wrapper);

            builder.setPositiveButton(positiveLabel, (d, which) ->
                completeAndFinish(NativePromptCoordinator.PromptResult.text(input.getText().toString()))
            );
            builder.setNegativeButton(negativeLabel, (d, which) ->
                completeAndFinish(NativePromptCoordinator.PromptResult.cancelled("dialog", "Entrada cancelada por el usuario"))
            );
        } else if ("select".equals(dialogType)) {
            ArrayList<String> optionsList = intent.getStringArrayListExtra(EXTRA_OPTIONS);
            if (optionsList == null || optionsList.isEmpty()) {
                completeAndFinish(NativePromptCoordinator.PromptResult.failure(
                    NativeCapabilityPolicy.ERR_INVALID_ARGUMENT, "Sin opciones para seleccionar"
                ));
                return;
            }
            final CharSequence[] items = optionsList.toArray(new CharSequence[0]);
            boolean multiSelect = intent.getBooleanExtra(EXTRA_MULTI_SELECT, false);
            if (multiSelect) {
                final boolean[] checked = new boolean[items.length];
                builder.setMultiChoiceItems(items, checked, (d, which, isChecked) -> {
                    if (which >= 0 && which < checked.length) {
                        checked[which] = isChecked;
                    }
                });
                builder.setPositiveButton(positiveLabel, (d, which) -> {
                    List<Integer> indices = new ArrayList<>();
                    List<String> values = new ArrayList<>();
                    for (int i = 0; i < checked.length; i++) {
                        if (checked[i]) {
                            indices.add(i);
                            values.add(optionsList.get(i));
                        }
                    }
                    completeAndFinish(NativePromptCoordinator.PromptResult.multiSelect(indices, values));
                });
                builder.setNegativeButton(negativeLabel, (d, which) ->
                    completeAndFinish(NativePromptCoordinator.PromptResult.cancelled("dialog", "Selección cancelada por el usuario"))
                );
            } else {
                builder.setItems(items, (d, which) -> {
                    if (which >= 0 && which < optionsList.size()) {
                        completeAndFinish(NativePromptCoordinator.PromptResult.singleSelect(which, optionsList.get(which)));
                    } else {
                        completeAndFinish(NativePromptCoordinator.PromptResult.cancelled("dialog", "Selección cancelada"));
                    }
                });
                builder.setNegativeButton(negativeLabel, (d, which) ->
                    completeAndFinish(NativePromptCoordinator.PromptResult.cancelled("dialog", "Selección cancelada por el usuario"))
                );
            }
        } else {
            // confirm (yes/no)
            if (!message.isEmpty()) builder.setMessage(message);
            builder.setPositiveButton(positiveLabel, (d, which) ->
                completeAndFinish(NativePromptCoordinator.PromptResult.confirm(true))
            );
            builder.setNegativeButton(negativeLabel, (d, which) ->
                completeAndFinish(NativePromptCoordinator.PromptResult.confirm(false))
            );
        }

        builder.setCancelable(true);
        builder.setOnCancelListener(d ->
            completeAndFinish(NativePromptCoordinator.PromptResult.cancelled("dialog", "Diálogo cancelado por el usuario"))
        );

        activeDialog = builder.create();
        activeDialog.setCanceledOnTouchOutside(true);
        activeDialog.show();
    }

    private void completeAndFinish(NativePromptCoordinator.PromptResult result) {
        if (completed.compareAndSet(false, true)) {
            NativePromptCoordinator.shared().complete(requestId, result);
        }
        dismissAndFinish();
    }

    private void dismissCurrentDialog() {
        if (activeDialog != null) {
            try {
                if (activeDialog.isShowing()) {
                    activeDialog.dismiss();
                }
            } catch (Exception ignored) {}
            activeDialog = null;
        }
    }

    private void dismissAndFinish() {
        dismissCurrentDialog();
        if (!isFinishing()) {
            finish();
        }
    }

    @Override
    protected void onDestroy() {
        dismissCurrentDialog();
        if (completed.compareAndSet(false, true) && requestId != null && !requestId.isEmpty()) {
            NativePromptCoordinator.shared().complete(
                requestId,
                NativePromptCoordinator.PromptResult.cancelled("dialog", "Diálogo cerrado antes de responder")
            );
        }
        super.onDestroy();
    }

    private static String nonNull(String s) {
        return s == null ? "" : s;
    }

    private static String nonEmpty(String s, String fallback) {
        return (s == null || s.trim().isEmpty()) ? fallback : s.trim();
    }
}
