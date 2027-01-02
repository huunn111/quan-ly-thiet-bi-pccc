package com.huunn.pccc;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Phím Back phần cứng Android: giao cho web xử lý (quay lại màn hình trước như mũi tên ← của app).
        // Chỉ thoát app khi web trả về "exit" (đang ở màn hình Tổng quan).
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                Bridge b = getBridge();
                if (b == null) {
                    finish();
                    return;
                }
                b.eval("(window.__pcccBack ? window.__pcccBack() : 'exit')", value -> {
                    if (value == null || !value.contains("handled")) finish();
                });
            }
        });
    }
}
