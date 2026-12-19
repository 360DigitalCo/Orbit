package app.orbit.browser

import android.app.Activity
import android.content.res.ColorStateList
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.RippleDrawable
import android.text.Editable
import android.text.InputType
import android.text.TextUtils
import android.text.TextWatcher
import android.text.format.DateUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import org.json.JSONObject

/** What the native screens need from the app. */
interface ScreenHost {
    fun st(): Store
    fun pref(key: String, v: Any?)
    fun clear(what: String)
    fun openLink(url: String)
    fun say(s: String)
    fun makeDefault()
    fun languages(): List<String>
    fun language(): String
    fun download(id: Long)
    fun acctMsg(): String
    fun signIn(email: String, pw: String)
    fun syncNow()
    fun signOut()
    fun histSync(on: Boolean)
    fun version(): String
    fun checkUpdate()
    fun pushScreen(s: Screen)
    fun openReading(url: String, offline: Boolean)
    fun traceRows(): org.json.JSONArray
    fun closeScreen()
    fun closeScreens()
}

/** The text size the phone is set to (1.0 is normal), limited so layouts stay usable. */
fun fscale(c: android.content.Context): Float = c.resources.configuration.fontScale.coerceIn(1f, 1.6f)

/** A size in dp that grows with the phone's text size, for things that hold text. */
fun dpt(c: android.content.Context, v: Int): Int = (dp(c, v) * fscale(c)).toInt()

/** A column no wider than `max`, so screens stay readable on tablets, foldables and in landscape. */
class Capped(c: android.content.Context, private val max: Int) : LinearLayout(c) {
    override fun onMeasure(w: Int, h: Int) {
        val m = MeasureSpec.getSize(w)
        val ws = if (MeasureSpec.getMode(w) != MeasureSpec.UNSPECIFIED && m > max) MeasureSpec.makeMeasureSpec(max, MeasureSpec.EXACTLY) else w
        super.onMeasure(ws, h)
    }
}

/**
 * A full-screen Orbit page built from native views (not a web page). Sizes are in sp and dp, so
 * they follow the phone's font size and display size, and rows grow instead of clipping.
 */
class Screen(val a: Activity, val h: ScreenHost, val kind: String, title: String) {
    val p = pal(a)
    val view = FrameLayout(a)
    val body = Capped(a, dp(a, 640))
    val actions = LinearLayout(a)
    private val scroll = ScrollView(a)
    var build: () -> Unit = {}
    /** Runs when the screen is closed (a note saves itself here). */
    var onClose: () -> Unit = {}

