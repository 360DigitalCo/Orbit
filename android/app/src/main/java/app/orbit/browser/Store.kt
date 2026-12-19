package app.orbit.browser

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/** Everything Orbit keeps on the phone, except the vault. Nothing here leaves the device. */
class Store(ctx: Context) {
    private val sp: SharedPreferences = ctx.getSharedPreferences("orbit", Context.MODE_PRIVATE)

    private fun arr(k: String): JSONArray = try { JSONArray(sp.getString(k, "[]")) } catch (e: Exception) { JSONArray() }
    private fun obj(k: String): JSONObject = try { JSONObject(sp.getString(k, "{}")) } catch (e: Exception) { JSONObject() }
    private fun put(k: String, v: Any) { sp.edit().putString(k, v.toString()).apply() }

    // ---- settings ----
    val defaultSearch = "https://360-search.com/search?q=%s"

    fun setting(k: String): Any? {
        val o = obj("settings")
        if (o.has(k)) return o.get(k)
        return when (k) {
            "search" -> defaultSearch
            "block", "fingerprint", "tabsleep" -> true
            "restore" -> true
            "desktop" -> false
            "zoom" -> 100
            "cosmetic" -> true
            "suggest" -> true
            "translateprompt" -> true
            "toolbtn" -> "voice"
            "lockprivate" -> false
            "bottombar" -> false
            "strip", "savehist" -> true
            "httpsonly", "clearexit" -> false
            "homepage" -> ""
            "hidebar" -> true
            "autoupdate" -> true
            "darkpages", "writing", "traceglyph" -> false
            else -> null
        }
    }

    fun settingBool(k: String): Boolean = setting(k) == true
    fun settingInt(k: String): Int = (setting(k) as? Number)?.toInt() ?: 100
    fun settingStr(k: String): String = (setting(k) as? String) ?: ""

    fun setSetting(k: String, v: Any) {
        val o = obj("settings")
        o.put(k, v)
        put("settings", o)
    }

    fun settingsJson(): JSONObject {
        val o = JSONObject()
        for (k in listOf("search", "block", "restore", "desktop", "zoom", "cosmetic", "darkpages", "writing", "traceglyph", "autoupdate", "hidebar", "strip", "httpsonly", "savehist", "clearexit", "homepage", "suggest", "bottombar", "translateprompt", "toolbtn", "lockprivate", "translateTo", "region", "fingerprint", "tabsleep")) o.put(k, setting(k))
        return o
    }

    fun searchUrl(q: String): String {
        val tpl = settingStr("search")
        val t = if ((tpl.startsWith("https://") || tpl.startsWith("http://")) && tpl.contains("%s")) tpl else defaultSearch
        return t.replace("%s", java.net.URLEncoder.encode(q, "UTF-8"))
    }

    // ---- 360 account (sign-in tokens, kept only on this phone) ----
    fun account(): JSONObject? = try { JSONObject(sp.getString("acct", "") ?: "") } catch (e: Exception) { null }
    fun accountSave(o: JSONObject) { put("acct", o) }
    /** A random id for this install, so a page sent from here is not offered back to it. */
    fun deviceId(): String {
        var d = sp.getString("devid", "") ?: ""
        if (d.isEmpty()) {
            d = "a" + java.util.UUID.randomUUID().toString().replace("-", "").take(16)
            sp.edit().putString("devid", d).putLong("devseen", System.currentTimeMillis() / 1000).apply()
        }
        return d
    }
    fun devSeen(): Long = sp.getLong("devseen", 0)
    fun devSeenSet(v: Long) { sp.edit().putLong("devseen", v).apply() }
    fun accountClear() { sp.edit().remove("acct").apply() }

    fun updChecked(): Long = sp.getLong("upd_t", 0L)
    fun updMark() { sp.edit().putLong("upd_t", System.currentTimeMillis()).apply() }

    // ---- reading list (a saved copy is kept when the page was saved for offline) ----
    fun readings(): JSONArray = arr("reading")
    fun readingAdd(url: String, title: String, file: String) {
        val a = arr("reading"); val n = JSONArray()
        n.put(JSONObject().put("url", url).put("title", title.take(160)).put("t", System.currentTimeMillis()).put("read", false).put("file", file))
        for (i in 0 until a.length()) if (a.getJSONObject(i).optString("url") != url) n.put(a.get(i))
        val cut = JSONArray(); for (i in 0 until minOf(n.length(), 200)) cut.put(n.get(i))
        put("reading", cut)
    }
    fun readingFile(url: String): String {
        val a = arr("reading")
        for (i in 0 until a.length()) if (a.getJSONObject(i).optString("url") == url) return a.getJSONObject(i).optString("file")
        return ""
    }
    fun readingToggle(url: String) {
        val a = arr("reading")
        for (i in 0 until a.length()) { val o = a.getJSONObject(i); if (o.optString("url") == url) o.put("read", !o.optBoolean("read")) }
        put("reading", a)
    }
    fun readingRemove(url: String) {
        val a = arr("reading"); val n = JSONArray()
        for (i in 0 until a.length()) if (a.getJSONObject(i).optString("url") != url) n.put(a.get(i))
        put("reading", n)
    }

