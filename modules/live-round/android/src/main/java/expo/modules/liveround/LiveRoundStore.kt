package expo.modules.liveround

import android.content.Context
import org.json.JSONObject

/**
 * Estado de la vuelta en vivo guardado en el teléfono (SharedPreferences), en el
 * mismo formato JSON que usa la app (services/vueltaEnCurso.ts):
 * { clubName, courseName, frontLabel, backLabel, pars[18], scores[18], hole, maxHole, startedAt, updatedAt }
 *
 * Lo escriben la app (cada cambio) y los botones de la notificación; el que tiene
 * el updatedAt más nuevo gana cuando la app vuelve a primer plano.
 */
object LiveRoundStore {
  private const val PREFS = "fore_live_round"
  private const val KEY = "state"

  fun read(context: Context): JSONObject? {
    val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null) ?: return null
    return try {
      JSONObject(raw)
    } catch (e: Exception) {
      null
    }
  }

  fun write(context: Context, state: JSONObject) {
    // commit (no apply): el receiver termina enseguida y el dato tiene que quedar escrito.
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, state.toString()).commit()
  }

  fun clear(context: Context) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(KEY).commit()
  }
}
