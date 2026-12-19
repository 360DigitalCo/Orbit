package app.orbit.browser

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/** Downloading and drawing PDF pages for Orbit's built-in PDF viewer. */
object Pdfs {
    /** PdfRenderer allows one page open at a time, so every use takes this lock. */
    val lock = Any()

    /** Downloads a PDF (up to 60 MB) into the cache. Returns the file, or null and a message. */
    fun fetch(cacheDir: File, url: String): Pair<File?, String> {
        return try {
            val c = URL(url).openConnection() as HttpURLConnection
            c.connectTimeout = 10000
            c.readTimeout = 25000
            val f = File.createTempFile("orbit-", ".pdf", cacheDir)
            var total = 0L
            c.inputStream.use { s ->
                f.outputStream().use { o ->
                    val buf = ByteArray(16384)
                    var n = s.read(buf)
                    while (n >= 0) {
                        total += n
                        if (total > 60L * 1024 * 1024) throw Exception("The file is larger than 60 MB.")
                        o.write(buf, 0, n)
                        n = s.read(buf)
                    }
                }
            }
            Pair(f, "")
        } catch (e: Exception) {
            Pair(null, e.message ?: "Could not download the file.")
        }
    }

    /** One page as a JPEG data address, `w` pixels wide. */
    fun page(t: Tab, n: Int, w: Int): String {
        synchronized(lock) {
            val d = t.pdf ?: return ""
            if (n < 0 || n >= d.r.pageCount) return ""
            val page = d.r.openPage(n)
            try {
                val ww = w.coerceIn(200, 1600)
                val hh = (ww * page.height.toFloat() / page.width.toFloat()).toInt().coerceAtLeast(1)
                val bm = Bitmap.createBitmap(ww, hh, Bitmap.Config.ARGB_8888)
                bm.eraseColor(Color.WHITE)
                page.render(bm, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                val out = ByteArrayOutputStream()
                bm.compress(Bitmap.CompressFormat.JPEG, 85, out)
                bm.recycle()
                return "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
            } finally {
                page.close()
            }
        }
    }

    fun close(t: Tab) {
        val d = t.pdf ?: return
        t.pdf = null
        try { d.r.close(); d.pfd.close(); d.file.delete() } catch (e: Exception) {}
    }
}