    // ---- sites opened as the desktop version ----
    fun desktopSite(host: String): Boolean {
        val a = arr("dsites")
        for (i in 0 until a.length()) if (a.optString(i) == host) return true
        return false
    }
    fun desktopSiteSet(host: String, on: Boolean) {
        val a = arr("dsites"); val n = JSONArray()
        for (i in 0 until a.length()) if (a.optString(i) != host) n.put(a.optString(i))
        if (on && host.isNotEmpty()) n.put(host)
        put("dsites", n)
    }

    // ---- notes ----
    fun notes(): JSONArray = arr("notes")
    fun noteSave(id: Long, text: String): Long {
        val a = arr("notes"); val n = JSONArray(); var nid = id
        if (nid == 0L) nid = System.currentTimeMillis()
        n.put(JSONObject().put("id", nid).put("text", text.take(20000)).put("t", System.currentTimeMillis()))
        for (i in 0 until a.length()) if (a.getJSONObject(i).optLong("id") != nid) n.put(a.get(i))
        put("notes", n); return nid
    }
    fun noteRemove(id: Long) {
        val a = arr("notes"); val n = JSONArray()
        for (i in 0 until a.length()) if (a.getJSONObject(i).optLong("id") != id) n.put(a.get(i))
        put("notes", n)
    }

    // ---- bookmarks ----
    fun bookmarks(): JSONArray = arr("bm")
    fun isBookmarked(url: String): Boolean {
        val a = arr("bm")
        for (i in 0 until a.length()) if (a.getJSONObject(i).optString("url") == url) return true
        return false
    }
    fun bookmarkAdd(title: String, url: String) {
        if (isBookmarked(url)) return
        val a = arr("bm")
        a.put(JSONObject().put("title", title.ifEmpty { url }).put("url", url))
        put("bm", a)
    }
    fun bookmarkRemove(url: String) {
        val a = arr("bm")
        val n = JSONArray()
        for (i in 0 until a.length()) if (a.getJSONObject(i).optString("url") != url) n.put(a.get(i))
        put("bm", n)
    }

    // ---- history ----
    fun history(): JSONArray = arr("hist")
    fun historyAdd(title: String, url: String) {
        val a = arr("hist")
        val n = JSONArray()
        n.put(JSONObject().put("title", title.ifEmpty { url }).put("url", url).put("t", System.currentTimeMillis()))
        var k = 0
        var i = 0
        while (i < a.length() && k < 799) {
            val o = a.getJSONObject(i)
            // The same address twice in a row is one visit.
            if (!(i == 0 && o.optString("url") == url)) { n.put(o); k++ }
            i++
        }
        put("hist", n)
    }
    fun historyRemove(url: String) {
        val a = arr("hist")
        val n = JSONArray()
        for (i in 0 until a.length()) if (a.getJSONObject(i).optString("url") != url) n.put(a.get(i))
        put("hist", n)
    }
    fun historyClear() { put("hist", JSONArray()) }

    // ---- downloads ----
    fun downloads(): JSONArray = arr("dl")
    fun downloadAdd(name: String, url: String, id: Long) {
        val a = arr("dl")
        val n = JSONArray()
        n.put(JSONObject().put("name", name).put("url", url).put("id", id).put("t", System.currentTimeMillis()))
        for (i in 0 until minOf(a.length(), 99)) n.put(a.get(i))
        put("dl", n)
    }
    fun downloadsClear() { put("dl", JSONArray()) }

    // ---- site permissions: host -> { camera|microphone|location: allow|block } ----
    fun permGet(host: String, key: String): String = obj("perms").optJSONObject(host)?.optString(key, "ask") ?: "ask"
    fun permSet(host: String, key: String, v: String) {
        val all = obj("perms")
        val h = all.optJSONObject(host) ?: JSONObject()
        if (v == "ask") h.remove(key) else h.put(key, v)
        if (h.length() == 0) all.remove(host) else all.put(host, h)
        put("perms", all)
    }
    fun permForget(host: String) {
        val all = obj("perms")
        all.remove(host)
        put("perms", all)
    }
    fun permAll(): JSONObject = obj("perms")

    // ---- addresses (kept on this phone, filled in only after you say yes) ----
    fun addresses(): JSONArray = arr("addr")
    fun addressSave(o: JSONObject) {
        val nick = o.optString("nick").trim().take(40)
        if (nick.isEmpty()) return
        val keys = listOf("name", "org", "street", "street2", "city", "state", "zip", "country", "phone", "email")
        val n = JSONObject().put("nick", nick)
        for (k in keys) n.put(k, o.optString(k).trim().take(120))
        val a = arr("addr")
        val out = JSONArray()
        var done = false
        for (i in 0 until a.length()) {
            val e = a.getJSONObject(i)
            if (e.optString("nick") == nick) { out.put(n); done = true } else out.put(e)
        }
        if (!done && out.length() < 10) out.put(n)
        put("addr", out)
    }
    fun addressRemove(nick: String) {
        val a = arr("addr")
        val n = JSONArray()
        for (i in 0 until a.length()) if (a.getJSONObject(i).optString("nick") != nick) n.put(a.get(i))
        put("addr", n)
    }

    // ---- tabs ----
    fun sessionSave(a: JSONArray, cur: Int) { sp.edit().putString("session", a.toString()).putInt("cur", cur).apply() }
    fun session(): JSONArray = arr("session")
    fun sessionCur(): Int = sp.getInt("cur", 0)
}
