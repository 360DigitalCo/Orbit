package app.orbit.browser

import android.content.Context
import org.json.JSONObject

/**
 * Page add-ons shared with the desktop app: element hiding, dark pages, the writing assistant,
 * TraceGlyph's technology check and the developer tools. The scripts are the desktop ones,
 * copied into the app's assets by the build, and each runs in the top frame of web pages only.
 */
object Ext {
    @Volatile private var hide: Map<String, List<String>> = emptyMap()
    @Volatile private var cookie: Map<String, List<String>> = emptyMap()
    private val cache = HashMap<String, String>()

    fun init(ctx: Context) {
        Thread {
            hide = parse(ctx, "filters/hide_site.tsv")
            cookie = parse(ctx, "filters/cookie_site.tsv")
        }.start()
    }

    private fun parse(ctx: Context, name: String): Map<String, List<String>> {
        val m = HashMap<String, ArrayList<String>>()
        try {
            ctx.assets.open(name).bufferedReader().useLines { ls ->
                for (l in ls) {
                    val i = l.indexOf('\t')
                    if (i > 0) m.getOrPut(l.substring(0, i)) { ArrayList() }.add(l.substring(i + 1))
                }
            }
        } catch (e: Exception) {}
        return m
    }

    @Synchronized
    fun text(ctx: Context, name: String): String {
        cache[name]?.let { return it }
        val s = try { ctx.assets.open(name).bufferedReader().readText() } catch (e: Exception) { "" }
        if (s.isNotEmpty()) cache[name] = s
        return s
    }

    fun has(ctx: Context, name: String): Boolean = try { ctx.assets.open(name).close(); true } catch (e: Exception) { false }

    private fun rules(map: Map<String, List<String>>, host: String, out: StringBuilder) {
        var cur = host.lowercase()
        while (true) {
            map[cur]?.forEach { out.append(it).append("{display:none!important}\n") }
            val i = cur.indexOf('.')
            if (i < 0) break
            cur = cur.substring(i + 1)
        }
    }

    fun own(host: String) = host == "360-search.com" || host.endsWith(".360-search.com") || host == "orbit-games.local"

    /** Script that hides this site's ads and cookie banners, or null when there is nothing to hide. */
    fun cosmetic(host: String, ads: Boolean, banners: Boolean, genericUrl: String?): String? {
        if (own(host)) return null
        val css = StringBuilder()
        if (ads) rules(hide, host, css)
        if (banners) rules(cookie, host, css)
        val link = if (ads && genericUrl != null) "var l=document.createElement('link');l.rel='stylesheet';l.href=" + JSONObject.quote(genericUrl) + ";(document.head||document.documentElement).appendChild(l);" else ""
        if (css.isEmpty() && link.isEmpty()) return null
        return "(function(){if(window.__orbitCos)return;window.__orbitCos=1;function go(){var s=document.createElement('style');s.textContent=" + JSONObject.quote(css.toString()) + ";(document.head||document.documentElement).appendChild(s);" + link + "}if(document.documentElement)go();else document.addEventListener('DOMContentLoaded',go);})();"
    }

    /** TraceGlyph: the desktop glue with the app's own channel in place of the desktop one. */
    fun traceglyph(ctx: Context, token: String): String {
        val wrap = text(ctx, "ext/traceglyph/wrap.js")
        val tech = text(ctx, "ext/traceglyph/tech-detect.js")
        if (wrap.isEmpty() || tech.isEmpty()) return ""
        return wrap.replace("!window.ipc", "false")
            .replace("window.ipc.postMessage('tg:' + JSON.stringify(d))", "window.prompt(" + JSONObject.quote("\u0001orbit:$token") + ", JSON.stringify({c:'tg',d:d}))")
            .replace("/*__TECH__*/", tech)
    }
}
