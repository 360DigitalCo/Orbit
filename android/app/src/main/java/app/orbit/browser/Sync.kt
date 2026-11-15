package app.orbit.browser

import android.os.Handler
import android.os.Looper
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Sign-in and sync with the 360 account, the same tables and rules the desktop app uses:
 * bookmarks are merged by address, history only goes up when the person turns it on
 * (distinct addresses, at most 50 per sync), and nothing else is written.
 */
object Sync {
    private const val SB = "https://wiswfpfsjiowtrdyqpxy.supabase.co"
    // The public (anon) key. It is meant to ship in apps; row-level security does the protecting.
    private const val KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indpc3dmcGZzamlvd3RyZHlxcHh5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjgzMzg4OTcsImV4cCI6MjA4MzkxNDg5N30.z_4FtM2c8UwgrRlafPYjolQuod4IoHQats95XHio1zM"
    private val main = Handler(Looper.getMainLooper())

    class Fail(msg: String) : Exception(msg)

    private fun call(method: String, path: String, body: String?, token: String?, extra: Map<String, String> = emptyMap()): Any? {
        val c = URL(SB + path).openConnection() as HttpURLConnection
        try {
            c.requestMethod = method
            c.connectTimeout = 15000
            c.readTimeout = 20000
            c.setRequestProperty("apikey", KEY)
            c.setRequestProperty("Authorization", "Bearer " + (token ?: KEY))
            c.setRequestProperty("Content-Type", "application/json")
            // The 360 tables live in the public schema, which is not the API's default one.
            if (path.startsWith("/rest/v1/")) c.setRequestProperty(if (method == "GET") "Accept-Profile" else "Content-Profile", "public")
            for ((k, v) in extra) c.setRequestProperty(k, v)
            if (body != null) { c.doOutput = true; c.outputStream.use { it.write(body.toByteArray()) } }
            val code = c.responseCode
            val text = (if (code in 200..299) c.inputStream else c.errorStream)?.bufferedReader()?.readText() ?: ""
            val j: Any? = try { if (text.isBlank()) null else if (text.trim().startsWith("[")) JSONArray(text) else JSONObject(text) } catch (e: Exception) { null }
            if (code !in 200..299) {
                val o = j as? JSONObject
                if (o?.optString("code") == "PGRST106") throw Fail("The 360 database does not expose its tables to apps yet. Try again once that is switched on.")
                val m = o?.optString("msg").orEmpty().ifEmpty { o?.optString("error_description").orEmpty() }.ifEmpty { o?.optString("message").orEmpty() }.ifEmpty { "Error $code" }
                throw Fail(m)
            }
            return j
        } finally { c.disconnect() }
    }

    private fun session(j: JSONObject, prev: JSONObject?): JSONObject {
        val u = j.getJSONObject("user")
        return JSONObject().put("access", j.getString("access_token")).put("refresh", j.getString("refresh_token"))
            .put("exp", System.currentTimeMillis() / 1000 + j.optLong("expires_in", 3600))
            .put("uid", u.getString("id")).put("email", u.optString("email"))
            .put("synced", prev?.optLong("synced", 0) ?: 0).put("hist", prev?.optBoolean("hist", false) ?: false)
    }

    private fun fresh(store: Store): JSONObject {
        val a = store.account() ?: throw Fail("Sign in first.")
        if (a.optLong("exp") > System.currentTimeMillis() / 1000 + 60) return a
        val j = call("POST", "/auth/v1/token?grant_type=refresh_token", JSONObject().put("refresh_token", a.optString("refresh")).toString(), null) as JSONObject
        val n = session(j, a)
        store.accountSave(n)
        return n
    }

    private fun run(work: () -> String, done: (String) -> Unit) {
        Thread {
            val msg = try { work() } catch (e: Fail) { e.message ?: "Failed." } catch (e: Exception) { "Could not reach 360. Check your connection." }
            main.post { done(msg) }
        }.start()
    }

    fun signIn(store: Store, email: String, pw: String, done: (String) -> Unit) = run({
        try {
            val j = call("POST", "/auth/v1/token?grant_type=password", JSONObject().put("email", email).put("password", pw).toString(), null) as JSONObject
            store.accountSave(session(j, null))
        } catch (e: Fail) { throw Fail(if (e.message.orEmpty().contains("invalid", true)) "Wrong email or password." else e.message ?: "Failed.") }
        pushPull(store)
    }, done)

    fun sync(store: Store, done: (String) -> Unit) = run({ pushPull(store) }, done)

    private fun pushPull(store: Store): String {
        val a = fresh(store)
        val uid = a.getString("uid")
        val tk = a.getString("access")
        // bookmarks: union by address
        val remote = (call("GET", "/rest/v1/bookmarks?select=title,link&user_id=eq.$uid&limit=5000", null, tk) as? JSONArray) ?: JSONArray()
        val have = HashSet<String>()
        for (i in 0 until remote.length()) have.add(remote.getJSONObject(i).optString("link"))
        val mine = store.bookmarks()
        val up = JSONArray()
        for (i in 0 until mine.length()) {
            val b = mine.getJSONObject(i)
            val u = b.optString("url")
            if (u.isNotEmpty() && u !in have && up.length() < 500) up.put(JSONObject().put("user_id", uid).put("title", b.optString("title", u).take(120)).put("link", u))
        }
        if (up.length() > 0) call("POST", "/rest/v1/bookmarks", up.toString(), tk, mapOf("Prefer" to "return=minimal"))
        var added = 0
        val mineUrls = HashSet<String>()
        for (i in 0 until mine.length()) mineUrls.add(mine.getJSONObject(i).optString("url"))
        for (i in 0 until remote.length()) {
            val r = remote.getJSONObject(i)
            val l = r.optString("link")
            if (l.startsWith("http") && l !in mineUrls) { store.bookmarkAdd(r.optString("title"), l); added++ }
        }
        // history: only when turned on, new distinct addresses since the last sync, at most 50
        if (a.optBoolean("hist")) {
            val since = a.optLong("synced", 0) * 1000
            val h = store.history()
            val seen = HashSet<String>()
            val rows = JSONArray()
            for (i in 0 until h.length()) {
                val e = h.getJSONObject(i)
                val u = e.optString("url")
                val t = e.optLong("t", 0)
                if (t <= since || !u.startsWith("http") || u.length > 300 || !seen.add(u)) continue
                rows.put(JSONObject().put("user_id", uid).put("url", u).put("title", e.optString("title").take(120).ifEmpty { JSONObject.NULL })
                    .put("visited_at", java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", java.util.Locale.US).apply { timeZone = java.util.TimeZone.getTimeZone("UTC") }.format(java.util.Date(t))))
            }
            val last = JSONArray(); for (i in 0 until minOf(50, rows.length())) last.put(rows.get(i))
            if (last.length() > 0) call("POST", "/rest/v1/orbit_history", last.toString(), tk, mapOf("Prefer" to "return=minimal"))
        }
        store.accountSave(a.put("synced", System.currentTimeMillis() / 1000))
        return "Synced. ${remote.length() + up.length()} bookmarks in your account" + if (added > 0) ", $added new on this phone." else "."
    }
}
