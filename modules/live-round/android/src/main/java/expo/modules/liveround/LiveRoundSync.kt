package expo.modules.liveround

import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Sube la vuelta a Supabase desde la notificación, sin abrir la app, cuando está
 * vinculada a un torneo (para el leaderboard en vivo). Usa la función
 * push_live_round con la clave propia de la vuelta (state.sync.token): la
 * notificación no tiene la sesión del usuario.
 * Sin señal falla en silencio: cuando la app vuelve a primer plano levanta el
 * estado de la notificación y lo sube ella.
 */
object LiveRoundSync {
  private const val TAG = "ForeLiveRound"

  fun push(state: JSONObject) {
    val sync = state.optJSONObject("sync") ?: return
    val url = sync.optString("url")
    val key = sync.optString("key")
    val token = sync.optString("token")
    if (url.isEmpty() || key.isEmpty() || token.isEmpty()) return

    val maxHole = state.optInt("maxHole", state.optInt("hole", 0))
    val body = JSONObject()
      .put("p_token", token)
      .put("p_scores", JSONArray(state.getJSONArray("scores").toString()))
      // Igual que hoyosJugados() en services/liveRounds.ts
      .put("p_thru", minOf(18, maxOf(1, maxHole + 1)))
      .put("p_updated_ms", state.optLong("updatedAt", System.currentTimeMillis()))

    var conn: HttpURLConnection? = null
    try {
      conn = (URL("$url/rest/v1/rpc/push_live_round").openConnection() as HttpURLConnection).apply {
        requestMethod = "POST"
        connectTimeout = 8000
        readTimeout = 8000
        doOutput = true
        setRequestProperty("apikey", key)
        setRequestProperty("Content-Type", "application/json")
      }
      conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
      val code = conn.responseCode
      if (code !in 200..299) Log.w(TAG, "push_live_round respondió $code")
    } catch (e: Exception) {
      Log.w(TAG, "push_live_round sin conexión: ${e.message}")
    } finally {
      conn?.disconnect()
    }
  }
}
