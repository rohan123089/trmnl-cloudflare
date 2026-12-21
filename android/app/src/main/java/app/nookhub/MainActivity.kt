package app.nookhub

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import org.json.JSONObject

class MainActivity : Activity() {
    private lateinit var web: WebView

    /** Bridge used by hub.html */
    inner class Hub {
        @JavascriptInterface fun getConfig(): String = RelayService.config(this@MainActivity)
        @JavascriptInterface fun saveConfig(json: String): Boolean = try {
            JSONObject(json); RelayService.prefs(this@MainActivity).edit().putString("config", json).apply()
            RelayService.relay?.reload(); true
        } catch (_: Exception) { false }
        @JavascriptInterface fun status(): String = (RelayService.relay ?: Relay { RelayService.config(this@MainActivity) }).let {
            if (RelayService.relay == null) {
                try { JSONObject().put("running", false).put("port", JSONObject(RelayService.config(this@MainActivity)).optInt("port", 2300))
                    .put("addresses", org.json.JSONArray(it.lanIps().map { ip -> "http://$ip:2300" })).put("devices", org.json.JSONArray()).toString() } catch (_: Exception) { "{}" }
            } else it.statusJson()
        }
        @JavascriptInterface fun startRelay() { runOnUiThread { RelayService.start(this@MainActivity) } }
        @JavascriptInterface fun stopRelay() { runOnUiThread { RelayService.stop(this@MainActivity) } }
        @JavascriptInterface fun batteryOk(): Boolean = getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(packageName)
        @JavascriptInterface fun fixBattery() { runOnUiThread {
            startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
        } }
        @JavascriptInterface fun workerUrl(): String = RelayService.prefs(this@MainActivity).getString("worker", "") ?: ""
        @JavascriptInterface fun setWorkerUrl(u: String) { RelayService.prefs(this@MainActivity).edit().putString("worker", u.trim().trimEnd('/')).apply() }
        @JavascriptInterface fun copy(text: String) {
            runOnUiThread { (getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager)
                .setPrimaryClip(android.content.ClipData.newPlainText("nookhub", text)) }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)

        web = WebView(this)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.webViewClient = WebViewClient()
        web.addJavascriptInterface(Hub(), "Hub")

        fun tab(label: String, onClick: () -> Unit) = Button(this).apply {
            text = label; setOnClickListener { onClick() }
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            addView(tab("Devices") { web.loadUrl("file:///android_asset/hub.html") })
            addView(tab("Boards") { openBoards() })
        }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(web, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
            addView(bar)
        }
        setContentView(root)
        web.loadUrl("file:///android_asset/hub.html")
        if (RelayService.prefs(this).getBoolean("wanted", false) && RelayService.relay == null) RelayService.start(this)
    }

    private fun openBoards() {
        val w = RelayService.prefs(this).getString("worker", "") ?: ""
        if (w.isBlank()) web.loadUrl("file:///android_asset/hub.html#needworker") else web.loadUrl("$w/app")
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() { if (web.canGoBack()) web.goBack() else super.onBackPressed() }
}
