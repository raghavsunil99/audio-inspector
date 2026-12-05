package com.local.audioinspector;

import android.content.Context;
import android.net.wifi.WifiManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.cert.X509Certificate;
import java.util.Iterator;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

/**
 * Local-network primitives for the shared engine:
 *  - http:   plain HTTP to Sonos speakers (port 1400)
 *  - ssdp:   UDP multicast discovery (Sonos + LG)
 *  - ws*:    WebSocket to the LG TV, which uses a self-signed certificate
 *
 * Every call is restricted to private LAN addresses, so certificate checks are only
 * relaxed for devices on the user's own network.
 */
@CapacitorPlugin(name = "NetBridge")
public class NetBridgePlugin extends Plugin {

    private final ExecutorService pool = Executors.newCachedThreadPool();
    private final Map<String, WebSocket> sockets = new ConcurrentHashMap<>();
    private OkHttpClient lanTlsClient;

    // ---- helpers -------------------------------------------------------------

    private static boolean isPrivateHost(String host) {
        try {
            InetAddress a = InetAddress.getByName(host);
            return a.isSiteLocalAddress() || a.isLinkLocalAddress() || a.isLoopbackAddress();
        } catch (Exception e) {
            return false;
        }
    }

    private synchronized OkHttpClient lanTls() throws Exception {
        if (lanTlsClient != null) return lanTlsClient;
        X509TrustManager trustLan = new X509TrustManager() {
            public void checkClientTrusted(X509Certificate[] c, String a) {}
            public void checkServerTrusted(X509Certificate[] c, String a) {}
            public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
        };
        SSLContext ssl = SSLContext.getInstance("TLS");
        ssl.init(null, new TrustManager[]{trustLan}, null);
        lanTlsClient = new OkHttpClient.Builder()
                .sslSocketFactory(ssl.getSocketFactory(), trustLan)
                .hostnameVerifier((h, s) -> isPrivateHost(h))
                .pingInterval(10, TimeUnit.SECONDS)
                .readTimeout(0, TimeUnit.MILLISECONDS)
                .build();
        return lanTlsClient;
    }

    // ---- HTTP ----------------------------------------------------------------

    @PluginMethod
    public void http(PluginCall call) {
        pool.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(call.getString("url"));
                if (!isPrivateHost(url.getHost())) { call.reject("Only local-network hosts are allowed"); return; }
                int timeout = call.getInt("timeoutMs", 5000);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod(call.getString("method", "GET"));
                conn.setConnectTimeout(timeout);
                conn.setReadTimeout(timeout);
                JSObject headers = call.getObject("headers", new JSObject());
                Iterator<String> keys = headers.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    conn.setRequestProperty(k, headers.getString(k));
                }
                String body = call.getString("body");
                if (body != null) {
                    conn.setDoOutput(true);
                    try (OutputStream os = conn.getOutputStream()) {
                        os.write(body.getBytes(StandardCharsets.UTF_8));
                    }
                }
                int status = conn.getResponseCode();
                InputStream in = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                if (in != null) {
                    byte[] buf = new byte[8192];
                    int n;
                    while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    in.close();
                }
                JSObject ret = new JSObject();
                ret.put("status", status);
                ret.put("body", out.toString("UTF-8"));
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(e.getClass().getSimpleName() + ": " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    /** Small binary GET (TV app icons) over HTTPS to a LAN device with a self-signed certificate. */
    @PluginMethod
    public void httpBinary(PluginCall call) {
        pool.execute(() -> {
            try {
                String url = call.getString("url");
                if (!isPrivateHost(new URI(url).getHost())) { call.reject("Only local-network hosts are allowed"); return; }
                int timeout = call.getInt("timeoutMs", 5000);
                OkHttpClient client = lanTls().newBuilder()
                        .connectTimeout(timeout, TimeUnit.MILLISECONDS)
                        .readTimeout(timeout, TimeUnit.MILLISECONDS)
                        .pingInterval(0, TimeUnit.MILLISECONDS)
                        .build();
                try (Response res = client.newCall(new Request.Builder().url(url).build()).execute()) {
                    byte[] bytes = res.body() != null ? res.body().bytes() : new byte[0];
                    if (bytes.length > 2 * 1024 * 1024) { call.reject("File too large"); return; }
                    JSObject ret = new JSObject();
                    ret.put("status", res.code());
                    ret.put("contentType", res.header("Content-Type", "application/octet-stream"));
                    ret.put("base64", android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP));
                    call.resolve(ret);
                }
            } catch (Exception e) {
                call.reject(e.getClass().getSimpleName() + ": " + e.getMessage());
            }
        });
    }

    /** One UDP datagram to each address (Wake-on-LAN). */
    @PluginMethod
    public void udpBroadcast(PluginCall call) {
        pool.execute(() -> {
            try (DatagramSocket sock = new DatagramSocket()) {
                String hex = call.getString("hex", "");
                int port = call.getInt("port", 9);
                byte[] data = new byte[hex.length() / 2];
                for (int i = 0; i < data.length; i++) data[i] = (byte) Integer.parseInt(hex.substring(2 * i, 2 * i + 2), 16);
                sock.setBroadcast(true);
                JSArray addresses = call.getArray("addresses", new JSArray());
                for (int i = 0; i < addresses.length(); i++) {
                    InetAddress a = InetAddress.getByName(addresses.getString(i));
                    if (!(a.isSiteLocalAddress() || "255.255.255.255".equals(a.getHostAddress()))) continue;
                    sock.send(new DatagramPacket(data, data.length, a, port));
                }
                call.resolve();
            } catch (Exception e) {
                call.reject("UDP send failed: " + e.getMessage());
            }
        });
    }

