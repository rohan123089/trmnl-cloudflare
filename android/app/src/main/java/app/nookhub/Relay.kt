package app.nookhub

import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket
import java.net.URL
import java.net.URLDecoder
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/** Plain-HTTP server for old devices (Nook). Talks HTTPS upstream. Mirrors relay/server.mjs. */
class Relay(private val configJson: () -> String) {
    class Dev(val name: String, val upstream: String, val upstreamToken: String, val accessToken: String) {
        @Volatile var filename = ""
        @Volatile var image: ByteArray? = null
        @Volatile var refresh = 3600
        @Volatile var lastOk = 0L
        @Volatile var lastError = ""
        @Volatile var lastSeen = 0L
    }

    @Volatile private var server: ServerSocket? = null
    private val pool = Executors.newCachedThreadPool()
    private val devs = ConcurrentHashMap<String, Dev>()
    @Volatile var port = 2300
    @Volatile var error = ""

    private val whitePng = android.util.Base64.decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO5W2fQAAAAASUVORK5CYII=",
        android.util.Base64.DEFAULT
    )

    private fun load() {
        val cfg = JSONObject(configJson())
        port = cfg.optInt("port", 2300)
        val arr = cfg.optJSONArray("devices") ?: JSONArray()
        val keep = HashSet<String>()
        for (i in 0 until arr.length()) {
            val o = arr.getJSONObject(i)
            val name = o.optString("name").ifBlank { "device${i + 1}" }
            keep.add(name)
            val old = devs[name]
            val d = Dev(name, o.optString("upstream").trimEnd('/'), o.optString("upstreamToken"), o.optString("accessToken"))
            if (old != null && old.upstream == d.upstream) { // keep cached picture across reloads
                d.filename = old.filename; d.image = old.image; d.refresh = old.refresh; d.lastOk = old.lastOk
            }
            devs[name] = d
        }
        devs.keys.filter { it !in keep }.forEach { devs.remove(it) }
    }

    fun reload() { try { load() } catch (e: Exception) { error = "config: ${e.message}" } }

    fun isRunning() = server?.isClosed == false

    fun start() {
        if (isRunning()) return
        reload()
        try {
            val s = ServerSocket(port, 50, InetAddress.getByName("0.0.0.0"))
            server = s
            error = ""
            pool.execute {
                devs.values.forEach { d -> pool.execute { try { sync(d) } catch (e: Exception) { d.lastError = e.message ?: "error" } } }
                while (!s.isClosed) {
                    try { val c = s.accept(); pool.execute { handle(c) } } catch (_: Exception) { break }
                }
            }
        } catch (e: Exception) { error = "cannot listen on $port: ${e.message}" }
    }

    fun stop() { try { server?.close() } catch (_: Exception) {}; server = null }

    fun lanIps(): List<String> = try {
        NetworkInterface.getNetworkInterfaces().toList().filter { it.isUp && !it.isLoopback }
            .flatMap { it.inetAddresses.toList() }.filter { !it.isLoopbackAddress && it.address.size == 4 }.map { it.hostAddress ?: "" }
    } catch (_: Exception) { emptyList() }

    fun statusJson(): String {
        val o = JSONObject()
        o.put("running", isRunning()); o.put("port", port); o.put("error", error)
        o.put("addresses", JSONArray(lanIps().map { "http://$it:$port" }))
        val a = JSONArray()
        val now = System.currentTimeMillis()
        devs.values.sortedBy { it.name }.forEach { d ->
            a.put(JSONObject().put("name", d.name).put("picture", d.filename)
                .put("syncedAgoSec", if (d.lastOk == 0L) -1 else (now - d.lastOk) / 1000)
                .put("deviceSeenAgoSec", if (d.lastSeen == 0L) -1 else (now - d.lastSeen) / 1000)
                .put("error", d.lastError))
        }
        o.put("devices", a)
        return o.toString()
    }

    private fun http(url: String, token: String?, maxBytes: Int = 20_000_000): ByteArray {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 10000; c.readTimeout = 20000
        if (token != null) c.setRequestProperty("Access-Token", token)
        if (c.responseCode !in 200..299) throw RuntimeException("HTTP ${c.responseCode}")
        val out = ByteArrayOutputStream()
        BufferedInputStream(c.inputStream).use { i ->
            val buf = ByteArray(8192)
            while (true) { val n = i.read(buf); if (n < 0) break; out.write(buf, 0, n); if (out.size() > maxBytes) throw RuntimeException("too large") }
        }
        return out.toByteArray()
    }

    private fun sync(d: Dev) {
        val j = JSONObject(String(http("${d.upstream}/api/display", d.upstreamToken)))
        d.refresh = j.optInt("refresh_rate", d.refresh).takeIf { it > 0 } ?: d.refresh
        val fn = j.optString("filename")
        if (fn != d.filename || d.image == null) {
            d.image = http(j.getString("image_url"), null)
            d.filename = fn
        }
        d.lastOk = System.currentTimeMillis(); d.lastError = ""
    }

    private fun pick(token: String): Dev? {
        val list = devs.values.toList()
        if (token.isNotEmpty()) list.firstOrNull { it.accessToken.isNotEmpty() && it.accessToken == token }?.let { return it }
        if (list.size == 1) return list[0] // single device: accept whatever token the Nook has
        return list.firstOrNull { it.accessToken.isEmpty() && token.isEmpty() }
    }

    private fun respond(s: Socket, code: Int, body: ByteArray, type: String) {
        val head = "HTTP/1.1 $code OK\r\nContent-Type: $type\r\nContent-Length: ${body.size}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n"
        s.getOutputStream().apply { write(head.toByteArray()); write(body); flush() }
    }

    private fun handle(s: Socket) {
        try {
            s.soTimeout = 15000
            val r = s.getInputStream().bufferedReader(Charsets.ISO_8859_1)
            val first = r.readLine() ?: return
            val headers = HashMap<String, String>()
            while (true) { val l = r.readLine() ?: break; if (l.isEmpty()) break; val i = l.indexOf(':'); if (i > 0) headers[l.substring(0, i).trim().lowercase()] = l.substring(i + 1).trim() }
            val target = first.split(" ").getOrNull(1) ?: "/"
            val path = target.substringBefore('?')
            val host = headers["host"] ?: "${lanIps().firstOrNull() ?: "localhost"}:$port"
            val json = "application/json"
            when {
                path == "/api/display" -> {
                    val d = pick(headers["access-token"] ?: "")
                    if (d == null) { respond(s, 401, """{"status":401,"error":"unknown access token"}""".toByteArray(), json); return }
                    d.lastSeen = System.currentTimeMillis()
                    try { sync(d) } catch (e: Exception) { d.lastError = e.message ?: "error" }
                    val o = JSONObject().put("status", 0).put("image_url", "http://$host/image/${java.net.URLEncoder.encode(d.name, "UTF-8")}.png")
                        .put("filename", d.filename.ifEmpty { "none" }).put("refresh_rate", d.refresh)
                        .put("reset_firmware", false).put("update_firmware", false).put("firmware_url", JSONObject.NULL)
                        .put("special_function", "none").put("maximum_compatibility", false).put("temperature_profile", "default")
                    respond(s, 200, o.toString().toByteArray(), json)
                }
                path.startsWith("/image/") && path.endsWith(".png") -> {
                    val name = URLDecoder.decode(path.removePrefix("/image/").removeSuffix(".png"), "UTF-8")
                    val d = devs[name]
                    if (d == null) respond(s, 404, """{"error":"no such device"}""".toByteArray(), json)
                    else respond(s, 200, d.image ?: whitePng, "image/png")
                }
                path == "/api/log" || path == "/api/logs" -> respond(s, 200, """{"status":200}""".toByteArray(), json)
                path == "/health" || path == "/" -> respond(s, 200, statusJson().toByteArray(), json)
                else -> respond(s, 404, """{"error":"not found"}""".toByteArray(), json)
            }
        } catch (_: Exception) {
        } finally { try { s.close() } catch (_: Exception) {} }
    }
}
