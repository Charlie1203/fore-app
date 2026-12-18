package expo.modules.liveround

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Recibe los toques en los botones de la notificación (−, +, hoyo anterior y siguiente). Corre aunque la app esté
 * cerrada: lee la vuelta del teléfono, la actualiza, la guarda y redibuja la
 * notificación. Cuando la app vuelve a primer plano, levanta estos cambios.
 */
class LiveRoundReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val state = LiveRoundStore.read(context)
    if (state == null) {
      // La vuelta ya se publicó o se abandonó: la notificación quedó colgada.
      LiveRoundNotification.cancel(context)
      return
    }
    val scores = state.getJSONArray("scores")
    val hole = state.getInt("hole")

    when (intent.action) {
      LiveRoundNotification.ACTION_PLUS -> scores.put(hole, scores.getInt(hole) + 1)
      LiveRoundNotification.ACTION_MINUS -> scores.put(hole, maxOf(1, scores.getInt(hole) - 1))
      LiveRoundNotification.ACTION_NEXT -> if (hole < 17) {
        val next = hole + 1
        state.put("hole", next)
        state.put("maxHole", maxOf(state.optInt("maxHole", hole), next))
      }
      LiveRoundNotification.ACTION_PREV -> if (hole > 0) {
        // Volver para corregir: los hoyos siguientes siguen jugados (maxHole no cambia).
        state.put("hole", hole - 1)
      }
      else -> return
    }
    state.put("updatedAt", System.currentTimeMillis())
    LiveRoundStore.write(context, state)
    LiveRoundNotification.show(context, state)

    // Vinculada a un torneo: subir el cambio. goAsync mantiene vivo el receiver
    // mientras termina la llamada (en segundo plano, nunca en el hilo principal).
    if (state.optJSONObject("sync") != null) {
      val pending = goAsync()
      Thread {
        try {
          LiveRoundSync.push(state)
        } finally {
          pending.finish()
        }
      }.start()
    }
  }
}