    init {
        view.setBackgroundColor(p.strip)
        view.isClickable = true
        val col = LinearLayout(a)
        col.orientation = LinearLayout.VERTICAL

        val barWrap = FrameLayout(a)
        barWrap.setBackgroundColor(p.paper)
        val bar = Capped(a, dp(a, 640))
        bar.orientation = LinearLayout.HORIZONTAL
        bar.gravity = Gravity.CENTER_VERTICAL
        bar.minimumHeight = dpt(a, 56)
        bar.setPadding(dp(a, 4), dp(a, 4), dp(a, 8), dp(a, 4))
        val back = FrameLayout(a)
        back.minimumWidth = dpt(a, 48)
        back.minimumHeight = dpt(a, 48)
        back.contentDescription = "Back"
        back.addView(IconView(a, "back", p.ink), FrameLayout.LayoutParams(dpt(a, 24), dpt(a, 24), Gravity.CENTER))
        back.setOnClickListener { h.closeScreen() }
        press(back)
        bar.addView(back, LinearLayout.LayoutParams(dpt(a, 48), dpt(a, 48)))
        val t = TextView(a)
        t.text = title
        t.textSize = 20f
        t.typeface = Typeface.DEFAULT_BOLD
        t.setTextColor(p.ink)
        t.maxLines = 2
        t.ellipsize = TextUtils.TruncateAt.END
        t.setPadding(dp(a, 8), 0, dp(a, 8), 0)
        bar.addView(t, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        actions.orientation = LinearLayout.HORIZONTAL
        actions.gravity = Gravity.CENTER_VERTICAL
        bar.addView(actions)
        barWrap.addView(bar, FrameLayout.LayoutParams(-1, -2, Gravity.CENTER_HORIZONTAL))
        col.addView(barWrap, LinearLayout.LayoutParams(-1, -2))
        val rule = View(a)
        rule.setBackgroundColor(p.line)
        col.addView(rule, LinearLayout.LayoutParams(-1, 1))

        body.orientation = LinearLayout.VERTICAL
        body.setPadding(0, 0, 0, dp(a, 28))
        val wrap = FrameLayout(a)
        wrap.addView(body, FrameLayout.LayoutParams(-1, -2, Gravity.CENTER_HORIZONTAL))
        scroll.addView(wrap, FrameLayout.LayoutParams(-1, -2))
        scroll.isFillViewport = false
        col.addView(scroll, LinearLayout.LayoutParams(-1, 0, 1f))
        view.addView(col, FrameLayout.LayoutParams(-1, -1))
    }

    fun fill() { body.removeAllViews(); build() }

    fun refresh() {
        val y = scroll.scrollY
        body.removeAllViews()
        build()
        scroll.post { scroll.scrollTo(0, y) }
    }

    // pieces

    fun press(v: View) {
        val c = ColorStateList.valueOf(p.accent and 0x00FFFFFF or 0x26000000)
        v.background = RippleDrawable(c, v.background, ColorDrawable(0xFFFFFFFF.toInt()))
    }

    fun text(s: String, size: Float, color: Int, bold: Boolean = false): TextView {
        val t = TextView(a)
        t.text = s
        t.textSize = size
        t.setTextColor(color)
        if (bold) t.typeface = Typeface.DEFAULT_BOLD
        return t
    }

    fun header(s: String) {
        val t = text(s, 13f, p.accent, true)
        t.setPadding(dp(a, 28), dp(a, 22), dp(a, 20), dp(a, 8))
        t.contentDescription = s
        body.addView(t)
    }

    fun note(s: String) {
        val t = text(s, 13f, p.faint)
        t.setLineSpacing(0f, 1.1f)
        t.setPadding(dp(a, 28), dp(a, 8), dp(a, 24), dp(a, 4))
        body.addView(t)
    }

    fun card(): LinearLayout {
        val c = LinearLayout(a)
        c.orientation = LinearLayout.VERTICAL
        c.background = rounded(p.paper, dp(a, 16).toFloat(), p.line, 1)
        c.clipToOutline = true
        body.addView(c, LinearLayout.LayoutParams(-1, -2).also { it.leftMargin = dp(a, 12); it.rightMargin = dp(a, 12) })
        return c
    }

    /** One row: a title, optional detail under it, and something at the right. */
    fun row(card: LinearLayout, label: String, sub: String?, trailing: View?, click: (() -> Unit)?): LinearLayout {
        if (card.childCount > 0) {
            val d = View(a)
            d.setBackgroundColor(p.line)
            card.addView(d, LinearLayout.LayoutParams(-1, 1).also { it.leftMargin = dp(a, 16) })
        }
        val line = LinearLayout(a)
        line.orientation = LinearLayout.HORIZONTAL
        line.gravity = Gravity.CENTER_VERTICAL
        line.minimumHeight = dpt(a, 56)
        line.setPadding(dp(a, 16), dp(a, 12), dp(a, 16), dp(a, 12))
        val col = LinearLayout(a)
        col.orientation = LinearLayout.VERTICAL
        col.addView(text(label, 16f, p.ink))
        if (!sub.isNullOrEmpty()) {
            val s = text(sub, 13f, p.soft)
            s.setLineSpacing(0f, 1.1f)
            s.setPadding(0, dp(a, 2), 0, 0)
            col.addView(s)
        }
        line.addView(col, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        if (trailing != null) line.addView(trailing, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).also { it.leftMargin = dp(a, 12) })
        if (click != null) {
            line.isClickable = true
            line.setOnClickListener { click() }
            press(line)
        }
        card.addView(line, LinearLayout.LayoutParams(-1, -2))
        return line
    }

    fun switchRow(card: LinearLayout, label: String, sub: String?, on: Boolean, fn: (Boolean) -> Unit) {
        val s = Switch(a)
        s.isChecked = on
        s.thumbTintList = ColorStateList(arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()), intArrayOf(p.accent, p.faint))
        s.trackTintList = ColorStateList(arrayOf(intArrayOf(android.R.attr.state_checked), intArrayOf()), intArrayOf(p.accent and 0x00FFFFFF or 0x66000000, p.line))
        s.contentDescription = label
        val line = row(card, label, sub, s, null)
        line.isClickable = true
        line.setOnClickListener { s.toggle() }
        press(line)
        s.setOnCheckedChangeListener { _, v -> fn(v) }
    }

