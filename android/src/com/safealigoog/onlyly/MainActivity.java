/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
   If a copy of the MPL was not distributed with this file, You can obtain one at
   https://mozilla.org/MPL/2.0/. SPDX-License-Identifier: MPL-2.0 */

package com.safealigoog.onlyly;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

/** Thin, offline-capable shell around the 1.ly PWA. Calls and files arrive in Phases 4-5. */
public class MainActivity extends Activity {
    private static final String APP_URL = "https://1ly-edge.safealigoog.workers.dev/";
    private static final String APP_HOST = "1ly-edge.safealigoog.workers.dev";
    private static final int REQUEST_FILE = 1001;
    private static final int REQUEST_WEB_PERMISSION = 1002;

    private WebView webView;
    private ValueCallback<Uri[]> uploadCallback;
    private PermissionRequest pendingPermissionRequest;
    private String pendingWebResource;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        webView = new WebView(this);
        setContentView(webView);
        webView.setBackgroundColor(0xfff3f6f5);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        }

        webView.setWebViewClient(new AppWebViewClient());
        webView.setWebChromeClient(new AppWebChromeClient());
        webView.loadUrl(APP_URL);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQUEST_FILE || uploadCallback == null) return;

        Uri[] results = null;
        if (resultCode == RESULT_OK && data != null) {
            Uri uri = data.getData();
            if (uri == null && data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                uri = data.getClipData().getItemAt(0).getUri();
            }
            if (uri != null) results = new Uri[] { uri };
        }
        uploadCallback.onReceiveValue(results);
        uploadCallback = null;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQUEST_WEB_PERMISSION || pendingPermissionRequest == null) return;

        boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
        if (granted) pendingPermissionRequest.grant(new String[] { pendingWebResource });
        else pendingPermissionRequest.deny();
        pendingPermissionRequest = null;
        pendingWebResource = null;
    }

    private void showLoadError(WebView view) {
        String html = "<!doctype html><html dir='rtl'><meta charset='utf-8'>"
                + "<style>body{font-family:sans-serif;background:#f3f6f5;color:#14312c;"
                + "padding:32px;text-align:center;line-height:1.7}"
                + "button{background:#0b7a6b;color:#fff;border:0;border-radius:10px;"
                + "padding:10px 18px;font-size:16px;margin-top:12px}</style>"
                + "<h1>تعذّر التحميل</h1><p>تحقق من اتصال الإنترنت ثم أعد المحاولة.</p>"
                + "<button onclick='location.href=\"" + APP_URL + "\"'>إعادة المحاولة</button></html>";
        view.loadDataWithBaseURL(APP_URL, html, "text/html", "UTF-8", null);
    }

    private class AppWebViewClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String scheme = uri.getScheme();
            if (uri.getHost() != null
                    && uri.getHost().equalsIgnoreCase(APP_HOST)
                    && ("http".equals(scheme) || "https".equals(scheme))) {
                return false;
            }
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (ActivityNotFoundException ignored) {
                Toast.makeText(MainActivity.this, "لا يوجد تطبيق لفتح هذا الرابط", Toast.LENGTH_SHORT).show();
            }
            return true;
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) showLoadError(view);
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, android.webkit.WebResourceResponse response) {
            if (request.isForMainFrame() && response.getStatusCode() >= 500) showLoadError(view);
        }
    }

    private class AppWebChromeClient extends WebChromeClient {
        @Override
        public void onPermissionRequest(final PermissionRequest request) {
            for (final String resource : request.getResources()) {
                if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
                    requestWebPermission(Manifest.permission.CAMERA, resource, request);
                    return;
                }
                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
                    requestWebPermission(Manifest.permission.RECORD_AUDIO, resource, request);
                    return;
                }
            }
            request.deny();
        }

        private void requestWebPermission(String androidPermission, String webResource, PermissionRequest request) {
            if (checkSelfPermission(androidPermission) == PackageManager.PERMISSION_GRANTED) {
                request.grant(new String[] { webResource });
                return;
            }
            pendingPermissionRequest = request;
            pendingWebResource = webResource;
            requestPermissions(new String[] { androidPermission }, REQUEST_WEB_PERMISSION);
        }

        @Override
        public boolean onShowFileChooser(
                WebView view,
                ValueCallback<Uri[]> filePathCallback,
                FileChooserParams fileChooserParams) {
            if (uploadCallback != null) uploadCallback.onReceiveValue(null);
            uploadCallback = filePathCallback;

            Intent picker = new Intent(Intent.ACTION_GET_CONTENT);
            picker.setType("*/*");
            picker.addCategory(Intent.CATEGORY_OPENABLE);
            picker.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, false);
            try {
                startActivityForResult(Intent.createChooser(picker, "اختر ملفًا"), REQUEST_FILE);
            } catch (ActivityNotFoundException error) {
                uploadCallback.onReceiveValue(null);
                uploadCallback = null;
                return false;
            }
            return true;
        }
    }
}
