package app.everyday.familybridge.preview;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

public final class PreviewActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String CONTENT_POLICY = "default-src 'none'; script-src 'self'; "
            + "script-src-attr 'unsafe-inline'; style-src 'unsafe-inline'; "
            + "img-src 'self' data:; base-uri 'none'; form-action 'none'";

    @Override
    public void onCreate(Bundle savedState) {
        super.onCreate(savedState);
        WebView view = new WebView(this);
        view.getSettings().setJavaScriptEnabled(true);
        view.getSettings().setDomStorageEnabled(true);
        view.getSettings().setAllowFileAccess(false);
        view.getSettings().setAllowContentAccess(false);
        view.getSettings().setBlockNetworkLoads(true);
        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !isLocal(request.getUrl());
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (isLocal(url) && "GET".equals(request.getMethod())) {
                    String path = url.getPath();
                    if ("/".equals(path)) return asset("index.html", "text/html");
                    if ("/client.js".equals(path)) return asset("client.js", "text/javascript");
                    if ("/config.js".equals(path)) return asset("preview-config.js", "text/javascript");
                }
                return missing();
            }
        });
        setContentView(view);
        view.loadUrl("https://" + HOST + "/");
    }

    private static boolean isLocal(Uri url) {
        return "https".equals(url.getScheme()) && HOST.equals(url.getHost()) && url.getPort() == -1;
    }

    private WebResourceResponse asset(String path, String mime) {
        try {
            return new WebResourceResponse(mime, "UTF-8", 200, "OK",
                    Collections.singletonMap("Content-Security-Policy", CONTENT_POLICY),
                    getAssets().open(path));
        } catch (IOException error) {
            return missing();
        }
    }

    private static WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }
}