    fun valueRow(card: LinearLayout, label: String, sub: String?, value: String, click: () -> Unit) {
        val v = text(value, 14f, p.accent, true)
        v.maxLines = 2
        v.ellipsize = TextUtils.TruncateAt.END
        v.gravity = Gravity.END
        row(card, label, sub, v, click)
    }

    fun navRow(card: LinearLayout, label: String, sub: String?, click: () -> Unit) {
        val f = FrameLayout(a)
        f.addView(IconView(a, "fwd", p.faint), FrameLayout.LayoutParams(dpt(a, 20), dpt(a, 20), Gravity.CENTER))
        row(card, label, sub, f, click)
    }

    fun choose(title: String, options: List<Pair<String, String>>, current: String, pick: (String) -> Unit) {
        Dlg.sheet(a, title, options.map { o -> Row(o.second, value = if (o.first == current) "✓" else null) { pick(o.first) } })
    }

    fun empty(s: String, into: ViewGroup = body) {
        val t = text(s, 15f, p.faint)
        t.gravity = Gravity.CENTER
        t.setPadding(dp(a, 32), dp(a, 64), dp(a, 32), dp(a, 32))
        into.addView(t, LinearLayout.LayoutParams(-1, -2))
    }

    fun searchBox(hint: String, change: (String) -> Unit): EditText {
        val e = EditText(a)
        e.hint = hint
        e.setSingleLine(true)
        e.textSize = 16f
        e.setTextColor(p.ink)
        e.setHintTextColor(p.faint)
        e.imeOptions = EditorInfo.IME_ACTION_SEARCH
        e.inputType = InputType.TYPE_CLASS_TEXT
        e.minHeight = dpt(a, 48)
        e.setPadding(dp(a, 16), 0, dp(a, 16), 0)
        e.background = rounded(p.paper, dp(a, 24).toFloat(), p.line, 1)
        e.addTextChangedListener(object : TextWatcher {
            override fun afterTextChanged(s: Editable?) { change(s?.toString() ?: "") }
            override fun beforeTextChanged(s: CharSequence?, st: Int, c: Int, af: Int) {}
            override fun onTextChanged(s: CharSequence?, st: Int, b: Int, c: Int) {}
        })
        body.addView(e, LinearLayout.LayoutParams(-1, -2).also { it.leftMargin = dp(a, 12); it.rightMargin = dp(a, 12); it.topMargin = dp(a, 12); it.bottomMargin = dp(a, 4) })
        return e
    }

    fun action(label: String, danger: Boolean = false, fn: () -> Unit) {
        val t = text(label, 14f, if (danger) p.danger else p.accent, true)
        t.minHeight = dpt(a, 48)
        t.gravity = Gravity.CENTER
        t.setPadding(dp(a, 12), 0, dp(a, 12), 0)
        t.setOnClickListener { fn() }
        press(t)
        actions.addView(t)
    }

    /** A letter in a circle, standing in for a site icon. */
    fun avatar(s: String): TextView {
        val t = text(s.trim().take(1).uppercase().ifEmpty { "•" }, 15f, p.accent, true)
        t.gravity = Gravity.CENTER
        t.background = rounded(p.field, dp(a, 40).toFloat())
        return t
    }
}

