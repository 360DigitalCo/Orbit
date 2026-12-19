package app.orbit.browser

import org.json.JSONArray
import org.json.JSONObject

/** The shortcut tiles on Orbit's new tab page, which you can add to, edit and remove (like Chrome's). */
object Shortcuts {
    const val MAX = 8

    /** The saved list, or JSON null when you have not changed it (the page then shows its own defaults). */
    fun load(st: Store): Any = (st.setting("shortcuts") as? JSONArray) ?: JSONObject.NULL

    /** Keeps only web or Orbit addresses, trims names, and caps the list. */
    fun clean(list: JSONArray?): JSONArray {
        val out = JSONArray()
        if (list == null) return out
        for (i in 0 until minOf(list.length(), MAX)) {
            val o = list.optJSONObject(i) ?: continue
            val url = o.optString("url").trim()
            if (url.length > 2000) continue
            if (!(url.startsWith("https://") || url.startsWith("http://") || url.startsWith("orbit://"))) continue
            val title = o.optString("title").trim().take(40).ifEmpty { url.substringAfter("://").substringBefore('/') }
            out.put(JSONObject().put("title", title).put("url", url))
        }
        return out
    }
}
