package app.orbit.browser

import org.json.JSONArray

/**
 * Workspaces: named sets of tabs. A tab's `ws` is the name of its workspace; an empty name is "Main".
 * The tab switcher shows one workspace at a time. The list of names is kept so an empty workspace
 * is not forgotten.
 */
object Workspaces {
    const val MAIN = ""
    const val MAX = 12

    /** All workspace names except Main: the saved ones in order, then any a tab still uses. */
    fun names(st: Store, tabs: List<Tab>): List<String> {
        val out = ArrayList<String>()
        val saved = st.setting("workspaces") as? JSONArray
        if (saved != null) for (i in 0 until saved.length()) {
            val n = saved.optString(i)
            if (n.isNotEmpty() && n !in out) out.add(n)
        }
        for (t in tabs) if (t.ws.isNotEmpty() && t.ws !in out) out.add(t.ws)
        return out
    }

    private fun save(st: Store, names: List<String>) {
        val a = JSONArray()
        for (n in names.take(MAX)) a.put(n)
        st.setSetting("workspaces", a)
    }

    fun clean(raw: String): String = raw.trim().replace(Regex("\\s+"), " ").take(24)

    /** Adds a workspace. False when the name is empty, taken, or there are too many. */
    fun add(st: Store, tabs: List<Tab>, raw: String): Boolean {
        val n = clean(raw)
        val have = names(st, tabs)
        if (n.isEmpty() || n.equals("Main", ignoreCase = true) || have.any { it.equals(n, ignoreCase = true) } || have.size >= MAX) return false
        save(st, have + n)
        return true
    }

    fun rename(st: Store, tabs: List<Tab>, old: String, raw: String): Boolean {
        val n = clean(raw)
        val have = names(st, tabs)
        if (n.isEmpty() || n.equals("Main", ignoreCase = true) || have.any { it != old && it.equals(n, ignoreCase = true) }) return false
        save(st, have.map { if (it == old) n else it })
        for (t in tabs) if (t.ws == old) t.ws = n
        return true
    }

    /** Removes a workspace; its tabs are kept and move to Main. */
    fun remove(st: Store, tabs: List<Tab>, name: String) {
        save(st, names(st, tabs).filter { it != name })
        for (t in tabs) if (t.ws == name) t.ws = MAIN
    }

    /** Tabs in a workspace, not counting private ones (they have their own view). */
    fun count(tabs: List<Tab>, ws: String): Int = tabs.count { it.ws == ws && !it.priv }

    /** The tab of workspace `ws` nearest to `near`, looking forward first. -1 when it has none. */
    fun pick(tabs: List<Tab>, ws: String, near: Int): Int {
        for (i in near.coerceAtLeast(0) until tabs.size) if (tabs[i].ws == ws) return i
        for (i in minOf(near, tabs.size) - 1 downTo 0) if (tabs[i].ws == ws) return i
        return -1
    }

    /** The next (dir 1) or previous (dir -1) tab in the same workspace as tab `from`, wrapping round. */
    fun step(tabs: List<Tab>, from: Int, dir: Int): Int {
        val ws = tabs.getOrNull(from)?.ws ?: return from
        val mine = tabs.indices.filter { tabs[it].ws == ws }
        if (mine.size < 2) return from
        val at = mine.indexOf(from).coerceAtLeast(0)
        return mine[(at + dir + mine.size) % mine.size]
    }
}