object Screens {
    private val regions = listOf(
        "" to "Not set", "US" to "United States", "CA" to "Canada", "GB" to "United Kingdom", "IE" to "Ireland", "AU" to "Australia",
        "NZ" to "New Zealand", "DE" to "Germany", "FR" to "France", "ES" to "Spain", "IT" to "Italy", "PT" to "Portugal", "NL" to "Netherlands",
        "BE" to "Belgium", "CH" to "Switzerland", "AT" to "Austria", "SE" to "Sweden", "NO" to "Norway", "DK" to "Denmark", "FI" to "Finland",
        "PL" to "Poland", "UA" to "Ukraine", "TR" to "Turkey", "GR" to "Greece", "IL" to "Israel", "SA" to "Saudi Arabia", "AE" to "United Arab Emirates",
        "EG" to "Egypt", "ZA" to "South Africa", "NG" to "Nigeria", "KE" to "Kenya", "IN" to "India", "PK" to "Pakistan", "BD" to "Bangladesh",
        "ID" to "Indonesia", "PH" to "Philippines", "VN" to "Vietnam", "TH" to "Thailand", "MY" to "Malaysia", "SG" to "Singapore", "JP" to "Japan",
        "KR" to "South Korea", "CN" to "China", "TW" to "Taiwan", "HK" to "Hong Kong", "MX" to "Mexico", "BR" to "Brazil", "AR" to "Argentina",
        "CL" to "Chile", "CO" to "Colombia", "PE" to "Peru"
    )

    private fun hostOf(u: String): String = try { android.net.Uri.parse(u).host ?: u } catch (e: Exception) { u }

    fun make(a: Activity, h: ScreenHost, kind: String): Screen? = when (kind) {
        "settings" -> settings(a, h)
        "history" -> history(a, h)
        "bookmarks" -> bookmarks(a, h)
        "downloads" -> downloads(a, h)
        else -> Screens2.make(a, h, kind)
    }

    // ------------------------------------------------------------------ settings

