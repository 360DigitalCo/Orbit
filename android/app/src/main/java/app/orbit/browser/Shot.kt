package app.orbit.browser

import android.app.Activity
import android.content.ContentValues
import android.graphics.Bitmap
import android.provider.MediaStore
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Screenshots: turning the captured page into a picture for the editor, and saving the result. */
object Shot {
    /** The bitmap as a PNG data address, for Orbit's screenshot editor page. */
    fun dataUrl(bm: Bitmap): String {
        val out = ByteArrayOutputStream()
        bm.compress(Bitmap.CompressFormat.PNG, 100, out)
        return "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    }

    /** Decodes a PNG data address from the editor. Null when it is not a PNG or is too large. */
    fun decode(dataUrl: String): ByteArray? {
        val raw = dataUrl.removePrefix("data:image/png;base64,")
        if (raw.length == dataUrl.length || raw.length > 60_000_000) return null
        return try {
            val b = Base64.decode(raw, Base64.DEFAULT)
            if (b.size > 8 && b[1] == 'P'.code.toByte() && b[2] == 'N'.code.toByte() && b[3] == 'G'.code.toByte()) b else null
        } catch (e: Exception) { null }
    }

    /** Saves PNG bytes to Pictures/Orbit (Android 10 or newer). True when it worked. */
    fun save(a: Activity, png: ByteArray): Boolean {
        val stamp = SimpleDateFormat("yyyy-MM-dd HH.mm.ss", Locale.US).format(Date())
        val meta = ContentValues()
        meta.put(MediaStore.Images.Media.DISPLAY_NAME, "Orbit $stamp.png")
        meta.put(MediaStore.Images.Media.MIME_TYPE, "image/png")
        meta.put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/Orbit")
        val uri = a.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, meta) ?: return false
        return try {
            a.contentResolver.openOutputStream(uri)?.use { it.write(png) } != null
        } catch (e: Exception) { false }
    }
}