    // ---- SSDP ----------------------------------------------------------------

    @PluginMethod
    public void ssdp(PluginCall call) {
        pool.execute(() -> {
            String st = call.getString("st", "ssdp:all");
            int timeoutMs = call.getInt("timeoutMs", 3000);
            WifiManager wifi = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            WifiManager.MulticastLock lock = wifi != null ? wifi.createMulticastLock("audio-inspector-ssdp") : null;
            JSArray replies = new JSArray();
            try (DatagramSocket sock = new DatagramSocket(null)) {
                if (lock != null) lock.acquire();
                sock.setReuseAddress(true);
                sock.bind(new InetSocketAddress(0));
                byte[] msg = ("M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: "
                        + st + "\r\n\r\n").getBytes(StandardCharsets.UTF_8);
                InetAddress group = InetAddress.getByName("239.255.255.250");
                sock.send(new DatagramPacket(msg, msg.length, group, 1900));
                long end = System.currentTimeMillis() + timeoutMs;
                boolean resent = false;
                byte[] buf = new byte[4096];
                while (true) {
                    long left = end - System.currentTimeMillis();
                    if (left <= 0) break;
                    if (!resent && left < timeoutMs - 400) {
                        sock.send(new DatagramPacket(msg, msg.length, group, 1900));
                        resent = true;
                    }
                    sock.setSoTimeout((int) Math.max(1, Math.min(left, 400)));
                    DatagramPacket p = new DatagramPacket(buf, buf.length);
                    try {
                        sock.receive(p);
                    } catch (SocketTimeoutException t) {
                        continue;
                    }
                    String text = new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8);
                    JSObject headers = new JSObject();
                    String[] lines = text.split("\r?\n");
                    for (int i = 1; i < lines.length; i++) {
                        int c = lines[i].indexOf(':');
                        if (c > 0) headers.put(lines[i].substring(0, c).trim().toLowerCase(), lines[i].substring(c + 1).trim());
                    }
                    JSObject r = new JSObject();
                    r.put("ip", p.getAddress().getHostAddress());
                    r.put("headers", headers);
                    replies.put(r);
                }
                JSObject ret = new JSObject();
                ret.put("replies", replies);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("SSDP failed: " + e.getMessage());
            } finally {
                if (lock != null && lock.isHeld()) lock.release();
            }
        });
    }

    // ---- WebSocket -----------------------------------------------------------

    @PluginMethod
    public void wsOpen(PluginCall call) {
        try {
            String url = call.getString("url");
            URI uri = new URI(url);
            if (!isPrivateHost(uri.getHost())) { call.reject("Only local-network hosts are allowed"); return; }
            int timeoutMs = call.getInt("timeoutMs", 5000);
            OkHttpClient client = lanTls().newBuilder().connectTimeout(timeoutMs, TimeUnit.MILLISECONDS).build();
            String id = UUID.randomUUID().toString();
            AtomicBoolean settled = new AtomicBoolean(false);
            client.newWebSocket(new Request.Builder().url(url).build(), new WebSocketListener() {
                @Override public void onOpen(WebSocket ws, Response response) {
                    sockets.put(id, ws);
                    if (settled.compareAndSet(false, true)) {
                        JSObject ret = new JSObject();
                        ret.put("id", id);
                        call.resolve(ret);
                    }
                }
                @Override public void onMessage(WebSocket ws, String text) {
                    JSObject e = new JSObject();
                    e.put("id", id);
                    e.put("data", text);
                    notifyListeners("wsMessage", e);
                }
                @Override public void onClosing(WebSocket ws, int code, String reason) {
                    ws.close(1000, null);
                }
                @Override public void onClosed(WebSocket ws, int code, String reason) {
                    closed(id, code + " " + reason);
                }
                @Override public void onFailure(WebSocket ws, Throwable t, Response response) {
                    if (settled.compareAndSet(false, true)) call.reject("WebSocket failed: " + t.getMessage());
                    else closed(id, "failure: " + t.getMessage());
                }
            });
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    private void closed(String id, String reason) {
        if (sockets.remove(id) == null) return;
        JSObject e = new JSObject();
        e.put("id", id);
        e.put("reason", reason);
        notifyListeners("wsClose", e);
    }

    @PluginMethod
    public void wsSend(PluginCall call) {
        WebSocket ws = sockets.get(call.getString("id"));
        if (ws == null) { call.reject("socket closed"); return; }
        ws.send(call.getString("data", ""));
        call.resolve();
    }

    @PluginMethod
    public void wsClose(PluginCall call) {
        String id = call.getString("id");
        WebSocket ws = sockets.get(id);
        if (ws != null) {
            ws.close(1000, null);
            closed(id, "closed by app");
        }
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        for (WebSocket ws : sockets.values()) ws.cancel();
        sockets.clear();
        pool.shutdownNow();
    }
}