    private fun settings(a: Activity, h: ScreenHost): Screen {
        val s = Screen(a, h, "settings", "Settings")
        val st = h.st()
        s.build = {
            // The 360 account
            s.header("360 account")
            var c = s.card()
            val ac = st.account()
            val msg = h.acctMsg()
            if (ac == null) {
                s.row(c, "Sign in", if (msg.isNotEmpty()) msg else "Sync bookmarks, passwords and tabs with your 360 account.", null) {
                    Dlg.prompt(a, "Sign in to 360", null, "", "Email") { em ->
                        if (!em.isNullOrBlank()) Dlg.prompt(a, "Password", em.trim(), "", "Password", secret = true, ok = "Sign in") { pw ->
                            if (!pw.isNullOrEmpty()) h.signIn(em.trim(), pw)
                        }
                    }
                }
            } else {
                val synced = ac.optLong("synced")
                val when_ = if (synced > 0) "Last synced " + DateUtils.getRelativeTimeSpanString(synced, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS) else "Not synced yet"
                s.row(c, ac.optString("email"), if (msg.isNotEmpty()) msg else when_, null, null)
                s.row(c, "Sync now", null, null) { h.syncNow() }
                s.switchRow(c, "Also sync browsing history", "Off by default. Uses more of the shared 360 storage.", ac.optBoolean("hist")) { v -> h.histSync(v) }
                s.row(c, "Sign out", null, null) { h.signOut() }
            }

            // Search and home
            s.header("Search and home page")
            c = s.card()
            s.valueRow(c, "Search engine", st.settingStr("search"), hostOf(st.settingStr("search").replace("%s", "x"))) {
                Dlg.prompt(a, "Search engine", "Use %s where the search words go.", st.settingStr("search"), "https://example.com/search?q=%s") { v ->
                    if (v != null) { h.pref("search", v); s.refresh() }
                }
            }
            s.row(c, "Reset search engine", null, null) { h.pref("search", ""); s.refresh() }
            val home = st.settingStr("homepage")
            s.valueRow(c, "Home page", if (home.isEmpty()) "Orbit's New tab page" else home, if (home.isEmpty()) "New tab" else hostOf(home)) {
                Dlg.prompt(a, "Home page", "Leave empty for the New tab page.", home, "https://") { v ->
                    if (v != null) { h.pref("homepage", v); s.refresh() }
                }
            }
            s.switchRow(c, "Restore tabs on start", "Open the tabs you had when you left.", st.settingBool("restore")) { v -> h.pref("restore", v) }
            s.switchRow(c, "Desktop site by default", "Ask sites for their desktop version in new tabs.", st.settingBool("desktop")) { v -> h.pref("desktop", v) }

            // Language and region
            s.header("Language and region")
            c = s.card()
            s.valueRow(c, "Language", "Default for translating pages.", h.language()) {
                s.choose("Language", h.languages().map { it to it }, h.language()) { v -> h.pref("translateTo", v); s.refresh() }
            }
            val reg = st.settingStr("region")
            s.valueRow(c, "Region", "Sets spelling and more.", regions.firstOrNull { it.first == reg }?.second ?: "Not set") {
                s.choose("Region", regions, reg) { v -> h.pref("region", v); s.refresh() }
            }

            // Looks
            s.header("Appearance")
            c = s.card()
            s.row(c, "Text and element size", "Orbit follows the font size and display size set in your phone's Settings, and the light or dark theme.", null, null)
            s.valueRow(c, "Page zoom", "Extra zoom for web pages, on top of your phone's font size.", st.settingInt("zoom").toString() + "%") {
                s.choose("Page zoom", (50..200 step 10).map { it.toString() to "$it%" }, st.settingInt("zoom").toString()) { v -> h.pref("zoom", v.toInt()); s.refresh() }
            }
            s.switchRow(c, "Address bar at the bottom", "Easier to reach with one hand. Takes effect the next time Orbit starts.", st.settingBool("bottombar")) { v -> h.pref("bottombar", v) }
            s.switchRow(c, "Hide toolbar while scrolling", "Gives pages the whole screen. Scroll up a little to bring it back.", st.settingBool("hidebar")) { v -> h.pref("hidebar", v) }
            s.switchRow(c, "Dark web pages", "Darkens light pages. It can look odd on some sites.", st.settingBool("darkpages")) { v -> h.pref("darkpages", v) }
            val tools = listOf("voice" to "Voice search", "share" to "Share", "newtab" to "New tab", "translate" to "Translate", "none" to "None")
            s.valueRow(c, "Toolbar shortcut", "The button next to the address bar.", tools.firstOrNull { it.first == st.settingStr("toolbtn") }?.second ?: "Voice search") {
                s.choose("Toolbar shortcut", tools, st.settingStr("toolbtn")) { v -> h.pref("toolbtn", v); s.refresh() }
            }

            // Privacy
            s.header("Privacy and security")
            c = s.card()
            s.switchRow(c, "Block ads and trackers", "Stops requests to known ad and tracking servers, and third-party cookies.", st.settingBool("block")) { v -> h.pref("block", v) }
            s.switchRow(c, "Hide ads and cookie banners", "Removes page elements that known filter lists mark as ads or consent pop-ups.", st.settingBool("cosmetic")) { v -> h.pref("cosmetic", v) }
            s.switchRow(c, "Always use HTTPS", "Opens the secure version of a site when it has one. If it does not, Orbit asks before opening the plain version.", st.settingBool("httpsonly")) { v -> h.pref("httpsonly", v) }
            s.switchRow(c, "Fingerprint protection", "Makes canvas, audio and device readings vary a little, so sites cannot recognise your phone without cookies. Applies to pages you open next. It cannot make you anonymous.", st.settingBool("fingerprint")) { v -> h.pref("fingerprint", v) }
            s.valueRow(c, "Secure DNS", "Encrypts the lookups that turn site names into addresses. Android sets this for the whole phone.", privateDnsStatus(a)) { secureDnsSheet(a) }
            s.switchRow(c, "Remove tracking from links", "Strips campaign tags and ad-click IDs such as utm_ and fbclid from addresses you open, copy or share.", st.settingBool("strip")) { v -> h.pref("strip", v) }
            s.switchRow(c, "Save browsing history", "Pages you visit are listed on the History page. Private tabs never save.", st.settingBool("savehist")) { v -> h.pref("savehist", v) }
            s.switchRow(c, "Clear data when Orbit closes", "Removes history, cookies and site data when the app is closed. Swiping it away from recents may skip this.", st.settingBool("clearexit")) { v -> h.pref("clearexit", v) }
            s.switchRow(c, "Lock private tabs", "Asks for your screen lock when you come back to Orbit. Needs a screen lock set on the phone.", st.settingBool("lockprivate")) { v -> h.pref("lockprivate", v) }
            s.switchRow(c, "Address bar suggestions", "Shows answers, actions, open tabs, bookmarks and history as you type. Matching runs on this phone.", st.settingBool("suggest")) { v -> h.pref("suggest", v) }
            s.switchRow(c, "Offer to translate pages", "Shows a Translate bar when a page is in another language than your phone.", st.settingBool("translateprompt")) { v -> h.pref("translateprompt", v) }

            // Speed
            s.header("Speed and memory")
            c = s.card()
            s.switchRow(c, "Put unused tabs to sleep", "Lets go of pages you have not looked at for ten minutes once more than four are open. They load again when you open them. A page playing sound in the background stops.", st.settingBool("tabsleep")) { v -> h.pref("tabsleep", v) }

            // Clear data
            s.header("Clear browsing data")
            c = s.card()
            fun wipe(label: String, what: String, sub: String) {
                s.row(c, label, sub, null) {
                    Dlg.confirm(a, label + "?", "This cannot be undone.", "Clear", danger = true) { yes -> if (yes) h.clear(what) }
                }
            }
            wipe("Clear browsing history", "h", "The list on the History page.")
            wipe("Clear cookies, cache and site data", "c", "You will be signed out of sites.")
            wipe("Clear download list", "d", "Downloaded files stay on your phone.")

            // Experimental
            s.header("Experimental")
            c = s.card()
            s.switchRow(c, "Writing assistant", "Spelling and grammar hints in text boxes. Runs on the page; nothing you type is sent anywhere.", st.settingBool("writing")) { v -> h.pref("writing", v) }
            s.switchRow(c, "TraceGlyph", "Detects the technologies a site uses. See them under More.", st.settingBool("traceglyph")) { v -> h.pref("traceglyph", v) }

            // Updates and default browser
            s.header("Orbit")
            c = s.card()
            s.row(c, "Make Orbit your default browser", "Open links from other apps in Orbit.", null) { h.makeDefault() }
            s.switchRow(c, "Check for updates automatically", "Once a day Orbit asks its own GitHub releases whether a newer version exists. Nothing else is sent.", st.settingBool("autoupdate")) { v -> h.pref("autoupdate", v) }
            s.valueRow(c, "Check for updates now", null, h.version().ifEmpty { "dev" }) { h.checkUpdate() }

            // More
            s.header("More")
            c = s.card()
            for ((label, url) in listOf(
                "Bookmarks" to "orbit://bookmarks", "History" to "orbit://history", "Downloads" to "orbit://downloads",
                "Reading list" to "orbit://reading", "Notes" to "orbit://notes", "Passwords" to "orbit://passwords",
                "Autofill (addresses and cards)" to "orbit://autofill", "Site permissions" to "orbit://permissions",
                "Music" to "orbit://music", "TraceGlyph" to "orbit://traceglyph", "About Orbit" to "orbit://version", "Welcome tour" to "orbit://welcome"
            )) s.navRow(c, label, null) { h.openLink(url) }
        }
        s.fill()
        return s
    }

