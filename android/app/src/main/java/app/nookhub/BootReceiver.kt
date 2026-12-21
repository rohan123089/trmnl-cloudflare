package app.nookhub

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        if (RelayService.prefs(c).getBoolean("wanted", false)) {
            try { RelayService.start(c) } catch (_: Exception) {}
        }
    }
}
