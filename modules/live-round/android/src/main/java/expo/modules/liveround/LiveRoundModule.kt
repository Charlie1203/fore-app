package expo.modules.liveround

import android.content.Context
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

/**
 * Puente con la app (JavaScript): la app le pasa la vuelta en cada cambio, la lee
 * al volver a primer plano (por si se cargó algo desde la notificación) y la corta
 * al publicar o abandonar.
 */
class LiveRoundModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("LiveRound")

    // Guarda la vuelta y muestra/actualiza la notificación.
    Function("update") { stateJson: String ->
      val state = JSONObject(stateJson)
      LiveRoundStore.write(context, state)
      LiveRoundNotification.show(context, state)
    }

    // La vuelta como la dejó el último que la tocó (app o notificación), o null.
    Function("getState") {
      LiveRoundStore.read(context)?.toString()
    }

    // Vuelta publicada o abandonada: se borra y se saca la notificación.
    Function("stop") {
      LiveRoundStore.clear(context)
      LiveRoundNotification.cancel(context)
    }
  }
}