    // ------------------------------------------------------------------ lists

    private fun dayLabel(a: Activity, t: Long): String = when {
        DateUtils.isToday(t) -> "Today"
        DateUtils.isToday(t + 86400000L) -> "Yesterday"
        else -> android.text.format.DateFormat.getMediumDateFormat(a).format(java.util.Date(t))
    }

    private fun timeLabel(a: Activity, t: Long): String = android.text.format.DateFormat.getTimeFormat(a).format(java.util.Date(t))

    private fun history(a: Activity, h: ScreenHost): Screen {
        val s = Screen(a, h, "history", "History")
        var q = ""
        s.action("Clear all", true) {
            Dlg.confirm(a, "Clear browsing history?", "This cannot be undone.", "Clear", danger = true) { yes -> if (yes) { h.st().historyClear(); s.refresh() } }
        }
        s.build = {
            val list = LinearLayout(a)
            list.orientation = LinearLayout.VERTICAL
            val e = s.searchBox("Search history") { v -> q = v; fillHistory(a, h, s, list, q) }
            e.setText(q)
            s.body.addView(list, LinearLayout.LayoutParams(-1, -2))
            fillHistory(a, h, s, list, q)
        }
        s.fill()
        return s
    }

    private fun fillHistory(a: Activity, h: ScreenHost, s: Screen, list: LinearLayout, q: String) {
        list.removeAllViews()
        val all = h.st().history()
        val needle = q.trim().lowercase()
        var shown = 0
        var day = ""
        var c: LinearLayout? = null
        var shownAny = false
        for (i in 0 until all.length()) {
            val o = all.getJSONObject(i)
            val title = o.optString("title"); val url = o.optString("url")
            if (needle.isNotEmpty() && !title.lowercase().contains(needle) && !url.lowercase().contains(needle)) continue
            if (shown >= 200) break
            shown++
            val t = o.optLong("t")
            val d = dayLabel(a, t)
            if (d != day) {
                day = d
                val hd = s.text(d, 13f, s.p.accent, true)
                hd.setPadding(dp(a, 28), dp(a, 20), dp(a, 20), dp(a, 8))
                list.addView(hd)
                val card = LinearLayout(a)
                card.orientation = LinearLayout.VERTICAL
                card.background = rounded(s.p.paper, dp(a, 16).toFloat(), s.p.line, 1)
                card.clipToOutline = true
                list.addView(card, LinearLayout.LayoutParams(-1, -2).also { it.leftMargin = dp(a, 12); it.rightMargin = dp(a, 12) })
                c = card
            }
            siteRow(a, h, s, c!!, title.ifEmpty { url }, hostOf(url) + (if (t > 0) "  ·  " + timeLabel(a, t) else ""), url) {
                h.st().historyRemove(url)
                fillHistory(a, h, s, list, q)
            }
            shownAny = true
        }
        if (!shownAny) s.empty(if (needle.isEmpty()) "No history yet." else "Nothing found.", list)
    }

