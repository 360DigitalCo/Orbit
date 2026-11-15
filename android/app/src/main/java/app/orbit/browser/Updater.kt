package app.orbit.browser

import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Looks for a newer Orbit on this project's own GitHub releases. Only a file named
 * orbit-android.apk from https://github.com/<repo>/releases/download/ is ever offered.
 */
object Updater {
    private const val REPO = "360DigitalCo/Orbit"
    private val main = Handler(Looper.getMainLooper())

    class Found(val version: String, val url: String)

    /** Calls back with (newer release or null, a message for the person). */
    fun check(current: String, done: (Found?, String) -> Unit) {
        Thread {
            var found: Found? = null
            val msg = try {
                val c = URL("https://api.github.com/repos/$REPO/releases/latest").openConnection() as HttpURLConnection
                c.connectTimeout = 12000; c.readTimeout = 15000
                c.setRequestProperty("Accept", "application/vnd.github+json")
                if (c.responseCode == 404) "No public release was found yet."
                else if (c.responseCode !in 200..299) "GitHub answered with error ${c.responseCode}."
                else {
                    val j = JSONObject(c.inputStream.bufferedReader().readText())
                    val tag = j.optString("tag_name").removePrefix("v")
                    var url = ""
                    val a = j.optJSONArray("assets")
                    if (a != null) for (i in 0 until a.length()) {
                        val x = a.getJSONObject(i)
                        if (x.optString("name") == "orbit-android.apk") url = x.optString("browser_download_url")
                    }
                    if (tag.isEmpty() || !url.startsWith("https://github.com/$REPO/releases/download/")) "The newest release has no Android file."
                    else if (!newer(tag, current)) "You have the newest version ($current)."
                    else { found = Found(tag, url); "Version $tag is available." }
                }
            } catch (e: Exception) { "Could not reach GitHub. Check your connection." }
            main.post { done(found, msg) }
        }.start()
    }

    private fun parts(v: String): List<Int> = v.substringBefore('-').split('.').map { it.toIntOrNull() ?: 0 }

    fun newer(a: String, b: String): Boolean {
        if (b.isEmpty() || b.endsWith("-dev")) return a.isNotEmpty() // a test build can always move to a release
        val x = parts(a); val y = parts(b)
        for (i in 0 until maxOf(x.size, y.size)) {
            val p = x.getOrElse(i) { 0 }; val q = y.getOrElse(i) { 0 }
            if (p != q) return p > q
        }
        return false
    }
}
