package expo.modules.liveround

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.view.View
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject

/**
 * Notificación fija de la vuelta en vivo, con diseño propio parecido a la pantalla en
 * vivo de la app (res/layout/live_round_*.xml): hoyo, par, golpes grandes con − y +,
 * resultado del hoyo, cómo viene la vuelta, y hoyo anterior / siguiente.
 * Se ve y se usa con el teléfono bloqueado.
 */
object LiveRoundNotification {
  private const val CHANNEL_ID = "fore_live_round"
  private const val NOTIFICATION_ID = 4242

  const val ACTION_MINUS = "expo.modules.liveround.MINUS"
  const val ACTION_PLUS = "expo.modules.liveround.PLUS"
  const val ACTION_NEXT = "expo.modules.liveround.NEXT"
  const val ACTION_PREV = "expo.modules.liveround.PREV"

  private val LIME = Color.parseColor("#C8E03A")
  private val WHITE = Color.parseColor("#F0F0F0")
  private val RED = Color.parseColor("#E07070")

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

  // Igual que nombreResultado() de components/VueltaEnVivo.tsx
  private fun nombreResultado(diff: Int): String = when {
    diff <= -3 -> "Albatross"
    diff == -2 -> "Eagle"
    diff == -1 -> "Birdie"
    diff == 0 -> "Par"
    diff == 1 -> "Bogey"
    diff == 2 -> "Doble bogey"
    else -> "+$diff"
  }

  private fun colorResultado(diff: Int): Int = when {
    diff <= 0 -> LIME
    diff == 1 -> WHITE
    else -> RED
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
    val diff = score - par

    // Cómo viene la vuelta: todos los hoyos jugados, igual que en la app.
    var totalScore = 0
    var totalPar = 0
    for (i in 0..maxHole) {
      totalScore += scores.getInt(i)
      totalPar += pars.getInt(i)
    }
    val vsPar = totalScore - totalPar
    val totalTexto = "Llevás ${formatVsPar(vsPar)}"
    val totalColor = if (vsPar <= 0) LIME else WHITE

    val nueve = if (hole < 9) state.optString("frontLabel", "Ida") else state.optString("backLabel", "Vuelta")
    val titulo = "Hoyo ${hole + 1} · Par $par"
    val cancha = "${state.optString("clubName")} · ${state.optString("courseName")}"
    val esUltimo = hole == 17

    val minus = actionIntent(context, ACTION_MINUS, 1)
    val plus = actionIntent(context, ACTION_PLUS, 2)
    val next = actionIntent(context, ACTION_NEXT, 3)
    val prev = actionIntent(context, ACTION_PREV, 4)
    val openApp = openAppIntent(context)
    // En el último hoyo, "siguiente" abre la app para terminar y publicar.
    val nextOrFinish = if (esUltimo) openApp ?: next else next

    // Achicada
    val collapsed = RemoteViews(context.packageName, R.layout.live_round_collapsed).apply {
      setTextViewText(R.id.lr_c_title, titulo)
      setTextViewText(R.id.lr_c_total, "$totalTexto · ${nombreResultado(diff)}")
      setTextColor(R.id.lr_c_total, totalColor)
      setTextViewText(R.id.lr_c_score, score.toString())
      setTextViewText(R.id.lr_c_next, if (esUltimo) "✓" else "▶")
      setOnClickPendingIntent(R.id.lr_c_minus, minus)
      setOnClickPendingIntent(R.id.lr_c_plus, plus)
      setOnClickPendingIntent(R.id.lr_c_next, nextOrFinish)
    }

    // Expandida
    val expanded = RemoteViews(context.packageName, R.layout.live_round_expanded).apply {
      setTextViewText(R.id.lr_e_nine, nueve.uppercase())
      setTextViewText(R.id.lr_e_course, cancha)
      setTextViewText(R.id.lr_e_title, titulo)
      setTextViewText(R.id.lr_e_score, score.toString())
      setTextViewText(R.id.lr_e_result, nombreResultado(diff))
      setTextColor(R.id.lr_e_result, colorResultado(diff))
      setTextViewText(R.id.lr_e_total, totalTexto)
      setTextColor(R.id.lr_e_total, totalColor)
      setOnClickPendingIntent(R.id.lr_e_minus, minus)
      setOnClickPendingIntent(R.id.lr_e_plus, plus)
      if (hole > 0) {
        setViewVisibility(R.id.lr_e_prev, View.VISIBLE)
        setTextViewText(R.id.lr_e_prev, "◀ Hoyo $hole")
        setOnClickPendingIntent(R.id.lr_e_prev, prev)
      } else {
        // En el hoyo 1 no hay anterior: se deja el lugar para que no se muevan los botones.
        setViewVisibility(R.id.lr_e_prev, View.INVISIBLE)
      }
      setTextViewText(R.id.lr_e_next, if (esUltimo) "Terminar ✓" else "Hoyo ${hole + 2} ▶")
      setOnClickPendingIntent(R.id.lr_e_next, nextOrFinish)
    }

    val builder = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(R.drawable.fore_notification_icon)
      // Texto común por si el teléfono no muestra el diseño propio (algunas pantallas bloqueadas).
      .setContentTitle("$titulo · $score golpes")
      .setContentText("$nueve · $totalTexto")
      .setSubText(cancha)
      .setStyle(NotificationCompat.DecoratedCustomViewStyle())
      .setCustomContentView(collapsed)
      .setCustomBigContentView(expanded)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setShowWhen(false)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setCategory(NotificationCompat.CATEGORY_STATUS)
    if (openApp != null) builder.setContentIntent(openApp)

    NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, builder.build())
  }

  fun cancel(context: Context) {
    NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
  }
}