    /** A row with a site letter, title, detail and a remove button. Tapping opens the address. */
    private fun siteRow(a: Activity, h: ScreenHost, s: Screen, card: LinearLayout, title: String, sub: String, url: String, remove: () -> Unit) {
        val x = IconView(a, "close", s.p.faint)
        val holder = FrameLayout(a)
        holder.minimumWidth = dpt(a, 40)
        holder.minimumHeight = dpt(a, 40)
        holder.contentDescription = "Remove"
        holder.addView(x, FrameLayout.LayoutParams(dpt(a, 18), dpt(a, 18), Gravity.CENTER))
        holder.setOnClickListener { remove() }
        s.press(holder)
        val line = s.row(card, title, sub, holder) { h.openLink(url) }
        val av = s.avatar(hostOf(url).removePrefix("www."))
        line.addView(av, 0, LinearLayout.LayoutParams(dpt(a, 38), dpt(a, 38)).also { it.rightMargin = dp(a, 14) })
        line.setOnLongClickListener {
            Dlg.sheet(a, title, listOf(
                Row("Open in new tab", icon = "tab") { h.openLink("new:" + url) },
                Row("Copy address", icon = "share") {
                    val cm = a.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                    cm.setPrimaryClip(android.content.ClipData.newPlainText("Orbit", url)); h.say("Copied")
                },
                Row("Remove", danger = true, icon = "close") { remove() }
            ))
            true
        }
    }

    private fun bookmarks(a: Activity, h: ScreenHost): Screen {
        val s = Screen(a, h, "bookmarks", "Bookmarks")
        var q = ""
        s.build = {
            val list = LinearLayout(a)
            list.orientation = LinearLayout.VERTICAL
            val e = s.searchBox("Search bookmarks") { v -> q = v; fillBookmarks(a, h, s, list, q) }
            e.setText(q)
            s.body.addView(list, LinearLayout.LayoutParams(-1, -2))
            fillBookmarks(a, h, s, list, q)
        }
        s.fill()
        return s
    }

