package app.nookhub

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.net.wifi.WifiManager
import android.os.IBinder
import android.os.PowerManager

class RelayService : Service() {
    companion object {
        @Volatile var relay: Relay? = null
        fun prefs(c: Context) = c.getSharedPreferences("hub", Context.MODE_PRIVATE)
        const val DEFAULT_CONFIG = """{"port":2300,"devices":[]}"""
        fun config(c: Context): String = prefs(c).getString("config", DEFAULT_CONFIG) ?: DEFAULT_CONFIG
        fun start(c: Context) { prefs(c).edit().putBoolean("wanted", true).apply(); c.startForegroundService(Intent(c, RelayService::class.java)) }
        fun stop(c: Context) { prefs(c).edit().putBoolean("wanted", false).apply(); c.stopService(Intent(c, RelayService::class.java)) }
    }

    private var wake: PowerManager.WakeLock? = null
    private var wifi: WifiManager.WifiLock? = null

    override fun onCreate() {
        super.onCreate()
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("relay", "Relay", NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val n = Notification.Builder(this, "relay").setContentTitle("Nook Hub is serving your displays")
            .setContentText("Tap to open").setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
            .setContentIntent(open).setOngoing(true).build()
        startForeground(1, n)
        wake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nookhub:relay").apply { acquire() }
        @Suppress("DEPRECATION")
        wifi = (applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager)
            .createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "nookhub:wifi").apply { acquire() }
        val r = Relay { config(this) }
        relay = r
        r.start()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int) = START_STICKY

    override fun onDestroy() {
        relay?.stop(); relay = null
        wake?.let { if (it.isHeld) it.release() }
        wifi?.let { if (it.isHeld) it.release() }
        super.onDestroy()
    }

    override fun onBind(i: Intent?): IBinder? = null
}
