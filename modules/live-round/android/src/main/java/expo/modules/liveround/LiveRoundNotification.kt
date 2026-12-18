package expo.modules.liveround

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject

/**
 * Notificación fija de la vuelta en vivo: hoyo, par, golpes y cómo viene la vuelta,
 * con botones −1 / +1 / siguiente hoyo. Se ve y se usa con el teléfono bloqueado.
 */
object LiveRoundNotification {
  private const val CHANNEL_ID = "fore_live_round"
  private const val NOTIFICATION_ID = 4242

  const val ACTION_MINUS = "expo.modules.liveround.MINUS"
  const val ACTION_PLUS = "expo.modules.liveround.PLUS"
  const val ACTION_NEXT = "expo.modules.liveround.NEXT"

  private fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return
    // Importancia baja: aparece fija y en la pantalla bloqueada, pero sin sonar ni vibrar.
    val channel = NotificationChannel(CHANNEL_ID, "Vuelta en vivo", NotificationManager.IMPORTANCE_LOW).apply {
      description = "Cargar los golpes de la vuelta desde la pantalla bloqueada"
      setShowBadge(false)
      lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
    }
    manager.createNotificationChannel(channel)
  }

  private fun actionIntent(context: Context, action: String, requestCode: Int): PendingIntent {
    val intent = Intent(context, LiveRoundReceiver::class.java).setAction(action)
    return PendingIntent.getBroadcast(
      context,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  private fun openAppIntent(context: Context): PendingIntent? {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(
      context,
      0,
      launch,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  private fun formatVsPar(n: Int): String = when {
    n == 0 -> "E"
    n > 0 -> "+$n"
    else -> "$n"
  }

  @SuppressLint("MissingPermission")
  fun show(context: Context, state: JSONObject) {
    // Android 13+: sin permiso no se puede mostrar; la app lo pide al empezar la vuelta.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    ) {
      return
    }
    ensureChannel(context)

    val pars = state.getJSONArray("pars")
    val scores = state.getJSONArray("scores")
    val hole = state.getInt("hole")
    val maxHole = state.optInt("maxHole", hole)
    val par = pars.getInt(hole)
    val score = scores.getInt(hole)

    var totalScore = 0
    var totalPar = 0
    for (i in 0..maxHole) {
      totalScore += scores.getInt(i)
      totalPar += pars.getInt(i)
    }
    val nueve = if (hole < 9) state.optString("frontLabel", "Ida") else state.optString("backLabel", "Vuelta")
    val golpes = if (score == 1) "1 golpe" else "$score golpes"

    val builder = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(R.drawable.fore_notification_icon)
      .setContentTitle("Hoyo ${hole + 1} · Par $par · $golpes")
      .setContentText("$nueve · Llevás ${formatVsPar(totalScore - totalPar)} ($totalScore golpes)")
      .setSubText("${state.optString("clubName")} · ${state.optString("courseName")}")
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setShowWhen(false)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setCategory(NotificationCompat.CATEGORY_STATUS)
      .addAction(0, "−1", actionIntent(context, ACTION_MINUS, 1))
      .addAction(0, "+1", actionIntent(context, ACTION_PLUS, 2))

    val openApp = openAppIntent(context)
    if (openApp != null) builder.setContentIntent(openApp)
    if (hole < 17) {
      builder.addAction(0, "Hoyo ${hole + 2} ▶", actionIntent(context, ACTION_NEXT, 3))
    } else if (openApp != null) {
      builder.addAction(0, "Terminar", openApp)
    }

    NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, builder.build())
  }

  fun cancel(context: Context) {
    NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
  }
}