    private fun fillBookmarks(a: Activity, h: ScreenHost, s: Screen, list: LinearLayout, q: String) {
        list.removeAllViews()
        val all = h.st().bookmarks()
        val needle = q.trim().lowercase()
        var card: LinearLayout? = null
        for (i in 0 until all.length()) {
            val o = all.getJSONObject(i)
            val title = o.optString("title"); val url = o.optString("url")
            if (needle.isNotEmpty() && !title.lowercase().contains(needle) && !url.lowercase().contains(needle)) continue
            if (card == null) {
                val cd = LinearLayout(a)
                cd.orientation = LinearLayout.VERTICAL
                cd.background = rounded(s.p.paper, dp(a, 16).toFloat(), s.p.line, 1)
                cd.clipToOutline = true
                list.addView(cd, LinearLayout.LayoutParams(-1, -2).also { it.leftMargin = dp(a, 12); it.rightMargin = dp(a, 12); it.topMargin = dp(a, 12) })
                card = cd
            }
            siteRow(a, h, s, card, title.ifEmpty { url }, hostOf(url), url) {
                h.st().bookmarkRemove(url)
                fillBookmarks(a, h, s, list, q)
            }
        }
        if (card == null) s.empty(if (needle.isEmpty()) "No bookmarks yet. Tap the star in the address bar to add one." else "Nothing found.", list)
    }

    private fun downloads(a: Activity, h: ScreenHost): Screen {
        val s = Screen(a, h, "downloads", "Downloads")
        s.action("Clear list", true) {
            Dlg.confirm(a, "Clear the download list?", "Downloaded files stay on your phone.", "Clear", danger = true) { yes -> if (yes) { h.st().downloadsClear(); s.refresh() } }
        }
        s.build = {
            val all = h.st().downloads()
            if (all.length() == 0) s.empty("No downloads yet.") else {
                val c = s.card()
                (c.layoutParams as LinearLayout.LayoutParams).topMargin = dp(a, 12)
                for (i in 0 until all.length()) {
                    val o: JSONObject = all.getJSONObject(i)
                    val t = o.optLong("t")
                    val line = s.row(c, o.optString("name").ifEmpty { "Download" }, hostOf(o.optString("url")) + (if (t > 0) "  ·  " + dayLabel(a, t) + ", " + timeLabel(a, t) else ""), null) { h.download(o.optLong("id")) }
                    line.addView(s.avatar(o.optString("name").substringAfterLast('.', "").take(3).ifEmpty { "↓" }), 0, LinearLayout.LayoutParams(dpt(a, 38), dpt(a, 38)).also { it.rightMargin = dp(a, 14) })
                }
            }
        }
        s.fill()
        return s
    }
}

/** What Android's Private DNS is set to, in words. Orbit can read this but not change it. */
fun privateDnsStatus(a: Activity): String {
    return try {
        val mode = android.provider.Settings.Global.getString(a.contentResolver, "private_dns_mode") ?: ""
        val host = android.provider.Settings.Global.getString(a.contentResolver, "private_dns_specifier") ?: ""
        when {
            mode == "hostname" && host.isNotEmpty() -> "On: $host"
            mode == "hostname" -> "On"
            mode == "off" -> "Off"
            mode == "opportunistic" || mode.isEmpty() -> "Automatic"
            else -> mode
        }
    } catch (e: Exception) { "Not known" }
}

/**
 * Secure DNS (DNS over HTTPS or TLS) on Android is a phone setting called Private DNS. Web views
 * cannot choose their own resolver, so Orbit helps you turn it on with Cloudflare's server.
 */
fun secureDnsSheet(a: Activity) {
    val rows = ArrayList<Row>()
    rows.add(Row("Copy Cloudflare's address", sub = "one.one.one.one", icon = "share") {
        try {
            val cm = a.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
            cm.setPrimaryClip(android.content.ClipData.newPlainText("Private DNS", "one.one.one.one"))
            android.widget.Toast.makeText(a, "Copied. Paste it as the Private DNS provider.", android.widget.Toast.LENGTH_LONG).show()
        } catch (e: Exception) {}
    })
    rows.add(Row("Open network settings", sub = "Look for Private DNS, choose the provider hostname option and paste", icon = "gear") {
        try { a.startActivity(android.content.Intent(android.provider.Settings.ACTION_WIRELESS_SETTINGS)) } catch (e: Exception) {
            android.widget.Toast.makeText(a, "Open Android Settings, then Network, then Private DNS", android.widget.Toast.LENGTH_LONG).show()
        }
    })
    Dlg.sheet(a, "Secure DNS", rows)
}
