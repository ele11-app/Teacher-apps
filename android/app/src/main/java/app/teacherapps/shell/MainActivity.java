package app.teacherapps.shell;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.database.Cursor;
import android.text.InputType;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.MimeTypeMap;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.window.OnBackInvokedDispatcher;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.webkit.WebViewAssetLoader;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.Set;

/**
 * Shows the classroom web app, which is stored inside the APK, full screen.
 * Files are served from https://appassets.androidplatform.net/www/ so the app
 * keeps working without internet and keeps its saved data on the phone.
 */
public class MainActivity extends Activity {
    private static final String TAG = "TeacherApp";
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + HOST + "/www/index.html";
    private static final int REQUEST_FILE = 1001;
    private static final int REQUEST_CAMERA = 1002;
    private static final int REQUEST_STORAGE = 1003;
    private static final int REQUEST_NOTIFICATIONS = 1004;
    /** Apps with a class server ("localServer" in app.json) show the page the server sends. */
    private static final String LOCAL_URL = "http://127.0.0.1:" + QuizService.PORT + "/teacher";

    private WebView webView;
    private WebViewAssetLoader assetLoader;
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest pendingCameraRequest;
    private byte[] pendingBytes;
    private String pendingName;
    private String pendingMime;
    private boolean localServer;
    /** A file another teacher app sent (e.g. a group activity from ILAW Planner), until the page takes it. */
    private volatile String incoming;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Only test builds allow the automatic checks to look inside the page.
        if (getResources().getBoolean(R.bool.web_debug)) WebView.setWebContentsDebuggingEnabled(true);
        localServer = getResources().getBoolean(R.bool.local_server);
        drawBehindSystemBars();

