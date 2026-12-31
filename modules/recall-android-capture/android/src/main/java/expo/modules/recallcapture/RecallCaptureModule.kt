package expo.modules.recallcapture

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val SHARE_INTENT_EVENT = "onShareIntentReceived"

/**
 * Thread-safe bridge storing a cold-start share intent payload until JS consumes it,
 * and forwarding warm-start payloads to an active `RecallCaptureModule` instance.
 */
object ShareIntentStore {
  @Volatile
  private var pendingPayload: Map<String, Any?>? = null

  @Volatile
  private var eventListener: ((Map<String, Any?>) -> Unit)? = null

  fun setListener(listener: ((Map<String, Any?>) -> Unit)?) {
    eventListener = listener
  }

  fun storeOrEmit(payload: Map<String, Any?>) {
    val activeListener = eventListener
    if (activeListener != null) {
      activeListener.invoke(payload)
    } else {
      pendingPayload = payload
    }
  }

  @Synchronized
  fun consumePending(): Map<String, Any?>? {
    val current = pendingPayload
    pendingPayload = null
    return current
  }
}

/**
 * Expo Module exposing Android share-intent payloads (`ACTION_SEND` / `ACTION_SEND_MULTIPLE`)
 * to JavaScript under `RecallCaptureModule`.
 */
class RecallCaptureModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("RecallCaptureModule")

    Events(SHARE_INTENT_EVENT)

    OnCreate {
      ShareIntentStore.setListener { payload ->
        sendEvent(SHARE_INTENT_EVENT, payload)
      }
    }

    OnDestroy {
      ShareIntentStore.setListener(null)
    }

    AsyncFunction("consumeInitialShareIntent") {
      ShareIntentStore.consumePending()
    }
  }
}
