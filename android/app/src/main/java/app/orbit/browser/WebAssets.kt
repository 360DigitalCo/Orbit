package app.orbit.browser

import android.content.res.AssetManager
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream

/** Answers for requests Orbit serves itself: the bundled offline games and the ad-hiding style sheets. */
object WebAssets {
    fun mime(key: String): String {
        val ext = key.substringAfterLast('.', "").lowercase()
        return when (ext) {
            "html", "htm" -> "text/html"; "js", "mjs" -> "text/javascript"; "css" -> "text/css"
            "json" -> "application/json"; "txt" -> "text/plain"; "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"; "gif" -> "image/gif"; "webp" -> "image/webp"
            "svg" -> "image/svg+xml"; "ico" -> "image/x-icon"; "mp3" -> "audio/mpeg"
            "wav" -> "audio/wav"; "ogg" -> "audio/ogg"; "wasm" -> "application/wasm"
            "woff2" -> "font/woff2"; "woff" -> "font/woff"; else -> "application/octet-stream"
        }
    }

    fun empty(type: String): WebResourceResponse =
        WebResourceResponse(type, "utf-8", ByteArrayInputStream(ByteArray(0)))

    fun notFound(): WebResourceResponse {
        val r = WebResourceResponse("text/plain", "utf-8", ByteArrayInputStream("Not found".toByteArray()))
        r.setStatusCodeAndReasonPhrase(404, "Not Found")
        return r
    }

    /** The offline games, bundled into the app by the build workflow. */
    fun game(assets: AssetManager, path: String): WebResourceResponse? {
        var key = path.trimStart('/')
        if (key.startsWith("games/")) key = key.removePrefix("games/")
        if (key.isEmpty() || key == "games") key = "index.html"
        if (key.contains("..")) return notFound()
        return try {
            val s = assets.open("games/$key")
            val r = WebResourceResponse(mime(key), "utf-8", s)
            r.responseHeaders = mapOf("Access-Control-Allow-Origin" to "*")
            r
        } catch (e: Exception) {
            if (key.startsWith("assets/js/") && key.endsWith(".js")) WebResourceResponse("text/javascript", "utf-8", ByteArrayInputStream("/* not needed offline */".toByteArray()))
            else if (key.startsWith("assets/css/") && key.endsWith(".css")) empty("text/css")
            else notFound()
        }
    }

    fun filter(assets: AssetManager, name: String): WebResourceResponse? {
        if (name.contains("..") || name.contains('/')) return notFound()
        return try { WebResourceResponse("text/css", "utf-8", assets.open("filters/$name")) } catch (e: Exception) { notFound() }
    }
}
