package expo.modules.recallcapture

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns

private const val MAX_SHARED_TEXT_LENGTH = 50_000
private const val MAX_MIME_TYPE_LENGTH = 128
private const val MAX_FILE_NAME_LENGTH = 255
private val ALLOWED_URI_SCHEMES = setOf("content", "file", "http", "https")

/**
 * Translucent receiver activity for Android `ACTION_SEND` and `ACTION_SEND_MULTIPLE` intents.
 * Validates scheme/size constraints, forwards the payload through `ShareIntentStore`,
 * and brings the main launcher activity to the foreground.
 */
class ShareIntentActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    handleShareIntent(intent)
    launchHostActivity()
    finish()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    handleShareIntent(intent)
    launchHostActivity()
    finish()
  }

  private fun handleShareIntent(intent: Intent?) {
    if (intent == null) return

    val payload = when (intent.action) {
      Intent.ACTION_SEND -> extractSingleSharePayload(intent)
      Intent.ACTION_SEND_MULTIPLE -> extractMultipleSharePayload(intent)
      else -> null
    } ?: return

    ShareIntentStore.storeOrEmit(payload)
  }

  private fun extractSingleSharePayload(intent: Intent): Map<String, Any?>? {
    val mimeType = intent.type?.take(MAX_MIME_TYPE_LENGTH)
    val streamUri = readSingleStreamUri(intent)
    val sharedText = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)
      ?.toString()
      ?.trim()
      ?.takeIf { it.isNotEmpty() }
      ?.take(MAX_SHARED_TEXT_LENGTH)

    if (streamUri != null && isAllowedUri(streamUri)) {
      val kind = resolveKind(mimeType)
      val fileName = resolveDisplayName(streamUri)?.take(MAX_FILE_NAME_LENGTH)
      return buildPayload(
        kind = kind,
        sharedText = sharedText,
        sharedMediaUri = streamUri.toString(),
        sharedMimeType = mimeType,
        sharedFileName = fileName,
      )
    }

    if (sharedText != null) {
      return buildPayload(
        kind = "text",
        sharedText = sharedText,
        sharedMediaUri = null,
        sharedMimeType = mimeType ?: "text/plain",
        sharedFileName = null,
      )
    }

    return null
  }

  private fun extractMultipleSharePayload(intent: Intent): Map<String, Any?>? {
    val mimeType = intent.type?.take(MAX_MIME_TYPE_LENGTH)
    val uris = readMultipleStreamUris(intent)
    val firstSafeUri = uris.firstOrNull { isAllowedUri(it) } ?: return null
    val fileName = resolveDisplayName(firstSafeUri)?.take(MAX_FILE_NAME_LENGTH)
    val sharedText = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)
      ?.toString()
      ?.trim()
      ?.takeIf { it.isNotEmpty() }
      ?.take(MAX_SHARED_TEXT_LENGTH)

    return buildPayload(
      kind = resolveKind(mimeType ?: "image/*"),
      sharedText = sharedText,
      sharedMediaUri = firstSafeUri.toString(),
      sharedMimeType = mimeType,
      sharedFileName = fileName,
    )
  }

  private fun readSingleStreamUri(intent: Intent): Uri? {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
    } else {
      @Suppress("DEPRECATION")
      intent.getParcelableExtra(Intent.EXTRA_STREAM) as? Uri
    }
  }

  private fun readMultipleStreamUris(intent: Intent): List<Uri> {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java) ?: emptyList()
    } else {
      @Suppress("DEPRECATION")
      intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM) ?: emptyList()
    }
  }

  private fun isAllowedUri(uri: Uri): Boolean {
    val scheme = uri.scheme?.lowercase() ?: return false
    return ALLOWED_URI_SCHEMES.contains(scheme)
  }

  private fun resolveKind(mimeType: String?): String {
    val normalized = mimeType?.lowercase() ?: return "document"
    return when {
      normalized.startsWith("image/") -> "image"
      normalized.startsWith("text/") -> "text"
      else -> "document"
    }
  }

  private fun resolveDisplayName(uri: Uri): String? {
    if (uri.scheme?.lowercase() != "content") {
      return uri.lastPathSegment
    }
    return try {
      contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) {
          val index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
          if (index >= 0) cursor.getString(index) else null
        } else {
          null
        }
      }
    } catch (_: Exception) {
      uri.lastPathSegment
    }
  }

  private fun buildPayload(
    kind: String,
    sharedText: String?,
    sharedMediaUri: String?,
    sharedMimeType: String?,
    sharedFileName: String?,
  ): Map<String, Any?> {
    val map = mutableMapOf<String, Any?>(
      "kind" to kind,
      "receivedAt" to System.currentTimeMillis(),
    )
    if (sharedText != null) map["sharedText"] = sharedText
    if (sharedMediaUri != null) map["sharedMediaUri"] = sharedMediaUri
    if (sharedMimeType != null) map["sharedMimeType"] = sharedMimeType
    if (sharedFileName != null) map["sharedFileName"] = sharedFileName
    return map
  }

  private fun launchHostActivity() {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName) ?: return
    launchIntent.addFlags(
      Intent.FLAG_ACTIVITY_NEW_TASK or
        Intent.FLAG_ACTIVITY_CLEAR_TOP or
        Intent.FLAG_ACTIVITY_SINGLE_TOP,
    )
    startActivity(launchIntent)
  }
}