        assetLoader = new WebViewAssetLoader.Builder()
                .setDomain(HOST)
                .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.brand));
        webView = new WebView(this);
        webView.setBackgroundColor(getColor(R.color.page_background));
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        keepClearOfSystemBars(root);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setSupportMultipleWindows(false);
        // the pages are made for the phone's width: no pinch or double-tap zoom
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setUserAgentString(settings.getUserAgentString() + " TeacherAppsAndroid/1");

        webView.addJavascriptInterface(new Bridge(), "AndroidBridge");
        webView.setWebViewClient(new AppWebViewClient());
        webView.setWebChromeClient(new AppChromeClient());

        // Android 13 and newer (and every phone on Android 16) send the Back button here,
        // not to onBackPressed(): go back inside the app, else leave it like other apps do.
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBackOrLeave);
        }

        receiveFile(getIntent());

        if (localServer) {
            startClassServer(savedInstanceState);
        } else if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(START_URL);
        }
    }

    // ---------- Class server (Classroom Quiz) ----------

    /** Starts the server that students reach over the hotspot, then shows the teacher page. */
    private void startClassServer(Bundle savedInstanceState) {
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQUEST_NOTIFICATIONS);
        }
        QuizService.start(this);
        new Thread(() -> {
            boolean ready = QuizService.waitUntilReady(8000);
            runOnUiThread(() -> {
                if (webView == null) return;
                if (!ready && QuizService.getStartError() != null) {
                    Toast.makeText(this, QuizService.getStartError(), Toast.LENGTH_LONG).show();
                }
                if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
                    webView.loadUrl(LOCAL_URL);
                }
            });
        }, "wait-for-class").start();
    }

    private boolean isLocalPage(Uri uri) {
        String host = uri.getHost();
        return localServer && ("127.0.0.1".equals(host) || "localhost".equals(host));
    }

    // ---------- Screen layout ----------

    private void drawBehindSystemBars() {
        Window window = getWindow();
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false);
        } else {
            window.getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    /** Pads the page so it never sits under the status bar, navigation bar or keyboard. */
    private void keepClearOfSystemBars(View root) {
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            int left;
            int top;
            int right;
            int bottom;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(
                        WindowInsets.Type.systemBars()
                                | WindowInsets.Type.displayCutout()
                                | WindowInsets.Type.ime());
                left = bars.left;
                top = bars.top;
                right = bars.right;
                bottom = bars.bottom;
            } else {
                left = insets.getSystemWindowInsetLeft();
                top = insets.getSystemWindowInsetTop();
                right = insets.getSystemWindowInsetRight();
                bottom = insets.getSystemWindowInsetBottom();
            }
            view.setPadding(left, top, right, bottom);
            return insets;
        });
        root.requestApplyInsets();
    }

    // ---------- Page loading ----------

    private class AppWebViewClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            return assetLoader.shouldInterceptRequest(request.getUrl());
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (HOST.equals(uri.getHost()) || isLocalPage(uri)) return false;
            openOutside(uri);
            return true;
        }
    }

    private void openOutside(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "No app can open this link.", Toast.LENGTH_SHORT).show();
        }
    }

    // ---------- Camera, file picker and pop-up messages ----------

    private class AppChromeClient extends WebChromeClient {
        @Override
        public void onPermissionRequest(PermissionRequest request) {
            runOnUiThread(() -> {
                boolean wantsCamera = false;
                for (String resource : request.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) wantsCamera = true;
                }
                if (!wantsCamera) {
                    request.deny();
                    return;
                }
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                } else {
                    if (pendingCameraRequest != null) pendingCameraRequest.deny();
                    pendingCameraRequest = request;
                    requestPermissions(new String[]{Manifest.permission.CAMERA}, REQUEST_CAMERA);
                }
            });
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                         FileChooserParams params) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = callback;
            Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            String[] mimeTypes = toMimeTypes(params.getAcceptTypes());
            if (mimeTypes.length == 1) {
                intent.setType(mimeTypes[0]);
            } else {
                intent.setType("*/*");
                if (mimeTypes.length > 1) intent.putExtra(Intent.EXTRA_MIME_TYPES, mimeTypes);
            }
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,
                    params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try {
                startActivityForResult(Intent.createChooser(intent, "Choose a file"), REQUEST_FILE);
                return true;
            } catch (ActivityNotFoundException e) {
                fileCallback = null;
                Toast.makeText(MainActivity.this, "No app can pick files.", Toast.LENGTH_SHORT).show();
                return false;
            }
        }

        @Override
        public boolean onConsoleMessage(ConsoleMessage message) {
            Log.i("WebConsole", message.messageLevel() + ": " + message.message()
                    + " (" + message.sourceId() + ":" + message.lineNumber() + ")");
            return true;
        }

        @Override
        public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
            new AlertDialog.Builder(MainActivity.this)
                    .setTitle(R.string.app_name)
                    .setMessage(message)
                    .setPositiveButton(android.R.string.ok, (d, w) -> result.confirm())
                    .setOnCancelListener(d -> result.confirm())
                    .show();
            return true;
        }

        @Override
        public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
            new AlertDialog.Builder(MainActivity.this)
                    .setTitle(R.string.app_name)
                    .setMessage(message)
                    .setPositiveButton(android.R.string.ok, (d, w) -> result.confirm())
                    .setNegativeButton(android.R.string.cancel, (d, w) -> result.cancel())
                    .setOnCancelListener(d -> result.cancel())
                    .show();
            return true;
        }

        @Override
        public boolean onJsPrompt(WebView view, String url, String message, String defaultValue,
                                  JsPromptResult result) {
            EditText input = new EditText(MainActivity.this);
            input.setInputType(InputType.TYPE_CLASS_TEXT);
            if (defaultValue != null) input.setText(defaultValue);
            new AlertDialog.Builder(MainActivity.this)
                    .setTitle(R.string.app_name)
                    .setMessage(message)
                    .setView(input)
                    .setPositiveButton(android.R.string.ok,
                            (d, w) -> result.confirm(input.getText().toString()))
                    .setNegativeButton(android.R.string.cancel, (d, w) -> result.cancel())
                    .setOnCancelListener(d -> result.cancel())
                    .show();
            return true;
        }
    }

    /** Turns accept="..." values (".xlsx", "image/*", ...) into types the file picker understands. */
    private static String[] toMimeTypes(String[] acceptTypes) {
        Set<String> types = new LinkedHashSet<>();
        if (acceptTypes != null) {
            for (String entry : acceptTypes) {
                if (entry == null) continue;
                for (String part : entry.split(",")) {
                    String value = part.trim().toLowerCase();
                    if (value.isEmpty()) continue;
                    if (value.startsWith(".")) {
                        String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(value.substring(1));
                        if (value.equals(".csv")) types.add("text/csv");
                        if (value.equals(".csv")) types.add("text/comma-separated-values");
                        if (mime != null) types.add(mime);
                    } else if (value.contains("/")) {
                        types.add(value);
                    }
                }
            }
        }
        if (types.isEmpty()) return new String[]{"*/*"};
        return types.toArray(new String[0]);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQUEST_FILE) {
            if (fileCallback == null) return;
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    ArrayList<Uri> uris = new ArrayList<>();
                    for (int i = 0; i < data.getClipData().getItemCount(); i++) {
                        uris.add(data.getClipData().getItemAt(i).getUri());
                    }
                    result = uris.toArray(new Uri[0]);
                } else if (data.getData() != null) {
                    result = new Uri[]{data.getData()};
                }
            }
            fileCallback.onReceiveValue(result);
            fileCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        boolean granted = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (requestCode == REQUEST_CAMERA && pendingCameraRequest != null) {
            if (granted) {
                pendingCameraRequest.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            } else {
                pendingCameraRequest.deny();
                Toast.makeText(this, "Camera permission is needed to scan QR codes.", Toast.LENGTH_LONG).show();
            }
            pendingCameraRequest = null;
        } else if (requestCode == REQUEST_STORAGE && pendingBytes != null) {
            if (granted) {
                saveToDownloads(pendingBytes, pendingName, pendingMime);
            } else {
                Toast.makeText(this, "Storage permission is needed to save files.", Toast.LENGTH_LONG).show();
            }
            pendingBytes = null;
        }
    }

    // ---------- Saving downloads ----------

    private class Bridge {
        /** window.print(): opens Android's print screen (which also offers "Save as PDF"). */
        @JavascriptInterface
        public void print(String jobName) {
            runOnUiThread(() -> {
                if (webView == null) return;
                String name = cleanFileName(jobName);
                PrintManager printManager = (PrintManager) getSystemService(PRINT_SERVICE);
                if (printManager == null) {
                    Toast.makeText(MainActivity.this, "Printing is not available on this phone.", Toast.LENGTH_LONG).show();
                    return;
                }
                PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(name);
                printManager.print(name, adapter, new PrintAttributes.Builder().build());
            });
        }

        /**
         * Downloads a file for the page (https only, up to 8 MB) and hands it back as base64 through
         * window.__androidHttp(id, reply). Used for photo sites whose files the page may not read directly.
         */
        @JavascriptInterface
        public void httpGet(String url, String headersJson, String requestId) {
            new Thread(() -> {
                JSONObject reply = new JSONObject();
                HttpURLConnection connection = null;
                try {
                    Uri uri = Uri.parse(url);
                    if (!"https".equals(uri.getScheme())) throw new IllegalArgumentException("Only https addresses are allowed");
                    connection = (HttpURLConnection) new URL(url).openConnection();
                    connection.setConnectTimeout(15000);
                    connection.setReadTimeout(25000);
                    connection.setInstanceFollowRedirects(true);
                    connection.setRequestProperty("User-Agent", "TeacherApps/1.0 (Android)");
                    if (headersJson != null && !headersJson.isEmpty()) {
                        JSONObject headers = new JSONObject(headersJson);
                        Iterator<String> names = headers.keys();
                        while (names.hasNext()) {
                            String name = names.next();
                            connection.setRequestProperty(name, headers.getString(name));
                        }
                    }
                    int status = connection.getResponseCode();
                    InputStream in = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    if (in != null) {
                        byte[] buffer = new byte[16384];
                        int read;
                        while ((read = in.read(buffer)) > 0) {
                            out.write(buffer, 0, read);
                            if (out.size() > 8 * 1024 * 1024) throw new IllegalStateException("The file is too large");
                        }
                        in.close();
                    }
                    reply.put("status", status);
                    reply.put("type", connection.getContentType() == null ? "" : connection.getContentType());
                    reply.put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
                } catch (Exception e) {
                    try {
                        reply = new JSONObject();
                        reply.put("error", String.valueOf(e.getMessage()));
                    } catch (JSONException ignored) {
                        // reply stays empty: the page treats it as a failed download
                    }
                } finally {
                    if (connection != null) connection.disconnect();
                }
                final String script = "window.__androidHttp && window.__androidHttp(" + JSONObject.quote(requestId) + "," + reply + ")";
                runOnUiThread(() -> {
                    if (webView != null) webView.evaluateJavascript(script, null);
                });
            }).start();
        }

        /**
         * Hands a file straight to another teacher app on this phone (ILAW Planner to Classroom Quiz and back).
         * Returns "ok", or "not-installed" when that app is not on the phone.
         */
        @JavascriptInterface
        public String sendToApp(String packageName, String fileName, String mimeType, String text) {
            try {
                File dir = SharedFilesProvider.folder(MainActivity.this);
                if (!dir.exists() && !dir.mkdirs()) return "error: no folder";
                File[] old = dir.listFiles();
                if (old != null) for (File f : old) if (System.currentTimeMillis() - f.lastModified() > 3600_000L) f.delete();
                String name = cleanFileName(fileName).replace("/", "-");
                File file = new File(dir, name);
                try (FileOutputStream out = new FileOutputStream(file)) {
                    out.write(text.getBytes(StandardCharsets.UTF_8));
                }
                Uri uri = Uri.parse("content://" + getPackageName() + ".files/" + Uri.encode(name));
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setClassName(packageName, "app.teacherapps.shell.MainActivity");
                send.setType(mimeType == null || mimeType.isEmpty() ? "application/json" : mimeType);
                send.putExtra(Intent.EXTRA_STREAM, uri);
                send.putExtra(Intent.EXTRA_TITLE, name);
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivity(send);
                return "ok";
            } catch (ActivityNotFoundException e) {
                return "not-installed";
            } catch (Exception e) {
                Log.e(TAG, "Sending to another app failed", e);
                return "error: " + e.getMessage();
            }
        }

        /** The file another app sent ({"name","text"} as JSON), once; "" when there is none. */
        @JavascriptInterface
        public String takeIncoming() {
            String x = incoming;
            incoming = null;
            return x == null ? "" : x;
        }

        @JavascriptInterface
        public void saveFile(String base64, String fileName, String mimeType) {
            final byte[] bytes = decode(base64);
            if (bytes == null) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this,
                        "Could not save the file.", Toast.LENGTH_LONG).show());
                return;
            }
            String name = cleanFileName(fileName);
            String mime = mimeType == null || mimeType.isEmpty() ? guessMime(name) : mimeType;
            runOnUiThread(() -> saveToDownloads(bytes, name, mime));
        }
    }

    private static byte[] decode(String base64) {
        try {
            return Base64.decode(base64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static String cleanFileName(String name) {
        String clean = name == null ? "" : name.replaceAll("[\\\\/:*?\"<>|]", "-").trim();
        return clean.isEmpty() ? "download" : clean;
    }

    private static String guessMime(String name) {
        int dot = name.lastIndexOf('.');
        if (dot >= 0) {
            String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(
                    name.substring(dot + 1).toLowerCase());
            if (mime != null) return mime;
        }
        return "application/octet-stream";
    }

    private void saveToDownloads(byte[] bytes, String name, String mime) {
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new IllegalStateException("Downloads folder unavailable");
                try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                    if (out == null) throw new IllegalStateException("Could not open file");
                    out.write(bytes);
                }
                showSaved(name, uri, mime);
            } else {
                if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                        != PackageManager.PERMISSION_GRANTED) {
                    pendingBytes = bytes;
                    pendingName = name;
                    pendingMime = mime;
                    requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQUEST_STORAGE);
                    return;
                }
                File folder = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!folder.exists() && !folder.mkdirs()) throw new IllegalStateException("No Downloads folder");
                File file = uniqueFile(folder, name);
                try (FileOutputStream out = new FileOutputStream(file)) {
                    out.write(bytes);
                }
                MediaScannerConnection.scanFile(this, new String[]{file.getAbsolutePath()},
                        new String[]{mime}, null);
                Toast.makeText(this, "Saved to Downloads: " + file.getName(), Toast.LENGTH_LONG).show();
            }
        } catch (Exception e) {
            Log.e(TAG, "Saving failed", e);
            Toast.makeText(this, "Could not save the file: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private static File uniqueFile(File folder, String name) {
        File file = new File(folder, name);
        int dot = name.lastIndexOf('.');
        String base = dot > 0 ? name.substring(0, dot) : name;
        String extension = dot > 0 ? name.substring(dot) : "";
        for (int i = 1; file.exists(); i++) {
            file = new File(folder, base + " (" + i + ")" + extension);
        }
        return file;
    }

    private void showSaved(String name, Uri uri, String mime) {
        new AlertDialog.Builder(this)
                .setTitle("Saved to Downloads")
                .setMessage(name)
                .setPositiveButton("Open", (d, w) -> {
                    Intent view = new Intent(Intent.ACTION_VIEW);
                    view.setDataAndType(uri, mime);
                    view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    try {
                        startActivity(view);
                    } catch (ActivityNotFoundException e) {
                        Toast.makeText(this, "No app on this phone can open this file.", Toast.LENGTH_LONG).show();
                    }
                })
                .setNeutralButton("Share", (d, w) -> {
                    Intent send = new Intent(Intent.ACTION_SEND);
                    send.setType(mime);
                    send.putExtra(Intent.EXTRA_STREAM, uri);
                    send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    try {
                        startActivity(Intent.createChooser(send, "Share " + name));
                    } catch (ActivityNotFoundException e) {
                        Toast.makeText(this, "No app can share this file.", Toast.LENGTH_LONG).show();
                    }
                })
                .setNegativeButton("Close", null)
                .show();
    }

    // ---------- Activity lifecycle ----------

    @Override
    public void onBackPressed() {
        // Android 12 and older.
        goBackOrLeave();
    }

    /**
     * Back button: a page that keeps its own screens (window.__appBack) goes back one screen
     * and answers true, or answers false on its first screen, and then the app is left.
     * Other pages go back in their history.
     */
    private void goBackOrLeave() {
        if (webView == null) {
            moveTaskToBack(true);
            return;
        }
        webView.evaluateJavascript(
                "(function(){try{if(typeof window.__appBack!=='function')return 'none';return window.__appBack()?'in':'out'}catch(e){return 'none'}})()",
                v -> {
                    if ("\"in\"".equals(v)) return;
                    if (!"\"out\"".equals(v) && webView.canGoBack()) webView.goBack();
                    else moveTaskToBack(true);
                });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        receiveFile(intent);
    }

    /** Reads a file sent by another teacher app and gives it to the page (now, or when it asks). */
    private void receiveFile(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        final Uri uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        if (uri == null) return;
        final String title = intent.getStringExtra(Intent.EXTRA_TITLE);
        intent.setAction(Intent.ACTION_MAIN); // read it only once, even after the screen turns
        new Thread(() -> {
            try {
                String name = title;
                if (name == null) {
                    try (Cursor c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                        if (c != null && c.moveToFirst()) name = c.getString(0);
                    } catch (RuntimeException ignored) {
                        // the name is only shown to the teacher
                    }
                }
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                try (InputStream in = getContentResolver().openInputStream(uri)) {
                    if (in == null) throw new IllegalStateException("Could not open the file");
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        if (out.size() > 40 * 1024 * 1024) throw new IllegalStateException("The file is too large");
                    }
                }
                JSONObject o = new JSONObject();
                o.put("name", name == null ? "file.json" : name);
                o.put("text", new String(out.toByteArray(), StandardCharsets.UTF_8));
                incoming = o.toString();
                runOnUiThread(this::offerIncoming);
            } catch (Exception e) {
                Log.e(TAG, "Receiving a file failed", e);
                runOnUiThread(() -> Toast.makeText(this, "Could not open the file that was sent: " + e.getMessage(), Toast.LENGTH_LONG).show());
            }
        }, "receive-file").start();
    }

    /** If the page is already open, gives it the file now; otherwise the page takes it when it starts. */
    private void offerIncoming() {
        if (webView == null || incoming == null) return;
        webView.evaluateJavascript("(function(){if(!window.__androidIncoming||!window.AndroidBridge)return false;"
                + "var x=window.AndroidBridge.takeIncoming();if(!x)return true;var o=JSON.parse(x);"
                + "window.__androidIncoming(o.name,o.text);return true})()", null);
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    protected void onPause() {
        if (localServer) QuizService.appHidden();
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
        // If the class was stopped from the notification, opening the app starts it again.
        if (localServer && !QuizService.isRunning()) QuizService.start(this);
        if (localServer) QuizService.appShown(this);
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
