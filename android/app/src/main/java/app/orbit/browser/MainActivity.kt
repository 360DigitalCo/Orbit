package app.orbit.browser

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.Dialog
import android.app.DownloadManager
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.ConnectivityManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.print.PrintAttributes
import android.print.PrintManager
import android.util.Base64
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.PermissionRequest
import android.webkit.SslErrorHandler
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import android.net.http.SslError
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.SecureRandom

/**
 * Orbit for Android. A browser on the system WebView with the same pages, dialogs and privacy
 * features as desktop Orbit where a phone allows them. Orbit's own pages run in a separate web
 * view that has a small bridge; web pages never get that bridge.
 */
class MainActivity : Activity(), ScreenHost {

    private val GAMES_HOST = "orbit-games.local"
    private val home: String get() = store.settingStr("homepage").ifEmpty { "orbit://newtab" }

    private val tabs = ArrayList<Tab>()
    private var cur = -1
    /** The workspace being shown in the tab switcher and used for new tabs. */
    private var curWs = Workspaces.MAIN
    /** Tabs closed this session (title, address), newest first, for "Recently closed". */
    private val closedTabs = ArrayList<Pair<String, String>>()
    private val main = Handler(Looper.getMainLooper())
    private var acctMsg = ""
    private lateinit var store: Store
    private lateinit var p: Pal
    private lateinit var root: FrameLayout
    private lateinit var holder: FrameLayout
    private lateinit var address: EditText
    private lateinit var lockIcon: IconView
    private lateinit var tabIcon: IconView
    private lateinit var progress: ProgressBar
    private lateinit var topBar: LinearLayout
    private lateinit var sugScroll: android.widget.ScrollView
    private lateinit var sugList: LinearLayout
    private lateinit var findBar: LinearLayout
    private lateinit var findInput: EditText
    private lateinit var findCount: TextView
    private var blocked: Set<String> = emptySet()
    private var token = ""
    private var injectJs = ""
    private val qrJs: String by lazy { try { assets.open("qr.js").bufferedReader().readText() } catch (e: Exception) { "" } }
    private val fpJs: String by lazy {
        try { assets.open("fingerprint.js").bufferedReader().readText().replace("__SEED__", JSONObject.quote(token)) } catch (e: Exception) { "" }
    }
    private val trJs: String by lazy { try { assets.open("translate.js").bufferedReader().readText() } catch (e: Exception) { "" } }
    private val translated = HashSet<Tab>()
    private val offeredLang = HashSet<String>()
    private var offerView: View? = null
    private var lockView: View? = null
    private var awayAt = 0L
    private var recog: android.speech.SpeechRecognizer? = null
    private lateinit var shortcut: IconView

    private var fileCb: ValueCallback<Array<Uri>>? = null
    private var customView: View? = null
    private var customCb: WebChromeClient.CustomViewCallback? = null
    private var permCb: ((Boolean) -> Unit)? = null
    private var dialogBusy = false

    // ------------------------------------------------------------------ start

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        store = Store(this)
        Vault.init(this)
        Ext.init(this)
        p = pal(this)
        val rnd = SecureRandom()
        val tb = ByteArray(12)
        rnd.nextBytes(tb)
        token = Base64.encodeToString(tb, Base64.NO_WRAP or Base64.URL_SAFE)
        blocked = readLines("blocklist.txt").map { it.trim().lowercase() }.filter { it.isNotEmpty() && !it.startsWith("#") }.toSet()
        injectJs = try { assets.open("inject.js").bufferedReader().readText().replace("%TOKEN%", token) } catch (e: Exception) { "" }
        window.statusBarColor = p.paper
        window.navigationBarColor = p.paper
        window.decorView.systemUiVisibility = if (p.dark) View.SYSTEM_UI_FLAG_VISIBLE else View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        buildUi()
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(updDone, android.content.IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE), Context.RECEIVER_EXPORTED)
        else registerReceiver(updDone, android.content.IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE))
        val launch = incoming(intent)
        if (store.settingBool("restore") || b != null) restore()
        if (intent?.action == "app.orbit.browser.PRIVATE") newTab(home, true)
        else if (launch != null) newTab(launch)
        if (tabs.isEmpty()) newTab(home)
        // First run: a short setup. People who already have data in Orbit skip it.
        if (!store.settingBool("onboarded")) {
            if (store.history().length() > 0 || store.bookmarks().length() > 0 || launch != null) store.setSetting("onboarded", true)
            else openInternalTab("orbit://welcome")
        }
        if (store.settingBool("autoupdate") && BuildInfo.version().isNotEmpty() && !BuildInfo.version().endsWith("-dev") && System.currentTimeMillis() - store.updChecked() > 86400000L) { store.updMark(); main.postDelayed({ checkUpdate(false) }, 4000) }
    }

    /** A link Orbit was asked to open: opened directly, or shared as text (a link or words to search for). */
    private fun incoming(i: Intent?): String? {
        if (i == null) return null
        if (i.action == Intent.ACTION_SEND) {
            val t = i.getStringExtra(Intent.EXTRA_TEXT)?.trim() ?: return null
            val m = Regex("https?://\\S+").find(t)
            return m?.value ?: store.searchUrl(t)
        }
        return i.dataString
    }

    private fun readLines(name: String): List<String> =
        try { assets.open(name).bufferedReader().readLines() } catch (e: Exception) { emptyList() }

    override fun onNewIntent(i: Intent?) {
        super.onNewIntent(i)
        if (i?.action == "app.orbit.browser.PRIVATE") { newTab(home, true); return }
        if (i?.action == "app.orbit.browser.NEWTAB") { newTab(home); return }
        incoming(i)?.let { newTab(it) }
    }

    private val devPoll = object : Runnable {
        override fun run() { checkDevices(); sleepTabs(); main.postDelayed(this, 40000) }
    }

    override fun onResume() {
        super.onResume()
        main.removeCallbacks(devPoll)
        main.postDelayed(devPoll, 3000)
        maybeLock()
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        // A video playing full screen keeps playing in a small window when the person leaves.
        if (customView != null && Build.VERSION.SDK_INT >= 26) {
            try { enterPictureInPictureMode(android.app.PictureInPictureParams.Builder().setAspectRatio(android.util.Rational(16, 9)).build()) } catch (e: Exception) { }
        }
    }

    override fun onPause() {
        super.onPause()
        main.removeCallbacks(devPoll)
        awayAt = android.os.SystemClock.elapsedRealtime()
        saveSession()
        CookieManager.getInstance().flush()
    }

    // ------------------------------------------------------------------ layout

    private fun buildUi() {
        root = FrameLayout(this)
        root.setBackgroundColor(p.paper)
        val col = LinearLayout(this)
        col.orientation = LinearLayout.VERTICAL
        col.setBackgroundColor(p.paper)

        val bar = LinearLayout(this)
        topBar = bar
        bar.orientation = LinearLayout.HORIZONTAL
        bar.gravity = Gravity.CENTER_VERTICAL
        bar.setBackgroundColor(p.paper)
        bar.elevation = dp(this, 3).toFloat()
        bar.setPadding(dp(this, 10), dp(this, 8), dp(this, 4), dp(this, 8))

        val pill = LinearLayout(this)
        pill.orientation = LinearLayout.HORIZONTAL
        pill.gravity = Gravity.CENTER_VERTICAL
        pill.background = rounded(p.field, dp(this, 26).toFloat(), p.line, 1)
        lockIcon = IconView(this, "orbit", p.accent)
        lockIcon.setOnClickListener { siteInfo() }
        pill.addView(lockIcon, LinearLayout.LayoutParams(dp(this, 44), dp(this, 44)))
        address = EditText(this)
        address.setSingleLine(true)
        address.hint = "Search 360 or type an address"
        address.textSize = 16f
        address.setTextColor(p.ink)
        address.setHintTextColor(p.faint)
        address.background = null
        address.setPadding(0, 0, dp(this, 12), 0)
        address.imeOptions = EditorInfo.IME_ACTION_GO
        address.inputType = android.text.InputType.TYPE_TEXT_VARIATION_URI or android.text.InputType.TYPE_CLASS_TEXT
        address.setSelectAllOnFocus(true)
        address.setOnEditorActionListener { _, id, ev ->
            if (id == EditorInfo.IME_ACTION_GO || (ev != null && ev.keyCode == KeyEvent.KEYCODE_ENTER)) {
                load(address.text.toString()); hideKeys(); true
            } else false
        }
        // Swipe sideways across the address to move between tabs, as in Chrome.
        var sx = 0f; var sy = 0f; var swiping = false; var swipeDown = false
        address.setOnTouchListener { _, e ->
            when (e.actionMasked) {
                android.view.MotionEvent.ACTION_DOWN -> { sx = e.rawX; sy = e.rawY; swiping = false; swipeDown = false; false }
                android.view.MotionEvent.ACTION_MOVE -> {
                    val dx = e.rawX - sx; val dy = e.rawY - sy
                    if (!address.hasFocus() && Math.abs(dx) > dp(this, 28) && Math.abs(dx) > Math.abs(dy) * 2) swiping = true
                    // Swipe down on the address to see all tabs, as in Chrome.
                    if (!swiping && !address.hasFocus() && dy > dp(this, 44) && dy > Math.abs(dx) * 2) swipeDown = true
                    swiping || swipeDown
                }
                android.view.MotionEvent.ACTION_UP -> {
                    if (swipeDown) {
                        swipeDown = false; showTabs(); true
                    } else if (swiping) {
                        val dx = e.rawX - sx
                        val to = Workspaces.step(tabs, cur, if (dx < 0) 1 else -1); if (to != cur) select(to)
                        swiping = false; true
                    } else false
                }
                android.view.MotionEvent.ACTION_CANCEL -> { val was = swiping || swipeDown; swiping = false; swipeDown = false; was }
                else -> false
            }
        }
        address.addTextChangedListener(object : android.text.TextWatcher {
            override fun afterTextChanged(e: android.text.Editable?) { if (address.hasFocus()) suggestFor(e?.toString() ?: "") }
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
        })
        val clear = IconView(this, "close", p.soft)
        clear.visibility = View.GONE
        clear.setOnClickListener { address.setText(""); address.requestFocus() }
        address.addTextChangedListener(object : android.text.TextWatcher {
            override fun afterTextChanged(e: android.text.Editable?) { clear.visibility = if (address.hasFocus() && !e.isNullOrEmpty()) View.VISIBLE else View.GONE }
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
        })
        address.setOnFocusChangeListener { _, f -> if (!f) { hideSuggest(); clear.visibility = View.GONE } else if (address.text.isNotEmpty()) clear.visibility = View.VISIBLE }
        pill.addView(address, LinearLayout.LayoutParams(0, dpt(this, 48), 1f))
        pill.addView(clear, LinearLayout.LayoutParams(dp(this, 40), dp(this, 44)))
        bar.addView(pill, LinearLayout.LayoutParams(0, dpt(this, 48), 1f))

        shortcut = IconView(this, "mic", p.ink)
        shortcut.setOnClickListener { runShortcut() }
        bar.addView(shortcut, LinearLayout.LayoutParams(dp(this, 40), dp(this, 44)))
        tabIcon = IconView(this, "tabs", p.ink)
        tabIcon.label = "1"
        tabIcon.setOnClickListener { showTabs() }
        // Long-press the tab button for quick actions, as in Chrome.
        tabIcon.setOnLongClickListener {
            val cur0 = curTab()
            val rows = ArrayList<Row>()
            rows.add(Row("New tab", icon = "tab") { newTab(home) })
            rows.add(Row("New private tab", icon = "incog") { newTab(home, true) })
            if (cur0 != null) rows.add(Row("Close tab", icon = "close") { closeTab(tabs.indexOf(cur0)) })
            Dlg.sheet(this, null, rows, null)
            true
        }
        bar.addView(tabIcon, LinearLayout.LayoutParams(dp(this, 44), dp(this, 44)))
        val menu = IconView(this, "dots", p.ink)
        menu.setOnClickListener { showMenu() }
        bar.addView(menu, LinearLayout.LayoutParams(dp(this, 40), dp(this, 44)))
        col.addView(bar)

        progress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal)
        progress.max = 100
        progress.visibility = View.GONE
        // A rounded loading bar, as in Chrome's newer design.
        val barTrack = android.graphics.drawable.GradientDrawable()
        barTrack.cornerRadius = dp(this, 2).toFloat()
        barTrack.setColor(Color.TRANSPARENT)
        val barFill = android.graphics.drawable.GradientDrawable()
        barFill.cornerRadius = dp(this, 2).toFloat()
        barFill.setColor(p.accent)
        val barLayers = android.graphics.drawable.LayerDrawable(arrayOf(barTrack, android.graphics.drawable.ClipDrawable(barFill, Gravity.START, android.graphics.drawable.ClipDrawable.HORIZONTAL)))
        barLayers.setId(0, android.R.id.background)
        barLayers.setId(1, android.R.id.progress)
        progress.progressDrawable = barLayers
        col.addView(progress, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(this, 4)))

        findBar = LinearLayout(this)
        findBar.orientation = LinearLayout.HORIZONTAL
        findBar.gravity = Gravity.CENTER_VERTICAL
        findBar.setBackgroundColor(p.paper)
        findBar.setPadding(dp(this, 10), dp(this, 4), dp(this, 4), dp(this, 4))
        findBar.visibility = View.GONE
        findInput = EditText(this)
        findInput.setSingleLine(true)
        findInput.hint = "Find in page"
        findInput.textSize = 15f
        findInput.setTextColor(p.ink)
        findInput.setHintTextColor(p.faint)
        findInput.background = rounded(p.field, dp(this, 18).toFloat(), p.line, 1)
        findInput.setPadding(dp(this, 14), 0, dp(this, 14), 0)
        findInput.imeOptions = EditorInfo.IME_ACTION_SEARCH
        findInput.setOnEditorActionListener { _, _, _ -> runFind(); findStep(true); true }
        findInput.addTextChangedListener(object : android.text.TextWatcher {
            override fun afterTextChanged(s: android.text.Editable?) { runFind() }
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
        })
        findBar.addView(findInput, LinearLayout.LayoutParams(0, dpt(this, 38), 1f))
        findCount = TextView(this)
        findCount.textSize = 13f
        findCount.setTextColor(p.soft)
        findCount.setPadding(dp(this, 8), 0, dp(this, 4), 0)
        findBar.addView(findCount)
        val up = IconView(this, "up", p.ink)
        up.setOnClickListener { findStep(false) }
        findBar.addView(up, LinearLayout.LayoutParams(dp(this, 40), dp(this, 40)))
        val dn = IconView(this, "down", p.ink)
        dn.setOnClickListener { findStep(true) }
        findBar.addView(dn, LinearLayout.LayoutParams(dp(this, 40), dp(this, 40)))
        val cl = IconView(this, "close", p.ink)
        cl.setOnClickListener { closeFind() }
        findBar.addView(cl, LinearLayout.LayoutParams(dp(this, 40), dp(this, 40)))
        col.addView(findBar)

        holder = FrameLayout(this)
        holder.setBackgroundColor(p.paper)
        col.addView(holder, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        root.addView(col, FrameLayout.LayoutParams(-1, -1))
        sugList = LinearLayout(this)
        sugList.orientation = LinearLayout.VERTICAL
        sugScroll = object : android.widget.ScrollView(this) {
            override fun onMeasure(w: Int, h: Int) {
                super.onMeasure(w, View.MeasureSpec.makeMeasureSpec(maxOf(dp(this@MainActivity, 160), (holder.height * 0.92f).toInt()), View.MeasureSpec.AT_MOST))
            }
        }
        sugScroll.addView(sugList, FrameLayout.LayoutParams(-1, -2))
        sugScroll.setBackgroundColor(p.paper)
        sugScroll.elevation = dp(this, 8).toFloat()
        sugScroll.visibility = View.GONE
        root.addView(sugScroll, FrameLayout.LayoutParams(-1, -2))
        if (store.settingBool("bottombar")) { col.removeView(bar); col.addView(bar) }
        setContentView(root)
    }

    private fun hideKeys() {
        (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(address.windowToken, 0)
        address.clearFocus()
    }

    // ------------------------------------------------------------------ tabs

    private fun curTab(): Tab? = tabs.getOrNull(cur)

    private var enterAnim = false

    private fun newTab(url: String, priv: Boolean = false) {
        enterAnim = true
        val t = Tab()
        t.ws = curWs
        t.priv = priv
        // New tabs go after the pinned ones.
        tabs.add(t)
        t.pending = url
        select(tabs.size - 1)
    }

    /** Runs the page add-ons the person has switched on. */
    private fun addOns(v: WebView, url: String) {
        if (!url.startsWith("http") || url.contains(GAMES_HOST)) return
        val host = hostOf(url)
        val mode = "window.__orbitScheme='${if (p.dark) "dark" else "light"}';"
        if (store.settingBool("cosmetic") || store.settingBool("block")) {
            val g = if (store.settingBool("block") && Ext.has(this, "filters/hide_generic.css")) "https://$GAMES_HOST/_filters/hide_generic.css" else null
            Ext.cosmetic(host, store.settingBool("block"), store.settingBool("cosmetic"), g)?.let { v.evaluateJavascript(it, null) }
        }
        if (store.settingBool("darkpages")) {
            val r = Ext.text(this, "reader.js")
            if (r.isNotEmpty()) v.evaluateJavascript(r.replace("__DARK__", "true"), null)
        }
        if (store.settingBool("writing")) {
            val w = Ext.text(this, "ext/writing/assist.js")
            if (w.isNotEmpty()) v.evaluateJavascript(mode + w, null)
        }
        if (store.settingBool("traceglyph")) {
            val g = Ext.traceglyph(this, token)
            if (g.isNotEmpty()) v.evaluateJavascript(g, null)
        }
    }

    /**
     * Fingerprint protection: the same script as desktop Orbit makes canvas, audio and device
     * readings vary a little per site. Android's WebView has no start-of-page hook without an extra
     * library, so it runs as soon as the page starts (and again when it finishes, which does nothing
     * if it already ran). Scripts that read these values before that can still see the real ones,
     * and frames inside the page are not covered.
     */
    private fun protect(v: WebView, url: String) {
        if (fpJs.isEmpty() || !url.startsWith("http") || url.contains(GAMES_HOST) || !store.settingBool("fingerprint")) return
        v.evaluateJavascript(fpJs, null)
    }

    private fun devTools() {
        val t = curTab() ?: return
        if (!t.hasWeb || t.internal) return
        val js = Ext.text(this, "devtools.js")
        if (js.isEmpty()) { toast("Developer tools are not bundled in this build"); return }
        t.web.evaluateJavascript(js + ";window.dispatchEvent(new CustomEvent('orbit-devtools',{detail:'console'}));", null)
    }

    // ------------------------------------------------------------------ split view

    private var split: Tab? = null

    /** Puts the current tab in the holder, and the split tab under it when there is one. */
    private fun placeWebs() {
        for (i in 0 until holder.childCount) (holder.getChildAt(i) as? ViewGroup)?.removeAllViews()
        holder.removeAllViews()
        val t = curTab() ?: return
        val sp = split
        if (sp == null || sp === t || !sp.hasWeb) {
            if (t.hasWeb) { (t.web.parent as? ViewGroup)?.removeView(t.web); holder.addView(t.web, FrameLayout.LayoutParams(-1, -1)) }
            return
        }
        val col = LinearLayout(this)
        col.orientation = LinearLayout.VERTICAL
        val top = FrameLayout(this)
        if (t.hasWeb) { (t.web.parent as? ViewGroup)?.removeView(t.web); top.addView(t.web, FrameLayout.LayoutParams(-1, -1)) }
        col.addView(top, LinearLayout.LayoutParams(-1, 0, 1f))
        val strip = LinearLayout(this)
        strip.orientation = LinearLayout.HORIZONTAL
        strip.gravity = Gravity.CENTER_VERTICAL
        strip.setBackgroundColor(p.strip)
        strip.setPadding(dp(this, 14), 0, dp(this, 4), 0)
        val lab = TextView(this)
        lab.text = "Split view  ·  " + sp.title.ifEmpty { "New tab" }
        lab.textSize = 13f
        lab.setTextColor(p.ink)
        lab.maxLines = 1
        lab.ellipsize = android.text.TextUtils.TruncateAt.END
        strip.addView(lab, LinearLayout.LayoutParams(0, -2, 1f))
        val sw = TextView(this)
        sw.text = "Swap"
        sw.textSize = 13f
        sw.setTextColor(p.accent)
        sw.typeface = android.graphics.Typeface.DEFAULT_BOLD
        sw.setPadding(dp(this, 12), dp(this, 10), dp(this, 12), dp(this, 10))
        sw.setOnClickListener { val a = tabs.indexOf(sp); split = t; select(a) }
        strip.addView(sw)
        val x = IconView(this, "close", p.soft)
        x.setOnClickListener { closeSplit() }
        strip.addView(x, LinearLayout.LayoutParams(dp(this, 40), dp(this, 40)))
        col.addView(strip, LinearLayout.LayoutParams(-1, dpt(this, 40)))
        val bottom = FrameLayout(this)
        (sp.web.parent as? ViewGroup)?.removeView(sp.web)
        bottom.addView(sp.web, FrameLayout.LayoutParams(-1, -1))
        col.addView(bottom, LinearLayout.LayoutParams(-1, 0, 1f))
        holder.addView(col, FrameLayout.LayoutParams(-1, -1))
    }

    private fun openSplit(url: String) {
        val t = Tab()
        t.ws = curWs
        tabs.add(t)
        split = t
        t.pending = null
        openUrl(t, url)
        placeWebs()
        refreshBar()
    }

    private fun closeSplit() {
        val sp = split ?: return
        split = null
        closeTab(tabs.indexOf(sp))
        placeWebs()
    }

    // ------------------------------------------------------------------ address bar suggestions

    private class Sug(val icon: String, val main: String, val sub: String, val run: () -> Unit)

    private fun hideSuggest() { if (::sugScroll.isInitialized) sugScroll.visibility = View.GONE }

    private val quickActions: List<Pair<String, () -> Unit>> by lazy {
        listOf<Pair<String, () -> Unit>>(
            "Settings" to { openInternalTab("orbit://settings") }, "Bookmarks" to { openInternalTab("orbit://bookmarks") },
            "History" to { openInternalTab("orbit://history") }, "Downloads" to { openInternalTab("orbit://downloads") },
            "Passwords" to { openInternalTab("orbit://passwords") }, "Autofill" to { openInternalTab("orbit://autofill") },
            "Reading list" to { openInternalTab("orbit://reading") }, "Notes" to { openInternalTab("orbit://notes") },
            "Music" to { openInternalTab("orbit://music") }, "New private tab" to { newTab(home, true) },
            "Reader mode" to { readerMode() }, "Translate page" to { pickLanguage { translatePage(it) } }, "Send to your devices" to { sendToDevices() }, "Find in page" to { openFind() }, "Print page" to { printPage() }, "QR code for this page" to { curTab()?.let { if (it.hasWeb && !it.internal) showQr(it.url) } },
            "Developer tools" to { devTools() }, "Split view" to { if (split == null) openSplit(home) else closeSplit() },
            "Reload page" to { curTab()?.let { if (it.hasWeb) it.web.reload() } }, "Clear browsing data" to { openInternalTab("orbit://settings") }
        )
    }

    private fun suggestFor(raw: String) {
        val q = raw.trim()
        if (!store.settingBool("suggest") || q.isEmpty() || q.startsWith("orbit://")) { hideSuggest(); return }
        val lq = q.lowercase()
        val out = ArrayList<Sug>()
        val ans = Suggest.convert(q) ?: Suggest.calc(q)?.let { Suggest.fmt(it) }
        if (ans != null) out.add(Sug("=", ans, if (Suggest.convert(q) != null) "Conversion" else "$q  ·  Calculator") { address.setText(ans.substringAfter(" = ")); address.setSelection(address.text.length) })
        if (!q.contains(' ') && q.contains('.')) out.add(Sug("→", q, "Go to this address") { load(q); hideKeys() })
        out.add(Sug("⌕", q, "Search") { load(q); hideKeys() })
        if (q.length >= 3) { var n = 0; for ((l, f) in quickActions) if (n < 2 && l.lowercase().contains(lq)) { n++; out.add(Sug("⚙", l, "Action") { hideKeys(); f() }) } }
        val seen = HashSet<String>()
        var tn = 0
        for ((i, x) in tabs.withIndex()) {
            if (tn >= 2 || i == cur || x.priv || x.internal || x.url.isEmpty()) continue
            if (x.title.lowercase().contains(lq) || x.url.lowercase().contains(lq)) { tn++; seen.add(x.url); out.add(Sug("▭", x.title.ifEmpty { x.url }, "Switch to this tab") { hideKeys(); select(i) }) }
        }
        val bm = store.bookmarks(); var bn = 0
        for (i in 0 until bm.length()) {
            val b = bm.getJSONObject(i); val u = b.optString("url")
            if (bn >= 3 || u in seen) continue
            if (b.optString("title").lowercase().contains(lq) || u.lowercase().contains(lq)) { bn++; seen.add(u); out.add(Sug("★", b.optString("title").ifEmpty { u }, u) { load(u); hideKeys() }) }
        }
        val hs = store.history(); var hn = 0
        for (i in 0 until hs.length()) {
            if (hn >= 4) break
            val h = hs.getJSONObject(i); val u = h.optString("url")
            if (u in seen) continue
            if (u.lowercase().contains(lq) || h.optString("title").lowercase().contains(lq)) { hn++; seen.add(u); out.add(Sug("◷", h.optString("title").ifEmpty { u }, u) { load(u); hideKeys() }) }
        }
        paintSuggest(out.take(9))
    }

    private fun paintSuggest(items: List<Sug>) {
        sugList.removeAllViews()
        for (it in items) {
            val row = LinearLayout(this)
            row.orientation = LinearLayout.HORIZONTAL
            row.gravity = Gravity.CENTER_VERTICAL
            row.setPadding(dp(this, 18), dp(this, 8), dp(this, 14), dp(this, 8))
            row.minimumHeight = dp(this, 56)
            row.background = android.graphics.drawable.RippleDrawable(android.content.res.ColorStateList.valueOf(p.field), null, android.graphics.drawable.ColorDrawable(0xFFFFFFFF.toInt()))
            val ic = TextView(this)
            ic.text = it.icon
            ic.textSize = 17f
            ic.gravity = Gravity.CENTER
            ic.setTextColor(p.faint)
            row.addView(ic, LinearLayout.LayoutParams(dp(this, 30), -2))
            val col = LinearLayout(this)
            col.orientation = LinearLayout.VERTICAL
            val m = TextView(this)
            m.text = it.main
            m.textSize = 16f
            m.setTextColor(p.ink)
            m.maxLines = 1
            m.ellipsize = android.text.TextUtils.TruncateAt.END
            col.addView(m)
            if (it.sub.isNotEmpty()) {
                val sb = TextView(this)
                sb.text = it.sub
                sb.textSize = 12.5f
                sb.setTextColor(p.faint)
                sb.maxLines = 1
                sb.ellipsize = android.text.TextUtils.TruncateAt.END
                col.addView(sb)
            }
            row.addView(col, LinearLayout.LayoutParams(0, -2, 1f).also { lp -> lp.leftMargin = dp(this, 14) })
            val run = it.run
            row.setOnClickListener { hideSuggest(); run() }
            sugList.addView(row)
        }
        val lp = sugScroll.layoutParams as FrameLayout.LayoutParams
        if (store.settingBool("bottombar")) { lp.gravity = Gravity.BOTTOM; lp.bottomMargin = topBar.height; lp.topMargin = 0 }
        else { lp.gravity = Gravity.TOP; lp.topMargin = topBar.bottom + dp(this, 3); lp.bottomMargin = 0 }
        sugScroll.layoutParams = lp
        sugScroll.visibility = if (items.isEmpty()) View.GONE else View.VISIBLE
    }

    // ------------------------------------------------------------------ touch niceties

    private fun groupColor(name: String): Int {
        val cols = intArrayOf(0xFF1A73E8.toInt(), 0xFFD93025.toInt(), 0xFF188038.toInt(), 0xFFE37400.toInt(), 0xFF9334E6.toInt(), 0xFF12A4AF.toInt(), 0xFFE52592.toInt())
        return cols[Math.abs(name.lowercase().hashCode()) % cols.size]
    }

    private fun addToHome(t: Tab) {
        try {
            val sm = getSystemService(android.content.pm.ShortcutManager::class.java)
            if (sm == null || !sm.isRequestPinShortcutSupported) { toast("Your launcher cannot add shortcuts"); return }
            val i = Intent(Intent.ACTION_VIEW, Uri.parse(t.url), this, MainActivity::class.java)
            val info = android.content.pm.ShortcutInfo.Builder(this, "site" + Math.abs(t.url.hashCode()))
                .setShortLabel(t.title.ifEmpty { hostOf(t.url) }.take(24))
                .setIcon(android.graphics.drawable.Icon.createWithResource(this, applicationInfo.icon))
                .setIntent(i).build()
            sm.requestPinShortcut(info, null)
        } catch (e: Exception) { toast("Could not add the shortcut") }
    }

    private fun showBar(on: Boolean) {
        if ((topBar.visibility == View.VISIBLE) == on) return
        topBar.visibility = if (on) View.VISIBLE else View.GONE
    }

    /** Long-press on a link or an image: Orbit's own sheet with the usual choices. */
    private fun pressMenu(t: Tab, w: WebView): Boolean {
        if (t.internal) return false
        val h = w.hitTestResult
        val extra = h.extra ?: return false
        return when (h.type) {
            WebView.HitTestResult.SRC_ANCHOR_TYPE -> { showPress(w, extra, null); true }
            WebView.HitTestResult.IMAGE_TYPE -> { showPress(w, null, extra); true }
            WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE -> {
                // For a linked picture the extra is the picture; the page is asked for the link itself.
                val hd = Handler(Looper.getMainLooper()) { m -> showPress(w, m.data?.getString("url")?.ifEmpty { null }, extra); true }
                w.requestFocusNodeHref(hd.obtainMessage())
                true
            }
            else -> false
        }
    }

    private fun showPress(w: WebView, link: String?, image: String?) {
        val rows = ArrayList<Row>()
        if (link != null) {
            rows.add(Row("Open in new tab", icon = "tab") { newTab(link) })
            rows.add(Row("Open in new tab in group", icon = "tab") {
                val cur = curTab()
                if (cur != null) {
                    if (cur.group.isEmpty()) cur.group = "Group " + (tabs.map { it.group }.filter { it.isNotEmpty() }.distinct().size + 1)
                    val g = cur.group
                    newTab(link, cur.priv)
                    curTab()?.group = g
                    saveSession()
                    toast("Opened in $g")
                }
            })
            rows.add(Row("Download link", icon = "dl") { startDownload(link, w.settings.userAgentString, null, null) })
            rows.add(Row("Open in private tab", icon = "incog") { newTab(link, true) })
            rows.add(Row("Open in split view", icon = "tab") { openSplit(link) })
            rows.add(Row("Save link to reading list", icon = "book") { store.readingAdd(link, link, ""); toast("Saved to your reading list"); refreshInternalPages("reading") })
            rows.add(Row("Copy link address", icon = "share") { copyText(link); toast("Link copied") })
            rows.add(Row("Share link", icon = "share") { shareUrl(link) })
        }
        if (image != null) {
            rows.add(Row("Open image in new tab", icon = "tab") { newTab(image) })
            rows.add(Row("Download image", icon = "dl") { startDownload(image, w.settings.userAgentString, null, null) })
            rows.add(Row("Copy image address", icon = "share") { copyText(image); toast("Address copied") })
            rows.add(Row("Share image", icon = "share") { shareUrl(image) })
            if (image.startsWith("http")) rows.add(Row("Search image with Google Lens", sub = "Opens Google Lens in a new tab", icon = "find") { newTab("https://lens.google.com/uploadbyurl?url=" + android.net.Uri.encode(image)) })
        }
        if (rows.isEmpty()) return
        Dlg.sheet(this, shortUrl(link ?: image ?: ""), rows, null)
    }

    private fun shortUrl(u: String): String = if (u.length > 60) u.take(57) + "\u2026" else u

    private fun copyText(s: String) {
        (getSystemService(CLIPBOARD_SERVICE) as android.content.ClipboardManager).setPrimaryClip(android.content.ClipData.newPlainText("Orbit", if (store.settingBool("strip")) Tracking.clean(s) else s))
    }

    /** Pull down at the top of a page to reload it. */
    private fun pullToRefresh(t: Tab, w: WebView) {
        var y0 = 0f
        var armed = false
        w.setOnTouchListener { v, e ->
            when (e.actionMasked) {
                android.view.MotionEvent.ACTION_DOWN -> { y0 = e.rawY; armed = w.scrollY == 0 && !t.internal }
                android.view.MotionEvent.ACTION_MOVE -> {
                    if (armed && w.scrollY != 0) armed = false
                    if (armed) {
                        val d = e.rawY - y0
                        if (d > 0) { progress.visibility = View.VISIBLE; progress.isIndeterminate = false; progress.progress = (d / dp(this, 180) * 100).toInt().coerceIn(0, 100) }
                    }
                }
                android.view.MotionEvent.ACTION_UP -> {
                    if (armed && e.rawY - y0 > dp(this, 180) && w.scrollY == 0) { w.reload(); toast("Refreshing") }
                    else if (armed) progress.visibility = View.GONE
                    armed = false
                }
                android.view.MotionEvent.ACTION_CANCEL -> { armed = false }
            }
            false
        }
    }

    // ------------------------------------------------------------------ listen to the page

    private var speech: android.speech.tts.TextToSpeech? = null
    private var speaking = false

    private fun listenToggle() {
        if (speaking) { speech?.stop(); speaking = false; toast("Stopped"); return }
        val t = curTab() ?: return
        if (!t.hasWeb || t.internal) return
        t.web.evaluateJavascript("(function(){var e=document.querySelector('article,main')||document.body;return (e.innerText||'').replace(/\\s+/g,' ').slice(0,60000);})()") { r ->
            val text = try { JSONArray("[" + r + "]").getString(0) } catch (e: Exception) { "" }
            if (text.length < 20) { toast("Nothing to read on this page"); return@evaluateJavascript }
            val go = { tts: android.speech.tts.TextToSpeech ->
                var i = 0
                while (i < text.length) {
                    var j = minOf(text.length, i + 3500)
                    if (j < text.length) { val k = text.lastIndexOf(". ", j); if (k > i + 500) j = k + 1 }
                    tts.speak(text.substring(i, j), android.speech.tts.TextToSpeech.QUEUE_ADD, null, "orbit$i")
                    i = j
                }
                speaking = true
                toast("Listening. Open the menu to stop.")
            }
            val ready = speech
            if (ready != null) go(ready)
            else speech = android.speech.tts.TextToSpeech(this) { st ->
                val s2 = speech
                if (st == android.speech.tts.TextToSpeech.SUCCESS && s2 != null) go(s2) else toast("Text to speech is not available")
            }
        }
    }

    private fun capture(t: Tab?) {
        try {
            if (t == null || !t.hasWeb || t.web.width < 10 || t.web.parent == null) return
            val sc = 0.35f
            val bm = android.graphics.Bitmap.createBitmap((t.web.width * sc).toInt(), (t.web.height * sc).toInt(), android.graphics.Bitmap.Config.RGB_565)
            val cv = android.graphics.Canvas(bm); cv.scale(sc, sc); t.web.draw(cv)
            t.thumb = bm
        } catch (e: Throwable) {}
    }

    private fun select(i: Int) {
        if (i !in tabs.indices) return
        capture(curTab())
        showBar(true)
        cur = i
        val t = tabs[i]
        curWs = t.ws
        t.lastUsed = System.currentTimeMillis()
        val pend = t.pending
        if (pend != null) {
            t.pending = null
            openUrl(t, pend)
        }
        if (split === t) split = null
        placeWebs()
        if (enterAnim) {
            // A new tab rises into place, as in Chrome. Android's own animation scale (or Reduce motion) can still shorten it.
            enterAnim = false
            holder.alpha = 0f
            holder.scaleX = 0.94f
            holder.scaleY = 0.94f
            holder.translationY = dp(this, 18).toFloat()
            holder.animate().alpha(1f).scaleX(1f).scaleY(1f).translationY(0f).setDuration(260)
                .setInterpolator(android.view.animation.DecelerateInterpolator(1.6f)).start()
        }
        closeFind()
        refreshBar()
        saveSession()
    }

    private fun closeTab(i: Int) {
        if (i !in tabs.indices) return
        val t = tabs.removeAt(i)
        if (split === t) split = null
        if (!t.priv && !t.internal && t.url.startsWith("http")) {
            closedTabs.removeAll { it.second == t.url }
            closedTabs.add(0, Pair(t.title, t.url))
            while (closedTabs.size > 10) closedTabs.removeAt(closedTabs.size - 1)
        }
        destroyWeb(t)
        if (tabs.isEmpty()) { curWs = t.ws; newTab(home); return }
        if (i == cur || cur >= tabs.size) {
            // Stay in the workspace of the tab that was closed; an emptied workspace gets a fresh tab.
            val next = Workspaces.pick(tabs, t.ws, minOf(i, tabs.size - 1))
            if (next >= 0) select(next) else { curWs = t.ws; newTab(home) }
        } else { if (i < cur) cur--; refreshBar() }
        saveSession()
    }

    private fun destroyWeb(t: Tab) {
        if (!t.hasWeb) return
        val w = t.web
        t.hasWeb = false
        (w.parent as? ViewGroup)?.removeView(w)
        main.post { try { w.destroy() } catch (e: Exception) {} }
        Pdfs.close(t)
    }

    private fun refreshBar() {
        val t = curTab() ?: return
        tabIcon.label = (if (t.priv) tabs.count { it.priv } else Workspaces.count(tabs, t.ws)).toString()
        tabIcon.invalidate()
        applyShortcut()
        // Like Chrome's incognito: no screenshots or recents thumbnails while a private tab is showing.
        if (t.priv) window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE) else window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
        address.setText(if (t.kind == "newtab" && t.internal) "" else t.url)
        updateLock(t)
        progress.visibility = if (t.progress in 1..99) View.VISIBLE else View.GONE
        progress.progress = t.progress
    }

    private fun updateLock(t: Tab) {
        when {
            t.priv -> lockIcon.set("incog", p.accent)
            t.internal -> lockIcon.set("orbit", p.accent)
            t.url.startsWith("https://") || t.url.startsWith("orbit://games") -> lockIcon.set("lock", p.ink)
            t.url.startsWith("http://") -> lockIcon.set("warn", p.danger)
            else -> lockIcon.set("orbit", p.accent)
        }
    }

    // ------------------------------------------------------------------ address and navigation

    private fun load(input: String) {
        hideSuggest()
        val t = curTab() ?: return
        val s = input.trim()
        if (s.isEmpty()) return
        if (s.startsWith("view-source:")) { viewSource(s.removePrefix("view-source:")); return }
        val url = when {
            s.startsWith("http://") || s.startsWith("https://") || s.startsWith("orbit://") -> s
            !s.contains(' ') && s.contains('.') && !s.startsWith(".") -> "https://$s"
            else -> store.searchUrl(s)
        }
        openUrl(t, url)
    }

    /** Removes tracking parameters and, when asked, moves an http:// address to https://. */
    private fun fix(t: Tab, url: String): String {
        var u = url
        if (store.settingBool("strip")) u = Tracking.clean(u)
        if (store.settingBool("httpsonly") && u.startsWith("http://")) {
            val h = hostOf(u)
            val local = h.isEmpty() || h == "localhost" || h.endsWith(".local") || h.endsWith(".lan") || !h.contains('.') || Regex("^[0-9.]+$").matches(h)
            if (!local && h != t.httpOk) { t.httpFallback = u; u = "https://" + u.removePrefix("http://") }
        }
        return u
    }

    private fun realUrl(u: String): String {
        if (u == "orbit://games") return "https://$GAMES_HOST/games/"
        if (u.startsWith("orbit://games/")) return "https://$GAMES_HOST/games/" + u.removePrefix("orbit://games/")
        return u
    }

    private fun displayUrl(u: String): String {
        val pre = "https://$GAMES_HOST/games"
        if (!u.startsWith(pre)) return u
        val rest = u.removePrefix(pre).removePrefix("/")
        return if (rest.isEmpty()) "orbit://games" else "orbit://games/$rest"
    }

    private fun openUrl(t: Tab, url: String) {
        if (url.startsWith("orbit://") && !url.startsWith("orbit://games")) { showInternal(t, url, null); return }
        swapWeb(t, false)
        t.errKind = ""
        t.kind = ""
        t.offlineOf = ""
        t.url = displayUrl(url)
        t.title = t.url
        t.progress = 5
        applyWebSettings(t)
        t.web.loadUrl(fix(t, realUrl(url)))
        if (t === curTab()) refreshBar()
    }

    private val internalNames = setOf(
        "newtab", "bookmarks", "history", "downloads", "settings", "passwords", "autofill",
        "permissions", "version", "viewsource", "pdf", "error", "notes", "music", "traceglyph", "reading", "welcome", "screenshot"
    )

    private fun titleOf(kind: String): String = when (kind) {
        "newtab" -> "New tab"; "bookmarks" -> "Bookmarks"; "history" -> "History"; "downloads" -> "Downloads"
        "settings" -> "Settings"; "passwords" -> "Passwords"; "autofill" -> "Autofill"
        "permissions" -> "Site permissions"; "version" -> "About Orbit"; "viewsource" -> "Page source"
        "notes" -> "Notes"; "reading" -> "Reading list"; "music" -> "Music"; "traceglyph" -> "TraceGlyph"; "welcome" -> "Welcome to Orbit"; "screenshot" -> "Screenshot"; "pdf" -> "PDF"; "error" -> "Can't reach this page"; else -> "Orbit"
    }

    /** Shows one of Orbit's own pages in this tab. `shownUrl` keeps a failed address for Retry. */
    private fun showInternal(t: Tab, url: String, shownUrl: String?) {
        val name = url.removePrefix("orbit://").substringBefore('?').substringBefore('/').lowercase()
        val kind = when (name) {
            "", "newtab" -> "newtab"
            "about" -> "version"
            "vault" -> "passwords"
            "addresses" -> "autofill"
            "sites" -> "permissions"
            else -> if (name in internalNames) name else "newtab"
        }
        if (kind in nativeKinds) {
            // Settings, History, Bookmarks and Downloads are native screens, not web pages.
            if (!t.hasWeb) showInternal(t, "orbit://newtab", null)
            showScreen(kind)
            return
        }
        swapWeb(t, true)
        t.kind = kind
        t.title = titleOf(kind)
        t.url = shownUrl ?: ("orbit://$kind")
        t.progress = 100
        t.web.loadUrl("file:///android_asset/pages/$kind.html")
        if (t === curTab()) refreshBar()
    }

    /** Makes sure the tab has the right kind of web view (Orbit page or web page). */
    private fun swapWeb(t: Tab, internal: Boolean) {
        if (t.hasWeb && t.internal == internal) {
            if ((t === curTab() || t === split) && t.web.parent == null) placeWebs()
            return
        }
        destroyWeb(t)
        t.internal = internal
        t.web = makeWeb(t, internal)
        t.hasWeb = true
        if (t === curTab() || t === split) placeWebs()
    }

    private fun tabOf(v: WebView?): Tab? = tabs.firstOrNull { it.hasWeb && it.web === v }

    private fun goBack() {
        val t = curTab() ?: return
        if (t.hasWeb && t.web.canGoBack() && !t.internal) { t.web.goBack(); return }
        if (tabs.size > 1) closeTab(cur) else moveTaskToBack(true)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (lockView != null) return
        if (screens.isNotEmpty()) { closeScreen(); return }
        if (customView != null) { hideCustom(); return }
        if (findBar.visibility == View.VISIBLE) { closeFind(); return }
        goBack()
    }

    // ------------------------------------------------------------------ web views

    private fun hostOf(u: String?): String = try { Uri.parse(u ?: "").host ?: "" } catch (e: Exception) { "" }

    private fun isBlocked(host: String?): Boolean {
        var h = host?.lowercase() ?: return false
        if (!store.settingBool("block")) return false
        while (true) {
            if (h in blocked) return true
            val i = h.indexOf('.')
            if (i < 0) return false
            h = h.substring(i + 1)
        }
    }

    private val UA_DESKTOP_CUT = Regex("\\(Linux; Android[^)]*\\)")

    private fun applyWebSettings(t: Tab) {
        if (!t.hasWeb || t.internal) return
        val s = t.web.settings
        // A site the person opened as a desktop page before stays that way.
        if (!t.desktop && t.url.startsWith("http") && store.desktopSite(hostOf(t.url))) t.desktop = true
        s.textZoom = store.settingInt("zoom")
        s.allowFileAccess = false
        val want = t.desktop
        val base = WebSettings.getDefaultUserAgent(this)
        s.userAgentString = if (want) base.replace(UA_DESKTOP_CUT, "(X11; Linux x86_64)").replace(" Mobile", "") else base
        s.useWideViewPort = want
        s.loadWithOverviewMode = want
    }

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    private fun makeWeb(t: Tab, internal: Boolean): WebView {
        val w = WebView(this)
        // Orbit pages sit on the page colour, so nothing flashes white or paper-coloured while they load.
        w.setBackgroundColor(if (internal) (if (p.dark) 0xFF171D2A.toInt() else 0xFFF3F6FC.toInt()) else p.paper)
        val s = w.settings
        s.javaScriptEnabled = true
        s.domStorageEnabled = !internal
        s.allowContentAccess = false
        s.builtInZoomControls = !internal
        s.displayZoomControls = false
        if (internal) {
            s.allowFileAccess = true
            s.setSupportZoom(false)
            w.addJavascriptInterface(Bridge(this, t), "orbit")
            w.webViewClient = internalClient(t)
            w.webChromeClient = WebChromeClient()
            return w
        }
        s.allowFileAccess = false
        s.setSupportMultipleWindows(true)
        s.javaScriptCanOpenWindowsAutomatically = false
        s.mediaPlaybackRequiresUserGesture = true
        s.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        s.setGeolocationEnabled(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(w, !store.settingBool("block"))
        w.setDownloadListener { url, ua, cd, mimeType, _ -> startDownload(url, ua, cd, mimeType) }
        w.webViewClient = webClient(t)
        w.webChromeClient = chromeClient(t)
        w.setOnLongClickListener { v -> pressMenu(t, v as WebView) }
        pullToRefresh(t, w)
        w.setOnScrollChangeListener { _, _, y, _, oy ->
            if (!store.settingBool("hidebar") || t !== curTab() || split != null) return@setOnScrollChangeListener
            if (y <= 4 || y < oy - 6) showBar(true) else if (y > oy + 10 && y > dp(this, 120)) showBar(false)
        }
        w.setFindListener { active, total, done ->
            if (done) findCount.text = if (total == 0) "0/0" else "${active + 1}/$total"
        }
        return w
    }

    private fun internalClient(t: Tab) = object : WebViewClient() {
        override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest): WebResourceResponse? {
            val u = r.url
            if (u.scheme == "file" && (u.path ?: "").startsWith("/android_asset/")) return null
            if (u.scheme == "data" || u.scheme == "blob") return null
            // Only the Music page streams from the network (Audius and the radio directory); every other Orbit page stays offline.
            if (t.kind == "music" && u.scheme == "https") return null
            // Password checkup asks one service for hash prefixes only (see passwords.html).
            if (t.kind == "passwords" && u.scheme == "https" && u.host == "api.pwnedpasswords.com") return null
            return WebAssets.empty("text/plain") // Orbit's own pages never touch the network
        }

        override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean {
            val u = r.url.toString()
            if (u.startsWith("file:///android_asset/")) return false
            main.post { if (t === curTab() || tabs.contains(t)) openUrl(t, u) }
            return true
        }
    }

    private fun webClient(t: Tab) = object : WebViewClient() {
        override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest): WebResourceResponse? {
            val host = r.url.host
            if (host == GAMES_HOST) {
                val path = r.url.path ?: "/"
                if (path.startsWith("/_filters/")) return WebAssets.filter(assets, path.removePrefix("/_filters/"))
                return WebAssets.game(assets, path)
            }
            return if (isBlocked(host)) WebAssets.empty("text/plain") else null
        }

        override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean {
            val u = r.url
            val s = u.scheme ?: return false
            if (s == "http" || s == "https") {
                if (r.isForMainFrame && (u.path ?: "").lowercase().endsWith(".pdf") && u.host != GAMES_HOST) {
                    main.post { openPdf(t, u.toString()) }
                    return true
                }
                if (r.isForMainFrame && u.host != GAMES_HOST) {
                    val hostNow = u.host ?: ""
                    main.post {
                        val want = store.desktopSite(hostNow)
                        if (want && !t.desktop) { t.desktop = true; applyWebSettings(t); v.reload() }
                    }
                    val fixed = fix(t, u.toString())
                    if (fixed != u.toString()) { main.post { v.loadUrl(fixed) }; return true }
                }
                return false
            }
            if (s == "orbit") { main.post { openUrl(t, u.toString()) }; return true }
            if (s == "about" || s == "blob" || s == "data" || s == "javascript") return false
            // Other apps open only when the person tapped (a page cannot launch apps on its own), and
            // never for local files.
            if (s == "file" || s == "content") return true
            if (!r.hasGesture()) return true
            try { startActivity(Intent(Intent.ACTION_VIEW, u)) } catch (e: Exception) {}
            return true
        }

        override fun onPageStarted(v: WebView, url: String, f: Bitmap?) {
            if (!url.startsWith("file://")) v.settings.allowFileAccess = false
            protect(v, url)
            t.url = if (url.startsWith("file://") && t.offlineOf.isNotEmpty()) t.offlineOf else displayUrl(url)
            t.progress = 5
            if (t === curTab()) refreshBar()
        }

        override fun onPageFinished(v: WebView, url: String) {
            t.url = displayUrl(url)
            t.title = v.title ?: t.url
            t.progress = 100
            if (!t.priv && store.settingBool("savehist") && url.startsWith("http") && !url.contains(GAMES_HOST)) store.historyAdd(t.title, url)
            protect(v, url)
            if (injectJs.isNotEmpty()) v.evaluateJavascript(injectJs, null)
            addOns(v, url)
            if (t === curTab()) refreshBar()
            if (t === curTab() && !t.internal && url.startsWith("http") && store.settingBool("translateprompt") && !translated.contains(t)) offerTranslate(v, url)
            main.post { refreshInternalPages("history") }
        }

        override fun onReceivedError(v: WebView, r: WebResourceRequest, e: WebResourceError) {
            if (!r.isForMainFrame) return
            val failed = r.url.toString()
            if (t.httpFallback.isNotEmpty() && failed.startsWith("https://") && hostOf(failed) == hostOf(t.httpFallback)) {
                val plain = t.httpFallback
                t.httpFallback = ""
                main.post {
                    Dlg.confirm(this@MainActivity, "No secure version of this site", hostOf(plain) + " does not offer HTTPS. Open it without encryption? Anything you type there could be read by others on the network.", "Open anyway", "Go back") { ok ->
                        if (ok) { t.httpOk = hostOf(plain); t.web.loadUrl(plain) } else if (t.web.canGoBack()) t.web.goBack() else openUrl(t, home)
                    }
                }
                return
            }
            val kind = when (e.errorCode) {
                ERROR_HOST_LOOKUP -> "dns"
                ERROR_CONNECT, ERROR_TIMEOUT, ERROR_IO -> "conn"
                else -> "conn"
            }
            main.post { showError(t, failed, if (!online()) "offline" else kind) }
        }

        override fun onReceivedSslError(v: WebView, h: SslErrorHandler, e: SslError) {
            h.cancel()
            val failed = e.url ?: t.url
            main.post { showError(t, failed, "ssl") }
        }
    }

    private fun online(): Boolean {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        return cm.activeNetwork != null
    }

    private fun showError(t: Tab, failedUrl: String, kind: String) {
        if (!tabs.contains(t)) return
        t.errKind = kind
        showInternal(t, "orbit://error", failedUrl)
    }

    private fun chromeClient(t: Tab) = object : WebChromeClient() {
        override fun onProgressChanged(v: WebView, pr: Int) {
            t.progress = pr
            if (t === curTab()) refreshBar()
        }

        override fun onReceivedTitle(v: WebView, title: String?) { t.title = title ?: "" }

        override fun onCreateWindow(v: WebView, dialog: Boolean, user: Boolean, msg: android.os.Message): Boolean {
            if (!user) return false // pop-ups a page opens by itself are refused
            val nt = Tab()
            nt.ws = curWs
            tabs.add(nt)
            select(tabs.size - 1)
            swapWeb(nt, false)
            (msg.obj as WebView.WebViewTransport).webView = nt.web
            msg.sendToTarget()
            return true
        }

        override fun onCloseWindow(v: WebView) {
            val i = tabs.indexOfFirst { it.hasWeb && it.web === v }
            if (i >= 0) closeTab(i)
        }

        override fun onShowFileChooser(v: WebView, cb: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            fileCb?.onReceiveValue(null)
            fileCb = cb
            return try { startActivityForResult(params.createIntent(), 77); true } catch (e: Exception) { fileCb = null; false }
        }

        override fun onShowCustomView(view: View, cb: CustomViewCallback) {
            if (customView != null) { cb.onCustomViewHidden(); return }
            customView = view
            customCb = cb
            view.setBackgroundColor(Color.BLACK)
            root.addView(view, FrameLayout.LayoutParams(-1, -1))
            window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        }

        override fun onHideCustomView() { hideCustom() }

        // alert(), confirm() and prompt() from a page use Orbit's own dialogs.
        override fun onJsAlert(v: WebView, url: String?, message: String?, r: JsResult): Boolean {
            Dlg.alert(this@MainActivity, hostOf(url).ifEmpty { "This page" } + " says", message) { r.confirm() }
            return true
        }

        override fun onJsConfirm(v: WebView, url: String?, message: String?, r: JsResult): Boolean {
            Dlg.confirm(this@MainActivity, hostOf(url).ifEmpty { "This page" } + " says", message) { ok -> if (ok) r.confirm() else r.cancel() }
            return true
        }

        override fun onJsBeforeUnload(v: WebView, url: String?, message: String?, r: JsResult): Boolean {
            Dlg.confirm(this@MainActivity, "Leave this page?", "Changes you made may not be saved.", "Leave", "Stay") { ok -> if (ok) r.confirm() else r.cancel() }
            return true
        }

        override fun onJsPrompt(v: WebView, url: String?, message: String?, def: String?, r: JsPromptResult): Boolean {
            if (message == "\u0001orbit:$token") {
                // Orbit's own autofill script talking to the app; answered, never shown.
                handleWebAsk(v, url ?: "", def ?: "{}", r)
                return true
            }
            Dlg.prompt(this@MainActivity, hostOf(url).ifEmpty { "This page" } + " says", message, def ?: "") { s ->
                if (s == null) r.cancel() else r.confirm(s)
            }
            return true
        }

        override fun onPermissionRequest(r: PermissionRequest) {
            main.post { askMedia(r) }
        }

        override fun onGeolocationPermissionsShowPrompt(origin: String, cb: GeolocationPermissions.Callback) {
            main.post { askLocation(origin, cb) }
        }
    }

    private fun hideCustom() {
        customView?.let { root.removeView(it) }
        customView = null
        customCb?.onCustomViewHidden()
        customCb = null
        window.decorView.systemUiVisibility = if (p.dark) View.SYSTEM_UI_FLAG_VISIBLE else View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(req: Int, res: Int, data: Intent?) {
        if (req == 77) {
            fileCb?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data))
            fileCb = null
        } else if (req == 93) {
            if (res == Activity.RESULT_OK) { lockView?.let { root.removeView(it) }; lockView = null }
        } else super.onActivityResult(req, res, data)
    }

    override fun onDestroy() {
        try { unregisterReceiver(updDone) } catch (e: Exception) {}
        try { speech?.shutdown() } catch (e: Exception) {}
        if (isFinishing && store.settingBool("clearexit")) {
            store.historyClear()
            try { CookieManager.getInstance().removeAllCookies(null); CookieManager.getInstance().flush(); android.webkit.WebStorage.getInstance().deleteAllData() } catch (e: Exception) {}
            for (x in tabs) if (x.hasWeb && !x.internal) { x.web.clearCache(true); x.web.clearHistory() }
        }
        tabs.forEach { destroyWeb(it) }
        super.onDestroy()
    }

    // ------------------------------------------------------------------ tab switcher and menu

    private fun hostLine(t: Tab): String = if (t.internal) "Orbit" else hostOf(realUrl(t.url)).ifEmpty { t.url }

    private fun showTabs() {
        val a = this
        capture(curTab())
        val d = android.app.Dialog(a)
        d.requestWindowFeature(android.view.Window.FEATURE_NO_TITLE)
        val page = LinearLayout(a)
        page.orientation = LinearLayout.VERTICAL
        page.setBackgroundColor(p.strip)
        val head = LinearLayout(a)
        head.orientation = LinearLayout.HORIZONTAL
        head.gravity = Gravity.CENTER_VERTICAL
        head.setPadding(dp(a, 20), dp(a, 14), dp(a, 12), dp(a, 8))
        val title = TextView(a)
        title.textSize = 26f
        title.setTextColor(p.ink)
        head.addView(title, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        fun chip(label: String, color: Int, fn: () -> Unit): TextView {
            val c = TextView(a)
            c.text = label
            c.textSize = 14f
            c.setTextColor(color)
            c.typeface = android.graphics.Typeface.DEFAULT_BOLD
            c.gravity = Gravity.CENTER
            c.setPadding(dp(a, 16), 0, dp(a, 16), 0)
            c.background = rounded(p.paper, dp(a, 20).toFloat())
            c.setOnClickListener { fn() }
            return c
        }
        val chipLp = { val l = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(a, 40)); l.leftMargin = dp(a, 8); l }
        head.addView(chip("Private", p.accent) { d.dismiss(); newTab(home, true) }, chipLp())
        head.addView(chip("Close all", p.danger) {
            Dlg.confirm(a, "Close all tabs?", "Pinned tabs stay open." + (if (curWs.isEmpty()) "" else " Only tabs in " + curWs + " are closed."), "Close", danger = true) { ok ->
                if (ok) {
                    val keep = tabs.filter { it.pinned || !shownIn(it) }
                    tabs.filter { it !in keep }.forEach { destroyWeb(it) }
                    tabs.retainAll(keep.toSet())
                    if (privView) privView = false
                    val first = tabs.indexOfFirst { !it.priv && it.ws == curWs }
                    if (first < 0) newTab(home) else select(first)
                    d.dismiss()
                }
            }
        }, chipLp())
        page.addView(head)
        var privView = curTab()?.priv == true
        var applyMode: () -> Unit = {}
        // Tabs / Private, as in Chrome: private tabs live in their own view.
        val seg = LinearLayout(a)
        seg.orientation = LinearLayout.HORIZONTAL
        seg.background = rounded(p.field, dp(a, 22).toFloat())
        seg.setPadding(dp(a, 3), dp(a, 3), dp(a, 3), dp(a, 3))
        val segTabs = TextView(a)
        val segPriv = TextView(a)
        fun segStyle(v: TextView, label: String, on: Boolean) {
            v.text = label
            v.textSize = 14f
            v.typeface = android.graphics.Typeface.DEFAULT_BOLD
            v.gravity = Gravity.CENTER
            v.setTextColor(if (on) Color.WHITE else p.soft)
            v.background = rounded(if (on) p.accent else 0, dp(a, 19).toFloat())
        }
        segTabs.setOnClickListener { privView = false; applyMode() }
        segPriv.setOnClickListener { privView = true; applyMode() }
        seg.addView(segTabs, LinearLayout.LayoutParams(dp(a, 120), dp(a, 38)))
        seg.addView(segPriv, LinearLayout.LayoutParams(dp(a, 120), dp(a, 38)))
        val modeRow = LinearLayout(a)
        modeRow.gravity = Gravity.CENTER_HORIZONTAL
        modeRow.setPadding(dp(a, 16), 0, dp(a, 16), dp(a, 10))
        modeRow.addView(seg)
        page.addView(modeRow)
        val wsScroll = android.widget.HorizontalScrollView(a)
        wsScroll.isHorizontalScrollBarEnabled = false
        val wsRow = LinearLayout(a)
        wsRow.orientation = LinearLayout.HORIZONTAL
        wsRow.setPadding(dp(a, 16), 0, dp(a, 16), dp(a, 6))
        wsScroll.addView(wsRow)
        page.addView(wsScroll, LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT))
        val sv = android.widget.ScrollView(a)
        val grid = LinearLayout(a)
        grid.orientation = LinearLayout.VERTICAL
        grid.setPadding(dp(a, 10), dp(a, 4), dp(a, 10), dp(a, 20))
        sv.addView(grid)
        sv.clipToPadding = false
        sv.setPadding(0, 0, 0, dp(a, 84))
        page.addView(sv, LinearLayout.LayoutParams(-1, 0, 1f))

        fun shownIn(t: Tab): Boolean = if (privView) t.priv else (!t.priv && t.ws == curWs)
        var refreshChips: () -> Unit = {}
        fun rebuild() {
            val shown = tabs.count { shownIn(it) }
            title.text = (if (privView) "Private  ·  " else if (curWs.isEmpty()) "" else curWs + "  ·  ") + (if (shown == 1) "1 tab" else "$shown tabs")
            grid.removeAllViews()
            var row: LinearLayout? = null
            var k = 0
            for ((i, t) in tabs.withIndex()) {
                if (!shownIn(t)) continue
                if (k % 2 == 0) {
                    row = LinearLayout(a)
                    row.orientation = LinearLayout.HORIZONTAL
                    grid.addView(row, LinearLayout.LayoutParams(-1, ViewGroup.LayoutParams.WRAP_CONTENT))
                }
                k++
                val card = LinearLayout(a)
                card.orientation = LinearLayout.VERTICAL
                card.setPadding(dp(a, 14), dp(a, 10), dp(a, 6), dp(a, 12))
                val gc = if (t.group.isNotEmpty()) groupColor(t.group) else 0
                card.background = rounded(p.paper, dp(a, 22).toFloat(), if (i == cur) p.accent else gc, if (i == cur || gc != 0) dp(a, 2) else 0)
                val top = LinearLayout(a)
                top.orientation = LinearLayout.HORIZONTAL
                top.gravity = Gravity.CENTER_VERTICAL
                val tt = TextView(a)
                tt.text = (if (t.group.isNotEmpty()) "[" + t.group + "] " else "") + (if (t.priv) "Private · " else "") + (if (t.pinned) "• " else "") + t.title.ifEmpty { t.url }
                tt.maxLines = 2
                tt.ellipsize = android.text.TextUtils.TruncateAt.END
                tt.textSize = 14f
                tt.setTextColor(p.ink)
                tt.typeface = android.graphics.Typeface.DEFAULT_BOLD
                top.addView(tt, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
                if (!t.pinned) {
                    val x = IconView(a, "close", p.soft)
                    x.setOnClickListener {
                        closeTab(tabs.indexOf(t))
                        if (tabs.isEmpty()) d.dismiss() else rebuild()
                    }
                    top.addView(x, LinearLayout.LayoutParams(dp(a, 34), dp(a, 34)))
                }
                card.addView(top)
                val th = t.thumb
                if (th != null && !t.priv) {
                    val iv = android.widget.ImageView(a)
                    iv.setImageBitmap(th)
                    iv.scaleType = android.widget.ImageView.ScaleType.CENTER_CROP
                    iv.background = rounded(p.field, dp(a, 10).toFloat())
                    iv.clipToOutline = true
                    iv.outlineProvider = object : android.view.ViewOutlineProvider() { override fun getOutline(v: View, o: android.graphics.Outline) { o.setRoundRect(0, 0, v.width, v.height, dp(a, 10).toFloat()) } }
                    card.addView(iv, LinearLayout.LayoutParams(-1, dp(a, 110)).also { it.topMargin = dp(a, 8); it.bottomMargin = dp(a, 2) })
                }
                if (th == null || t.priv) {
                    val ph = TextView(a)
                    ph.text = if (t.priv) "Private" else (hostLine(t).trim().take(1).uppercase().ifEmpty { "O" })
                    ph.gravity = Gravity.CENTER
                    ph.textSize = if (t.priv) 15f else 34f
                    ph.setTextColor(if (t.priv) p.soft else p.accent)
                    ph.typeface = android.graphics.Typeface.DEFAULT_BOLD
                    ph.background = rounded(p.field, dp(a, 14).toFloat())
                    card.addView(ph, LinearLayout.LayoutParams(-1, dp(a, 110)).also { it.topMargin = dp(a, 8); it.bottomMargin = dp(a, 2) })
                }
                val sub = TextView(a)
                sub.text = hostLine(t)
                sub.maxLines = 1
                sub.ellipsize = android.text.TextUtils.TruncateAt.END
                sub.textSize = 12.5f
                sub.setTextColor(p.faint)
                card.addView(sub)
                card.minimumHeight = dp(a, 92)
                if (t.priv) sub.text = "Not saved"
                card.setOnClickListener { d.dismiss(); select(tabs.indexOf(t)) }
                card.setOnLongClickListener {
                    val rows = ArrayList<Row>()
                    rows.add(Row(if (t.pinned) "Unpin tab" else "Pin tab") { togglePin(t); rebuild() })
                    rows.add(Row(if (t.group.isEmpty()) "Add to group" else "Group: " + t.group, sub = if (t.group.isEmpty()) null else "Tap to rename") {
                        Dlg.prompt(a, "Tab group", "Name the group. Leave it empty to remove this tab from it.", t.group) { name ->
                            if (name != null) { t.group = name.trim().take(24); saveSession(); rebuild() }
                        }
                    })
                    if (!t.priv) rows.add(Row("Open in split view") { d.dismiss(); val u = t.pending ?: realUrl(t.url); if (split == null && t !== curTab()) { split = t; placeWebs() } else openSplit(if (t.internal) t.url else u) })
                    rows.add(Row("Duplicate") { val u = t.pending ?: realUrl(t.url); d.dismiss(); newTab(if (t.internal) t.url else u) })
                    rows.add(Row("Move to workspace", sub = if (t.ws.isEmpty()) "Now in Main" else "Now in " + t.ws) { moveToWorkspace(a, t) { rebuild(); refreshChips() } })
                    rows.add(Row("Close other tabs", danger = true) {
                        val gone = tabs.filter { it !== t && !it.pinned && it.ws == t.ws && it.priv == t.priv }
                        gone.forEach { destroyWeb(it) }
                        tabs.removeAll(gone.toSet())
                        select(tabs.indexOf(t)); rebuild()
                    })
                    Dlg.sheet(a, t.title.take(50), rows)
                    true
                }
                val lp = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
                lp.setMargins(dp(a, 5), dp(a, 5), dp(a, 5), dp(a, 5))
                row?.addView(card, lp)
            }
            if (k == 0) {
                val none = TextView(a)
                none.text = if (privView) "No private tabs. Nothing you do in them is saved in Orbit." else "No tabs in this workspace yet. Tap New tab to start one."
                none.textSize = 14f
                none.setTextColor(p.soft)
                none.setPadding(dp(a, 12), dp(a, 24), dp(a, 12), dp(a, 12))
                grid.addView(none)
            }
            if (k % 2 == 1) {
                val sp = View(a)
                val lp = LinearLayout.LayoutParams(0, 1, 1f)
                lp.setMargins(dp(a, 5), 0, dp(a, 5), 0)
                row?.addView(sp, lp)
            }
        }
        fun chips() {
            wsRow.removeAllViews()
            fun wsChip(label: String, ws: String?, on: Boolean) {
                val c = TextView(a)
                c.text = label
                c.textSize = 13.5f
                c.typeface = android.graphics.Typeface.DEFAULT_BOLD
                c.gravity = Gravity.CENTER
                c.setPadding(dp(a, 14), 0, dp(a, 14), 0)
                c.setTextColor(if (on) Color.WHITE else if (ws == null) p.accent else p.ink)
                c.background = rounded(if (on) p.accent else p.paper, dp(a, 18).toFloat())
                if (ws == null) {
                    c.setOnClickListener {
                        Dlg.prompt(a, "New workspace", "Name it, for example Work or School. Tabs in other workspaces are hidden until you switch back.", "") { name ->
                            if (name != null) {
                                if (Workspaces.add(store, tabs, name)) { curWs = Workspaces.clean(name); saveSession(); chips(); rebuild() }
                                else toast("Pick a different name")
                            }
                        }
                    }
                } else {
                    c.setOnClickListener { curWs = ws; chips(); rebuild() }
                    if (ws.isNotEmpty()) c.setOnLongClickListener {
                        val rows = ArrayList<Row>()
                        rows.add(Row("Rename workspace") {
                            Dlg.prompt(a, "Rename workspace", null, ws) { name ->
                                if (name != null && Workspaces.rename(store, tabs, ws, name)) { if (curWs == ws) curWs = Workspaces.clean(name); saveSession(); chips(); rebuild() }
                            }
                        })
                        rows.add(Row("Delete workspace", sub = "Its tabs move to Main", danger = true) {
                            Workspaces.remove(store, tabs, ws)
                            if (curWs == ws) curWs = Workspaces.MAIN
                            saveSession(); chips(); rebuild()
                        })
                        Dlg.sheet(a, ws, rows)
                        true
                    }
                }
                val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(a, 36))
                lp.rightMargin = dp(a, 8)
                wsRow.addView(c, lp)
            }
            wsChip("Main  " + Workspaces.count(tabs, Workspaces.MAIN), Workspaces.MAIN, curWs.isEmpty())
            for (n in Workspaces.names(store, tabs)) wsChip(n + "  " + Workspaces.count(tabs, n), n, curWs == n)
            wsChip("+  Workspace", null, false)
        }
        refreshChips = { chips() }
        chips()
        rebuild()
        d.setOnDismissListener { curTab()?.let { curWs = it.ws } }
        val fab = TextView(a)
        fab.text = "+  New tab"
        fab.textSize = 16f
        fab.setTextColor(Color.WHITE)
        fab.typeface = android.graphics.Typeface.DEFAULT_BOLD
        fab.gravity = Gravity.CENTER
        fab.setPadding(dp(a, 24), 0, dp(a, 26), 0)
        fab.background = rounded(p.accent, dp(a, 28).toFloat())
        fab.elevation = dp(a, 6).toFloat()
        fab.setOnClickListener { d.dismiss(); newTab(home, privView) }
        val shell = FrameLayout(a)
        shell.setBackgroundColor(p.strip)
        shell.addView(page, FrameLayout.LayoutParams(-1, -1))
        shell.addView(fab, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(a, 56), Gravity.BOTTOM or Gravity.END).also { it.setMargins(0, 0, dp(a, 20), dp(a, 24)) })
        applyMode = {
            segStyle(segTabs, "Tabs", !privView)
            segStyle(segPriv, "Private", privView)
            wsScroll.visibility = if (privView) View.GONE else View.VISIBLE
            fab.text = if (privView) "+  New private tab" else "+  New tab"
            rebuild()
        }
        applyMode()
        d.setContentView(shell)
        d.window?.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        d.window?.setBackgroundDrawableResource(android.R.color.transparent)
        d.window?.statusBarColor = p.strip
        d.window?.navigationBarColor = p.strip
        d.window?.decorView?.systemUiVisibility = if (p.dark) View.SYSTEM_UI_FLAG_VISIBLE else View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        d.show()
    }

    /** Asks which workspace a tab should go to, and moves it. `done` runs afterwards. */
    private fun moveToWorkspace(a: Activity, t: Tab, done: () -> Unit) {
        fun go(ws: String) {
            val old = t.ws
            if (old == ws) return
            t.ws = ws
            if (t === curTab()) {
                // The tab being looked at leaves: carry on in the workspace it left.
                val n = Workspaces.pick(tabs, old, tabs.indexOf(t))
                if (n >= 0) select(n) else { curWs = old; newTab(home) }
            }
            saveSession()
            done()
        }
        val rows = ArrayList<Row>()
        if (t.ws.isNotEmpty()) rows.add(Row("Main") { go(Workspaces.MAIN) })
        for (n in Workspaces.names(store, tabs)) if (n != t.ws) rows.add(Row(n) { go(n) })
        rows.add(Row("New workspace\u2026", icon = "plus") {
            Dlg.prompt(a, "New workspace", "Name it, for example Work or School.", "") { name ->
                if (name != null) { if (Workspaces.add(store, tabs, name)) go(Workspaces.clean(name)) else toast("Pick a different name") }
            }
        })
        Dlg.sheet(a, "Move to workspace", rows)
    }

    /**
     * Lets go of pages nobody has looked at for ten minutes once more than four are open, to save
     * memory and battery. The tab stays in the list and its page loads again when it is opened.
     * Private tabs, Orbit's own pages and the tab being looked at are left alone. A page that was
     * playing sound in the background stops when it goes to sleep.
     */
    private fun sleepTabs() {
        if (!store.settingBool("tabsleep")) return
        val live = tabs.filter { it.hasWeb && !it.internal && !it.priv }
        if (live.size <= 4) return
        val keep = live.sortedByDescending { it.lastUsed }.take(4)
        val now = System.currentTimeMillis()
        for (t in live) {
            if (t in keep || t === curTab() || t === split || now - t.lastUsed < 600000L) continue
            val u = realUrl(t.url)
            if (!u.startsWith("http")) continue
            t.pending = u
            destroyWeb(t)
        }
    }

    private fun togglePin(t: Tab) {
        val curTabRef = curTab()
        tabs.remove(t)
        t.pinned = !t.pinned
        val at = tabs.count { it.pinned }
        tabs.add(minOf(at, tabs.size), t)
        cur = tabs.indexOf(curTabRef)
        if (cur < 0) cur = 0
        saveSession()
    }

    private fun showMenu() {
        val t = curTab() ?: return
        val web = t.hasWeb && !t.internal
        val live = web && t.url.startsWith("http")
        var dlg: Dialog? = null
        // The quick row, as in Chrome: back, forward, bookmark, reload, share.
        val quick = LinearLayout(this)
        quick.orientation = LinearLayout.HORIZONTAL
        quick.setPadding(dp(this, 8), dp(this, 2), dp(this, 8), dp(this, 8))
        fun q(kind: String, on: Boolean, long: (() -> Unit)? = null, fn: () -> Unit) {
            val v = IconView(this, kind, if (on) p.ink else p.faint)
            v.background = rounded(p.field, dp(this, 16).toFloat())
            if (on) v.setOnClickListener { dlg?.dismiss(); fn() }
            if (on && long != null) v.setOnLongClickListener { dlg?.dismiss(); long(); true }
            quick.addView(v, LinearLayout.LayoutParams(0, dp(this, 48), 1f).also { it.setMargins(dp(this, 4), 0, dp(this, 4), 0) })
        }
        val marked = live && store.isBookmarked(t.url)
        q("back", web && t.web.canGoBack(), { showHistoryList(t) }) { t.web.goBack() }
        q("fwd", web && t.web.canGoForward(), { showHistoryList(t) }) { t.web.goForward() }
        q(if (marked) "starfill" else "star", live) {
            if (marked) { store.bookmarkRemove(t.url); toast("Bookmark removed") } else { store.bookmarkAdd(t.title, t.url); toast("Bookmarked") }
            refreshInternalPages("bookmarks"); refreshInternalPages("newtab")
        }
        q("reload", web) { t.web.reload() }
        q("share", live) { shareUrl(t.url) }
        // Like Chrome's menu: the things you reach for first, then "More tools" for the rest.
        val rows = ArrayList<Row>()
        rows.add(Row("New tab", icon = "tab") { newTab(home) })
        rows.add(Row("New private tab", sub = "Nothing is saved in Orbit", icon = "incog") { newTab(home, true) })
        rows.add(Row("Bookmarks", icon = "book") { openInternalTab("orbit://bookmarks") })
        rows.add(Row("History", icon = "clock") { openInternalTab("orbit://history") })
        if (closedTabs.isNotEmpty()) rows.add(Row("Recently closed", sub = closedTabs.size.toString() + (if (closedTabs.size == 1) " tab" else " tabs"), icon = "tabs") { showClosedTabs() })
        rows.add(Row("Downloads", icon = "dl") { openInternalTab("orbit://downloads") })
        rows.add(Row("Delete browsing data", sub = "History, cookies and cached files", icon = "close") {
            Dlg.confirm(this, "Delete browsing data?", "This clears history, the downloads list, cookies and cached files on this phone.", "Delete", danger = true) { ok -> if (ok) clearData("hdc", t) }
        })
        val tools = ArrayList<Row>()
        if (live) {
            rows.add(Row(if (translated.contains(t)) "Translate again" else "Translate page", sub = "With 360's AI Translator", icon = "reader") { pickLanguage { translatePage(it) } })
            if (translated.contains(t)) rows.add(Row("Show original", icon = "reader") { t.web.reload(); translated.remove(t) })
            rows.add(Row("Find in page", icon = "find") { openFind() })
            rows.add(Row("Desktop site", sub = "Remembered for this site", value = if (t.desktop) "On" else "Off", icon = "desk") { t.desktop = !t.desktop; store.desktopSiteSet(hostOf(t.url), t.desktop); applyWebSettings(t); t.web.reload() })
            rows.add(Row("Add to home screen", icon = "pin") { addToHome(t) })
            tools.add(Row("Reader mode", icon = "reader") { readerMode() })
            tools.add(Row(if (speaking) "Stop listening" else "Listen to page", icon = "reader") { listenToggle() })
            tools.add(Row("Save to reading list", icon = "book") { saveToReading(false) })
            tools.add(Row("Save for offline reading", icon = "dl") { saveToReading(true) })
            tools.add(Row("QR code for this page", sub = "Scan it with another phone", icon = "share") { showQr(t.url) })
            tools.add(Row("Send to your devices", sub = "Opens on your other Orbit apps", icon = "share") { sendToDevices() })
            tools.add(Row("Copy link to highlight", sub = "Select text on the page first", icon = "share") { copyHighlightLink() })
            tools.add(Row("Print or save as PDF", icon = "print") { printPage() })
            tools.add(Row("Screenshot and markup", sub = "Draw, write or hide parts, then save", icon = "print") { screenshot() })
            tools.add(Row("View page source", icon = "code") { viewSource(t.url) })
            tools.add(Row("Developer tools", icon = "code") { devTools() })
        }
        tools.add(Row(if (split == null) "Split view" else "Close split view", icon = "tab") { if (split == null) openSplit(home) else closeSplit() })
        tools.add(Row("Reading list", icon = "book") { openInternalTab("orbit://reading") })
        tools.add(Row("Notes", icon = "note") { openInternalTab("orbit://notes") })
        tools.add(Row("Music", icon = "note") { openInternalTab("orbit://music") })
        tools.add(Row("TraceGlyph", sub = "Experimental", icon = "find") { openInternalTab("orbit://traceglyph") })
        tools.add(Row("Passwords", icon = "key") { openInternalTab("orbit://passwords") })
        tools.add(Row("Autofill", icon = "pin") { openInternalTab("orbit://autofill") })
        tools.add(Row("Site permissions", icon = "shield") { openInternalTab("orbit://permissions") })
        rows.add(Row("More tools", sub = "Reader mode, QR code, print, screenshot, split view and more", icon = "dots") { Dlg.sheet(this, "More tools", tools) })
        rows.add(Row("Settings", icon = "gear") { openInternalTab("orbit://settings") })
        rows.add(Row("Welcome tour", icon = "info") { openInternalTab("orbit://welcome") })
        rows.add(Row("About Orbit", icon = "info") { openInternalTab("orbit://version") })
        dlg = Dlg.sheet(this, null, rows, quick)
    }

    /** The tabs closed this session, to bring one back. */
    private fun showClosedTabs() {
        val rows = ArrayList<Row>()
        for (c in closedTabs.toList()) rows.add(Row(c.first.ifEmpty { c.second }, sub = hostOf(c.second), icon = "tab") { closedTabs.remove(c); newTab(c.second) })
        if (rows.isEmpty()) { toast("No recently closed tabs"); return }
        Dlg.sheet(this, "Recently closed", rows)
    }

    /** Draws a QR code for the address on top of the page (the encoder is assets/qr.js). */
    private fun showQr(url: String) {
        val t = curTab() ?: return
        if (!t.hasWeb || t.internal || qrJs.isEmpty() || !url.startsWith("http")) { toast("Open a web page first"); return }
        t.web.evaluateJavascript(qrJs + ";window.__orbitQr(" + org.json.JSONObject.quote(url) + ");", null)
    }

    // ------------------------------------------------------------------ Chrome-style extras

    /** A small bar at the bottom with one action, like Chrome's "Translate this page?" prompt. */
    private fun showOffer(msg: String, action: String, fn: () -> Unit) {
        hideOffer()
        val box = LinearLayout(this)
        box.orientation = LinearLayout.HORIZONTAL
        box.gravity = Gravity.CENTER_VERTICAL
        box.background = rounded(0xFF1B2433.toInt(), dp(this, 26).toFloat())
        box.setPadding(dp(this, 18), dp(this, 6), dp(this, 6), dp(this, 6))
        box.elevation = dp(this, 8).toFloat()
        val tv = TextView(this)
        tv.text = msg
        tv.textSize = 14f
        tv.setTextColor(0xFFFFFFFF.toInt())
        tv.maxLines = 2
        box.addView(tv, LinearLayout.LayoutParams(0, -2, 1f))
        val ab = TextView(this)
        ab.text = action
        ab.textSize = 14f
        ab.setTextColor(0xFF8FB4FF.toInt())
        ab.setTypeface(null, android.graphics.Typeface.BOLD)
        ab.setPadding(dp(this, 14), dp(this, 10), dp(this, 14), dp(this, 10))
        ab.setOnClickListener { hideOffer(); fn() }
        box.addView(ab)
        val x = IconView(this, "close", 0xFFFFFFFF.toInt())
        x.setOnClickListener { hideOffer() }
        box.addView(x, LinearLayout.LayoutParams(dp(this, 36), dp(this, 36)))
        val lp = FrameLayout.LayoutParams(-1, -2)
        lp.gravity = Gravity.BOTTOM
        lp.setMargins(dp(this, 12), 0, dp(this, 12), dp(this, 22))
        root.addView(box, lp)
        offerView = box
        main.postDelayed({ if (offerView === box) hideOffer() }, 9000)
    }

    private fun hideOffer() { offerView?.let { root.removeView(it) }; offerView = null }

    /** Offers to translate when the page says it is written in another language than the phone's. */
    private fun offerTranslate(v: WebView, url: String) {
        v.evaluateJavascript("(document.documentElement.lang||'').toLowerCase()") { r ->
            val lang = (r ?: "").trim('"').substringBefore('-').substringBefore('_')
            val mine = java.util.Locale.getDefault().language
            if (lang.length in 2..3 && lang != mine && lang != "und" && offeredLang.add(hostOf(url) + "|" + lang)) {
                showOffer("Translate this page to ${myLanguage()}?", "Translate") { translatePage(myLanguage()) }
            }
        }
    }

    /** The button next to the address bar: voice search, share, new tab or translate. */
    private fun applyShortcut() {
        if (!::shortcut.isInitialized) return
        val k = store.settingStr("toolbtn").ifEmpty { "voice" }
        shortcut.visibility = if (k == "none") View.GONE else View.VISIBLE
        shortcut.set(when (k) { "share" -> "share"; "newtab" -> "plus"; "translate" -> "reader"; else -> "mic" }, p.ink)
    }

    private fun runShortcut() {
        when (store.settingStr("toolbtn").ifEmpty { "voice" }) {
            "share" -> curTab()?.let { if (it.url.startsWith("http")) shareUrl(it.url) else toast("Open a web page first") }
            "newtab" -> newTab(home)
            "translate" -> pickLanguage { translatePage(it) }
            else -> startVoice()
        }
    }

    private fun startVoice() {
        if (!android.speech.SpeechRecognizer.isRecognitionAvailable(this)) { toast("Voice search is not available on this phone"); return }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) { requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 92); return }
        recog?.destroy()
        val r = android.speech.SpeechRecognizer.createSpeechRecognizer(this)
        recog = r
        r.setRecognitionListener(object : android.speech.RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) { toast("Listening…") }
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onError(error: Int) { toast(if (error == android.speech.SpeechRecognizer.ERROR_NO_MATCH || error == android.speech.SpeechRecognizer.ERROR_SPEECH_TIMEOUT) "Did not catch that" else "Voice search failed") }
            override fun onResults(results: Bundle?) {
                val q = results?.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                if (!q.isNullOrBlank()) { address.setText(q); load(q) }
            }
            override fun onPartialResults(partialResults: Bundle?) {
                val q = partialResults?.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                if (!q.isNullOrBlank()) address.setText(q)
            }
            override fun onEvent(eventType: Int, params: Bundle?) {}
        })
        val i = Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        i.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        i.putExtra(android.speech.RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        r.startListening(i)
    }

    /** With "Lock private tabs" on, coming back to Orbit asks for the phone's screen lock first. */
    private fun maybeLock() {
        if (lockView != null || !store.settingBool("lockprivate") || !tabs.any { it.priv }) return
        if (awayAt == 0L || android.os.SystemClock.elapsedRealtime() - awayAt < 1500) return
        if (Build.VERSION.SDK_INT >= 24 && isInPictureInPictureMode) return
        val km = getSystemService(Context.KEYGUARD_SERVICE) as android.app.KeyguardManager
        if (!km.isDeviceSecure) return
        val v = LinearLayout(this)
        v.orientation = LinearLayout.VERTICAL
        v.gravity = Gravity.CENTER
        v.setBackgroundColor(p.paper)
        v.isClickable = true
        v.addView(IconView(this, "incog", p.ink), LinearLayout.LayoutParams(dp(this, 56), dp(this, 56)))
        val tt = TextView(this)
        tt.text = "Your private tabs are locked"
        tt.textSize = 18f
        tt.setTextColor(p.ink)
        tt.gravity = Gravity.CENTER
        tt.setPadding(dp(this, 24), dp(this, 14), dp(this, 24), dp(this, 14))
        v.addView(tt)
        val b = TextView(this)
        b.text = "Unlock"
        b.textSize = 15f
        b.setTextColor(0xFFFFFFFF.toInt())
        b.gravity = Gravity.CENTER
        b.background = rounded(p.accent, dp(this, 24).toFloat())
        b.setPadding(dp(this, 34), dp(this, 12), dp(this, 34), dp(this, 12))
        v.addView(b)
        root.addView(v, FrameLayout.LayoutParams(-1, -1))
        lockView = v
        val ask = {
            try { startActivityForResult(km.createConfirmDeviceCredentialIntent("Orbit", "Unlock your private tabs"), 93) } catch (e: Exception) { root.removeView(v); lockView = null }
        }
        b.setOnClickListener { ask() }
        ask()
    }

    // ------------------------------------------------------------------ translate and send to devices

    private val languages = listOf("English", "Spanish", "French", "German", "Italian", "Portuguese", "Dutch", "Russian", "Polish", "Ukrainian", "Turkish", "Greek",
        "Arabic", "Hebrew", "Hindi", "Chinese (Simplified)", "Chinese (Traditional)", "Japanese", "Korean", "Vietnamese", "Thai", "Indonesian", "Swedish")

    private fun myLanguage(): String {
        val saved = store.settingStr("translateTo")
        if (saved in languages) return saved
        val n = java.util.Locale.getDefault().getDisplayLanguage(java.util.Locale.ENGLISH)
        return if (n in languages) n else "English"
    }

    private fun pickLanguage(then: (String) -> Unit) {
        val cur = myLanguage()
        val rows = languages.map { l -> Row(l, value = if (l == cur) "Current" else "", icon = "reader") { store.setSetting("translateTo", l); then(l) } }
        Dlg.sheet(this, "Translate to", rows)
    }

    private fun translatePage(lang: String) {
        val t = curTab() ?: return
        if (!t.hasWeb || t.internal || trJs.isEmpty()) { toast("Open a web page first"); return }
        val web = t.web
        toast("Translating to $lang…")
        web.evaluateJavascript("$trJs;window.__orbitTr.begin();") { r ->
            val chunks = try { org.json.JSONArray(org.json.JSONTokener(r).nextValue() as String) } catch (e: Exception) { null }
            if (chunks == null || chunks.length() == 0) { toast("There is no text to translate"); return@evaluateJavascript }
            translated.add(t)
            val next = java.util.concurrent.atomic.AtomicInteger(0)
            val placed = java.util.concurrent.atomic.AtomicInteger(0)
            val failed = java.util.concurrent.atomic.AtomicReference<String?>(null)
            val workers = 3
            val left = java.util.concurrent.atomic.AtomicInteger(workers)
            repeat(workers) {
                Thread {
                    while (true) {
                        val i = next.getAndIncrement()
                        if (i >= chunks.length()) break
                        val c = chunks.getJSONObject(i)
                        try {
                            val out = Sync.translateNow(c.getString("t"), lang)
                            placed.incrementAndGet()
                            main.post { web.evaluateJavascript("window.__orbitTr&&window.__orbitTr.done(${c.getInt("s")},${c.getInt("n")},${org.json.JSONObject.quote(out)});", null) }
                        } catch (e: Exception) { failed.compareAndSet(null, e.message) }
                    }
                    if (left.decrementAndGet() == 0) main.post {
                        toast(if (placed.get() > 0) "Translated to $lang" else "Could not translate: ${failed.get() ?: "nothing came back"}")
                    }
                }.start()
            }
        }
    }

    private fun sendToDevices() {
        val t = curTab() ?: return
        if (!t.hasWeb || t.internal || !t.url.startsWith("http")) { toast("Open a web page first"); return }
        if (store.account() == null) { toast("Sign in to your 360 account in Settings first"); return }
        Sync.sendTab(store, t.url, t.title.ifEmpty { t.url }) { toast(it) }
    }

    private fun checkDevices() {
        if (store.account() == null || isFinishing) return
        Sync.newTabs(store) { list -> offerSent(list, 0) }
    }

    private fun offerSent(list: List<Array<String>>, i: Int) {
        if (i >= list.size || i >= 3 || isFinishing) return
        val (u, title, from) = list[i]
        Dlg.confirm(this, "Page from ${from.ifEmpty { "another device" }}", title.ifEmpty { u }, "Open", "Not now") { ok ->
            if (ok) newTab(u)
            offerSent(list, i + 1)
        }
    }

    // ------------------------------------------------------------------ native screens

    private val nativeKinds = setOf("settings", "history", "bookmarks", "downloads", "passwords", "autofill", "permissions", "reading", "notes", "version", "traceglyph")
    private val screens = ArrayList<Screen>()

    private fun showScreen(kind: String) {
        if (screens.lastOrNull()?.kind == kind) return
        val s = Screens.make(this, this, kind) ?: return
        screens.add(s)
        root.addView(s.view, FrameLayout.LayoutParams(-1, -1))
        s.view.alpha = 0f
        s.view.translationX = dp(this, 36).toFloat()
        s.view.animate().alpha(1f).translationX(0f).setDuration(220).setInterpolator(android.view.animation.DecelerateInterpolator(1.5f)).start()
    }

    override fun closeScreen() {
        val s = screens.removeLastOrNull() ?: return
        try { s.onClose() } catch (e: Exception) {}
        try { (getSystemService(Context.INPUT_METHOD_SERVICE) as android.view.inputmethod.InputMethodManager).hideSoftInputFromWindow(s.view.windowToken, 0) } catch (e: Exception) {}
        s.view.animate().alpha(0f).translationX(dp(this, 36).toFloat()).setDuration(180).withEndAction { root.removeView(s.view) }.start()
    }

    override fun pushScreen(s: Screen) {
        screens.add(s)
        root.addView(s.view, FrameLayout.LayoutParams(-1, -1))
        s.view.alpha = 0f
        s.view.translationX = dp(this, 36).toFloat()
        s.view.animate().alpha(1f).translationX(0f).setDuration(220).setInterpolator(android.view.animation.DecelerateInterpolator(1.5f)).start()
    }

    override fun openReading(url: String, offline: Boolean) {
        val t = curTab() ?: return
        closeScreens()
        val f = store.readingFile(url)
        val have = f.isNotEmpty() && java.io.File(f).exists()
        if (have && (offline || !online())) openOffline(t, url, f) else if (offline) toast("No saved copy of this page") else openUrl(t, url)
    }

    override fun traceRows(): JSONArray {
        val rows = JSONArray()
        for (x in tabs) { val tr = x.trace ?: continue; if (x.priv) continue; rows.put(JSONObject(tr.toString()).put("title", x.title)) }
        return rows
    }

    override fun closeScreens() { while (screens.isNotEmpty()) closeScreen() }

    override fun st(): Store = store
    override fun pref(key: String, v: Any?) { curTab()?.let { applySetting(key, v, it) } }
    override fun clear(what: String) { curTab()?.let { clearData(what, it) } }
    override fun openLink(url: String) {
        if (url.startsWith("new:")) { closeScreens(); newTab(url.removePrefix("new:")); return }
        val nk = url.removePrefix("orbit://").substringBefore('?').substringBefore('/').lowercase()
        if (url.startsWith("orbit://") && nk in nativeKinds) { showScreen(nk); return }
        closeScreens()
        if (url.startsWith("orbit://")) openInternalTab(url) else curTab()?.let { openUrl(it, url) }
    }
    override fun say(s: String) = toast(s)
    override fun makeDefault() { curTab()?.let { onPage(it, "{\"cmd\":\"default_browser\"}") } }
    override fun languages(): List<String> = languages
    override fun language(): String = myLanguage()
    override fun download(id: Long) = openDownload(id)
    override fun acctMsg(): String = acctMsg
    override fun signIn(email: String, pw: String) {
        acctMsg = "Signing in\u2026"; refreshInternalPages("settings")
        Sync.signIn(store, email, pw) { m -> acctMsg = m; refreshInternalPages("settings") }
    }
    override fun syncNow() {
        if (store.account() == null) return
        acctMsg = "Syncing\u2026"; refreshInternalPages("settings")
        Sync.sync(store) { m -> acctMsg = m; refreshInternalPages("settings"); refreshInternalPages("newtab") }
    }
    override fun signOut() { store.accountClear(); acctMsg = ""; refreshInternalPages("settings") }
    override fun histSync(on: Boolean) { store.account()?.let { store.accountSave(it.put("hist", on)) }; refreshInternalPages("settings") }
    override fun version(): String = BuildInfo.version()
    override fun checkUpdate() { checkUpdate(true) }

    private fun openInternalTab(url: String) {
        val nk = url.removePrefix("orbit://").substringBefore('?').substringBefore('/').lowercase()
        if (nk in nativeKinds) { showScreen(nk); return }
        val i = tabs.indexOfFirst { it.internal && it.url == url }
        if (i >= 0) { select(i); return }
        newTab(url)
    }

    private var updMsg = ""
    private var updId = -1L

    private fun checkUpdate(manual: Boolean) {
        if (manual) { updMsg = "Checking\u2026"; refreshInternalPages("version") }
        Updater.check(BuildInfo.version()) { f, m ->
            if (manual) { updMsg = m; refreshInternalPages("version"); if (screens.isNotEmpty()) toast(m) }
            if (f != null) Dlg.confirm(this, "Orbit ${f.version} is available", "Download it now? You will then be asked to install it over this version.", "Download", "Later") { ok -> if (ok) downloadUpdate(f.url) }
        }
    }

    private fun downloadUpdate(url: String) {
        try {
            val r = DownloadManager.Request(Uri.parse(url))
            r.setMimeType("application/vnd.android.package-archive")
            r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            r.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, "orbit-update.apk")
            updId = (getSystemService(DOWNLOAD_SERVICE) as DownloadManager).enqueue(r)
            updMsg = "Downloading the update\u2026"; refreshInternalPages("version")
            toast("Downloading the update")
        } catch (e: Exception) { toast("Could not start the download") }
    }

    private val updDone = object : android.content.BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            val id = i.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1)
            if (id != updId || id < 0) return
            val dm = getSystemService(DOWNLOAD_SERVICE) as DownloadManager
            val uri = dm.getUriForDownloadedFile(id) ?: run { toast("The update did not download"); return }
            if (Build.VERSION.SDK_INT >= 26 && !packageManager.canRequestPackageInstalls()) {
                toast("Allow Orbit to install apps, then tap Check for updates again")
                startActivity(Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
                return
            }
            startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }

    private fun toast(s: String) = Toast.makeText(this, s, Toast.LENGTH_SHORT).show()

    private fun readerMode() {
        val t = curTab() ?: return
        if (!t.hasWeb || t.internal) return
        val js = try { assets.open("reader.js").bufferedReader().readText().replace("__DARK__", if (p.dark) "true" else "false") } catch (e: Exception) { "" }
        if (js.isEmpty()) { toast("Reader mode is not bundled in this build"); return }
        t.web.evaluateJavascript(js + ";window.dispatchEvent(new CustomEvent('orbit-reader'));", null)
    }

    private fun shareUrl(u: String) {
        startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply { type = "text/plain"; putExtra(Intent.EXTRA_TEXT, if (store.settingBool("strip")) Tracking.clean(u) else u) }, "Share link"))
    }

    // ------------------------------------------------------------------ site information

    private fun permLabel(v: String) = when (v) { "allow" -> "Allowed"; "block" -> "Blocked"; else -> "Ask" }

    private fun siteInfo() {
        val t = curTab() ?: return
        val a = this
        val secure = t.url.startsWith("https://") || t.url.startsWith("orbit://games")
        val insecure = t.url.startsWith("http://")
        val head = LinearLayout(a)
        head.orientation = LinearLayout.VERTICAL
        head.setPadding(dp(a, 16), dp(a, 4), dp(a, 16), dp(a, 10))
        val h = TextView(a)
        h.text = when { t.internal -> "This is an Orbit page"; secure -> "Connection is secure"; insecure -> "Connection is not secure"; else -> "Orbit page" }
        h.textSize = 18f
        h.typeface = android.graphics.Typeface.DEFAULT_BOLD
        h.setTextColor(if (insecure) p.danger else if (secure) p.ok else p.ink)
        head.addView(h)
        val d = TextView(a)
        d.text = when {
            t.internal -> "This page is part of Orbit and does not use the internet."
            secure -> "Your information (for example, passwords or credit card numbers) is private when it is sent to this site."
            insecure -> "Do not enter anything private on this site (for example, passwords or credit cards): it could be read or changed by others."
            else -> ""
        }
        d.textSize = 13f
        d.setTextColor(p.soft)
        d.setPadding(0, dp(a, 6), 0, 0)
        head.addView(d)
        if (!t.internal) {
            val hh = TextView(a)
            hh.text = hostOf(realUrl(t.url))
            hh.textSize = 12.5f
            hh.setTextColor(p.faint)
            hh.setPadding(0, dp(a, 6), 0, 0)
            head.addView(hh)
        }
        val rows = ArrayList<Row>()
        if (!t.internal && t.url.startsWith("http")) {
            val host = hostOf(t.url)
            rows.add(Row("Site settings", sub = "Camera, microphone and location") { sitePerms(host) })
            rows.add(Row("Clear cookies for this site") { clearSiteCookies(t.url); toast("Cookies cleared") })
            rows.add(Row("View page source") { viewSource(t.url) })
        }
        rows.add(Row("Orbit settings") { openInternalTab("orbit://settings") })
        Dlg.sheet(this, null, rows, head)
    }

    private fun sitePerms(host: String) {
        val rows = ArrayList<Row>()
        for ((key, label) in listOf("camera" to "Camera", "microphone" to "Microphone", "location" to "Location")) {
            val cur = store.permGet(host, key)
            rows.add(Row(label, value = permLabel(cur), keep = false) {
                val next = when (cur) { "ask" -> "allow"; "allow" -> "block"; else -> "ask" }
                store.permSet(host, key, next)
                refreshInternalPages("permissions")
                sitePerms(host)
            })
        }
        rows.add(Row("Reset all for this site", danger = true) { store.permForget(host); refreshInternalPages("permissions"); toast("Reset") })
        Dlg.sheet(this, host + ": tap to change", rows)
    }

    private fun clearSiteCookies(url: String) {
        val cm = CookieManager.getInstance()
        val c = cm.getCookie(url) ?: return
        for (part in c.split(";")) {
            val name = part.substringBefore('=').trim()
            if (name.isNotEmpty()) cm.setCookie(url, "$name=; Max-Age=0; Path=/")
        }
        cm.flush()
    }

    // ------------------------------------------------------------------ find, print, source

    private fun openFind() {
        val t = curTab() ?: return
        if (t.internal) return
        findBar.visibility = View.VISIBLE
        findInput.requestFocus()
        (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).showSoftInput(findInput, 0)
    }

    private fun runFind() {
        val t = curTab() ?: return
        if (!t.hasWeb || t.internal) return
        val q = findInput.text.toString()
        if (q.isEmpty()) { t.web.clearMatches(); findCount.text = ""; return }
        t.web.findAllAsync(q)
    }

    private fun findStep(fwd: Boolean) {
        val t = curTab() ?: return
        if (t.hasWeb && !t.internal) t.web.findNext(fwd)
    }

    private fun closeFind() {
        if (findBar.visibility != View.VISIBLE) return
        curTab()?.let { if (it.hasWeb && !it.internal) it.web.clearMatches() }
        findBar.visibility = View.GONE
        findCount.text = ""
        (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(findInput.windowToken, 0)
    }

    /** Chrome's long-press on Back: the pages of this tab's history, newest first. */
    private fun showHistoryList(t: Tab) {
        if (!t.hasWeb || t.internal) return
        val list = t.web.copyBackForwardList()
        val cur = list.currentIndex
        val rows = ArrayList<Row>()
        for (i in list.size - 1 downTo 0) {
            val it = list.getItemAtIndex(i)
            val title = it.title?.takeIf { x -> x.isNotBlank() } ?: shortUrl(it.url ?: "")
            rows.add(Row(title, sub = shortUrl(it.url ?: ""), value = if (i == cur) "Here" else "", icon = "clock") { t.web.goBackOrForward(i - cur) })
        }
        if (rows.isNotEmpty()) Dlg.sheet(this, "This tab's history", rows, null)
    }

    /** Copies a link that opens this page with the selected text highlighted (a text fragment). */
    private fun copyHighlightLink() {
        val t = curTab() ?: return
        if (!t.hasWeb || t.internal || !t.url.startsWith("http")) { toast("Open a web page first"); return }
        t.web.evaluateJavascript("(function(){return String(window.getSelection?window.getSelection():'')})()") { r ->
            val sel = try { (org.json.JSONTokener(r).nextValue() as? String) ?: "" } catch (e: Exception) { "" }
            val text = sel.replace(Regex("\\s+"), " ").trim()
            if (text.isEmpty() || text.length > 400) { toast("Select a short piece of text first"); return@evaluateJavascript }
            val base = t.url.substringBefore('#')
            copyText(base + "#:~:text=" + android.net.Uri.encode(text).replace("-", "%2D"))
            toast("Link copied")
        }
    }

    private fun saveToReading(offline: Boolean) {
        val t = curTab() ?: return
        if (!t.hasWeb || t.internal || !t.url.startsWith("http")) return
        val url = t.url; val title = t.title.ifEmpty { url }
        if (!offline) { store.readingAdd(url, title, ""); toast("Saved to your reading list"); refreshInternalPages("reading"); return }
        val dir = java.io.File(filesDir, "offline"); dir.mkdirs()
        val f = java.io.File(dir, Math.abs(url.hashCode()).toString() + ".mht")
        toast("Saving a copy\u2026")
        t.web.saveWebArchive(f.absolutePath, false) { saved ->
            if (saved != null) { store.readingAdd(url, title, saved); toast("Saved for offline reading") } else toast("Could not save this page")
            refreshInternalPages("reading")
        }
    }

    private fun openOffline(t: Tab, original: String, path: String) {
        swapWeb(t, false)
        t.errKind = ""; t.kind = ""
        t.offlineOf = original
        t.url = original; t.title = original; t.progress = 5
        applyWebSettings(t)
        t.web.settings.allowFileAccess = true
        t.web.loadUrl("file://$path")
        if (t === curTab()) refreshBar()
        toast("Showing the saved copy")
    }

    private fun screenshot() {
        val w = curTab()?.takeIf { it.hasWeb }?.web ?: return
        if (w.width == 0 || w.height == 0) return
        if (android.os.Build.VERSION.SDK_INT < 29) { toast("Screenshots need Android 10 or newer"); return }
        val shot = Bitmap.createBitmap(w.width, w.height, Bitmap.Config.ARGB_8888)
        val at = IntArray(2)
        w.getLocationInWindow(at)
        val area = android.graphics.Rect(at[0], at[1], at[0] + w.width, at[1] + w.height)
        android.view.PixelCopy.request(window, area, shot, { code ->
            if (code != android.view.PixelCopy.SUCCESS) { toast("Could not take the screenshot"); return@request }
            val title = curTab()?.title ?: ""
            val addr = curTab()?.url ?: ""
            // Encoding a full-screen picture takes a moment, so it is done off the main thread.
            Thread {
                val png = try { Shot.dataUrl(shot) } catch (e: Throwable) { "" }
                main.post {
                    if (png.isEmpty()) { toast("Could not take the screenshot"); return@post }
                    shotN++
                    shotData = JSONObject().put("png", png).put("w", shot.width).put("h", shot.height).put("n", shotN).put("title", title).put("url", addr)
                    openInternalTab("orbit://screenshot")
                    refreshInternalPages("screenshot")
                }
            }.start()
        }, main)
    }

    private var shotData: JSONObject? = null
    private var shotN = 0

    private fun printPage() {
        val t = curTab() ?: return
        if (!t.hasWeb || t.internal) return
        val pm = getSystemService(Context.PRINT_SERVICE) as PrintManager
        val name = t.title.ifEmpty { "Orbit page" }
        pm.print(name, t.web.createPrintDocumentAdapter(name), PrintAttributes.Builder().build())
    }

    private fun viewSource(url: String) {
        if (!(url.startsWith("http://") || url.startsWith("https://"))) { toast("No source for this page"); return }
        toast("Getting the source...")
        Thread {
            var text: String
            try {
                val c = URL(url).openConnection() as HttpURLConnection
                c.connectTimeout = 10000
                c.readTimeout = 15000
                c.setRequestProperty("User-Agent", WebSettings.getDefaultUserAgent(this))
                c.setRequestProperty("Accept", "text/html,*/*")
                val out = ByteArrayOutputStream()
                c.inputStream.use { s ->
                    val buf = ByteArray(8192)
                    var n = s.read(buf)
                    while (n >= 0 && out.size() < 3 * 1024 * 1024) { out.write(buf, 0, n); n = s.read(buf) }
                }
                val ct = c.contentType ?: ""
                val cs = Regex("charset=([\\w-]+)", RegexOption.IGNORE_CASE).find(ct)?.groupValues?.get(1)
                text = String(out.toByteArray(), if (cs != null) charset(cs) else Charsets.UTF_8)
            } catch (e: Exception) {
                text = ""
            }
            main.post {
                val nt = Tab()
                nt.ws = curWs
                nt.srcText = text
                nt.srcUrl = url
                tabs.add(nt)
                select(tabs.size - 1)
                showInternal(nt, "orbit://viewsource", "view-source:$url")
            }
        }.start()
    }

    // ------------------------------------------------------------------ downloads and PDF

    private fun startDownload(url: String, ua: String?, cd: String?, mimeType: String?) {
        try {
            val r = DownloadManager.Request(Uri.parse(url))
            if (mimeType != null) r.setMimeType(mimeType)
            if (ua != null) r.addRequestHeader("User-Agent", ua)
            CookieManager.getInstance().getCookie(url)?.let { r.addRequestHeader("Cookie", it) }
            r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            val name = URLUtil.guessFileName(url, cd, mimeType)
            r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
            val id = (getSystemService(DOWNLOAD_SERVICE) as DownloadManager).enqueue(r)
            store.downloadAdd(name, url, id)
            refreshInternalPages("downloads")
            toast("Downloading $name")
        } catch (e: Exception) {
            toast("Download failed")
        }
    }

    private fun openPdf(t: Tab, url: String) {
        showInternal(t, "orbit://pdf", url)
        Pdfs.close(t)
        t.pdfError = ""
        t.pdfName = try { Uri.decode(Uri.parse(url).lastPathSegment ?: "document.pdf") } catch (e: Exception) { "document.pdf" }
        val cache = cacheDir
        Thread {
            val got = Pdfs.fetch(cache, url)
            val err = got.second
            val file = got.first
            main.post {
                if (!tabs.contains(t)) { file?.delete(); return@post }
                val f = file
                if (f == null) { t.pdfError = err; pushData(t); return@post }
                try {
                    val pfd = ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY)
                    t.pdf = PdfDoc(f, pfd, PdfRenderer(pfd), t.pdfName)
                } catch (e: Exception) {
                    t.pdfError = "This PDF could not be opened."
                    f.delete()
                }
                pushData(t)
            }
        }.start()
    }

    // ------------------------------------------------------------------ session

    private fun saveSession() {
        val a = JSONArray()
        var idx = 0
        for ((i, t) in tabs.withIndex()) {
            if (t.kind == "viewsource" || t.kind == "pdf" || t.kind == "screenshot" || t.priv) continue
            val u = t.pending ?: if (t.internal && t.kind != "error") "orbit://${t.kind}" else t.url
            if (u.isEmpty()) continue
            if (i == cur) idx = a.length()
            a.put(JSONObject().put("url", u).put("title", t.title).put("pinned", t.pinned).put("desktop", t.desktop).put("group", t.group).put("ws", t.ws))
        }
        store.sessionSave(a, idx)
    }

    private fun restore() {
        val a = store.session()
        for (i in 0 until a.length()) {
            val o = a.getJSONObject(i)
            val t = Tab()
            t.ws = o.optString("ws")
            t.pending = o.optString("url")
            t.url = o.optString("url")
            t.title = o.optString("title")
            t.pinned = o.optBoolean("pinned")
            t.desktop = o.optBoolean("desktop")
            t.group = o.optString("group")
            tabs.add(t)
        }
        if (tabs.isNotEmpty()) select(store.sessionCur().coerceIn(0, tabs.size - 1))
    }

    // ------------------------------------------------------------------ Orbit pages: data in, commands out

    private var vaultMsg = ""
    private var cardMsg = ""
    private val gamesBundled: Boolean by lazy { try { (assets.list("games")?.size ?: 0) > 0 } catch (e: Exception) { false } }

    private fun dataFor(t: Tab): JSONObject {
        val o = JSONObject()
        when (t.kind) {
            "newtab" -> {
                o.put("bookmarks", store.bookmarks())
                val h = store.history()
                val recent = JSONArray()
                for (i in 0 until minOf(h.length(), 6)) recent.put(h.get(i))
                o.put("recent", recent)
                o.put("games", gamesBundled)
                o.put("shortcuts", Shortcuts.load(store))
            }
            "notes" -> o.put("notes", store.notes())
            "music" -> {}
            "reading" -> o.put("items", store.readings())
            "traceglyph" -> {
                o.put("on", store.settingBool("traceglyph"))
                val rows = JSONArray()
                for (x in tabs) { val tr = x.trace ?: continue; if (x.priv) continue; rows.put(JSONObject(tr.toString()).put("title", x.title)) }
                o.put("trace", rows)
            }
            "bookmarks" -> o.put("items", store.bookmarks())
            "history" -> o.put("items", store.history())
            "downloads" -> o.put("items", store.downloads())
            "settings" -> { o.put("s", store.settingsJson()); o.put("lang", myLanguage()); o.put("region", store.settingStr("region")); o.put("version", BuildInfo.version()); o.put("default", store.defaultSearch)
                val ac = store.account()
                o.put("acct", if (ac == null) JSONObject.NULL else JSONObject().put("email", ac.optString("email")).put("synced", ac.optLong("synced")).put("hist", ac.optBoolean("hist")))
                o.put("acctMsg", acctMsg) }
            "welcome" -> { o.put("s", store.settingsJson()); o.put("lang", myLanguage()); o.put("region", store.settingStr("region")) }
            "version" -> { o.put("version", BuildInfo.version()); o.put("updMsg", updMsg) }
            "passwords" -> {
                o.put("status", Vault.status()); o.put("logins", Vault.logins()); o.put("msg", vaultMsg)
            }
            "autofill" -> {
                o.put("vault", Vault.status()); o.put("addresses", store.addresses()); o.put("cards", Vault.cardsMasked()); o.put("msg", cardMsg)
            }
            "permissions" -> o.put("sites", store.permAll())
            "viewsource" -> { o.put("url", t.srcUrl); o.put("text", t.srcText) }
            "screenshot" -> o.put("shot", shotData ?: JSONObject.NULL)
            "pdf" -> {
                o.put("name", t.pdfName)
                o.put("error", t.pdfError)
                o.put("url", t.url)
                val d = t.pdf
                if (d != null) {
                    val sizes = JSONArray()
                    synchronized(Pdfs.lock) {
                        for (i in 0 until minOf(d.r.pageCount, 1500)) {
                            val pg = d.r.openPage(i)
                            sizes.put(JSONArray().put(pg.width).put(pg.height))
                            pg.close()
                        }
                    }
                    o.put("pages", sizes)
                }
            }
            "error" -> {
                o.put("kind", t.errKind); o.put("host", hostOf(t.url).ifEmpty { t.url }); o.put("games", gamesBundled)
            }
        }
        return o
    }

    /** Spelling of Orbit's own text by region: 0 British, 1 American, 2 by device language, 3 Canadian. */
    private fun spellMode(): Int = when (store.settingStr("region")) {
        "" -> 2
        "CA" -> 3
        "GB", "IE", "AU", "NZ", "ZA", "IN", "SG", "HK", "MY", "KE", "NG", "PK", "BD" -> 0
        else -> 1
    }

    private fun pushData(t: Tab) {
        if (!t.hasWeb || !t.internal) return
        val d = dataFor(t).toString()
        // The theme is set explicitly so an Orbit page always matches the native bars around it.
        t.web.evaluateJavascript("window.ORBIT_SPELL=${spellMode()};document.documentElement.setAttribute('data-theme','${if (p.dark) "dark" else "light"}');window.render&&window.render($d)", null)
    }

    private fun refreshInternalPages(kind: String) {
        for (sc in screens) if (sc.kind == kind) sc.refresh()
        for (t in tabs) if (t.internal && t.hasWeb && t.kind == kind) pushData(t)
    }

    fun onPage(t: Tab, json: String) {
        val o = try { JSONObject(json) } catch (e: Exception) { return }
        val kind = t.kind
        when (o.optString("cmd")) {
            "ready" -> pushData(t)
            "open" -> openUrl(t, o.optString("url"))
            "opennew" -> newTab(o.optString("url"))
            "search" -> {
                val q = o.optString("q").trim()
                if (q.isNotEmpty()) load2(t, q)
            }
            "reading_open" -> {
                val u = o.optString("url"); val f = store.readingFile(u)
                if (f.isNotEmpty() && java.io.File(f).exists() && !online()) openOffline(t, u, f) else openUrl(t, u)
            }
            "reading_offline" -> {
                val u = o.optString("url"); val f = store.readingFile(u)
                if (f.isNotEmpty() && java.io.File(f).exists()) openOffline(t, u, f) else toast("No saved copy of this page")
            }
            "reading_toggle" -> { store.readingToggle(o.optString("url")); pushData(t) }
            "reading_del" -> {
                val u = o.optString("url"); val f = store.readingFile(u)
                if (f.isNotEmpty()) try { java.io.File(f).delete() } catch (e: Exception) {}
                store.readingRemove(u); pushData(t)
            }
            "bm_del" -> { store.bookmarkRemove(o.optString("url")); pushData(t); refreshInternalPages("newtab") }
            "hist_del" -> { store.historyRemove(o.optString("url")); pushData(t) }
            "hist_clear" -> { store.historyClear(); pushData(t) }
            "dl_open" -> openDownload(o.optLong("id"))
            "dl_clear" -> { store.downloadsClear(); pushData(t) }
            "set" -> applySetting(o.optString("key"), o.opt("value"), t)
            "clear_data" -> clearData(o.optString("what"), t)
            "update_check" -> checkUpdate(true)
            "welcome_done" -> { store.setSetting("onboarded", true); openUrl(t, home) }
            "default_browser" -> {
                try {
                    if (Build.VERSION.SDK_INT >= 29) {
                        val rm = getSystemService(android.app.role.RoleManager::class.java)
                        if (rm.isRoleHeld(android.app.role.RoleManager.ROLE_BROWSER)) toast("Orbit is already your default browser")
                        else startActivityForResult(rm.createRequestRoleIntent(android.app.role.RoleManager.ROLE_BROWSER), 94)
                    } else startActivity(Intent(android.provider.Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS))
                } catch (e: Exception) { toast("Open Android Settings, then Default apps, to choose a browser") }
            }
            "shortcuts" -> if (kind == "newtab") {
                store.setSetting("shortcuts", Shortcuts.clean(o.optJSONArray("list")))
                refreshInternalPages("newtab")
            }
            "voice" -> if (kind == "newtab") startVoice()
            "shot_save" -> if (kind == "screenshot") {
                val bytes = Shot.decode(o.optString("text"))
                if (bytes == null) toast("Could not save the screenshot")
                else if (Build.VERSION.SDK_INT < 29) toast("Saving screenshots needs Android 10 or newer")
                else toast(if (Shot.save(this, bytes)) "Saved to Pictures/Orbit" else "Could not save the screenshot")
            }
            "note_save" -> { store.noteSave(o.optLong("id"), o.optString("text")); pushData(t) }
            "note_del" -> { store.noteRemove(o.optLong("id")); pushData(t) }
            "acct_signin" -> {
                val em = o.optString("email").trim(); val pw = o.optString("pw")
                if (em.isEmpty() || pw.isEmpty()) return
                acctMsg = "Signing in\u2026"; refreshInternalPages("settings")
                Sync.signIn(store, em, pw) { m -> acctMsg = m; refreshInternalPages("settings") }
            }
            "acct_sync" -> {
                if (store.account() == null) return
                acctMsg = "Syncing\u2026"; refreshInternalPages("settings")
                Sync.sync(store) { m -> acctMsg = m; refreshInternalPages("settings"); refreshInternalPages("newtab") }
            }
            "acct_out" -> { store.accountClear(); acctMsg = ""; refreshInternalPages("settings") }
            "acct_hist" -> { store.account()?.let { store.accountSave(it.put("hist", o.optBoolean("value"))) }; refreshInternalPages("settings") }
            "retry" -> openUrl(t, t.url)
            "toast" -> toast(o.optString("text"))
            "copy" -> {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("Orbit", o.optString("text")))
                toast("Copied")
            }
            "pdf_save" -> startDownload(t.url, null, null, "application/pdf")
            "vault_create" -> Vault.create(o.optString("pw")) { ok ->
                vaultMsg = if (ok) "" else "The master password must be at least 8 characters."
                refreshInternalPages("passwords"); refreshInternalPages("autofill")
            }
            "vault_unlock" -> Vault.unlock(o.optString("pw")) { ok ->
                vaultMsg = if (ok) "" else "That is not the master password."
                cardMsg = vaultMsg
                refreshInternalPages("passwords"); refreshInternalPages("autofill")
            }
            "vault_lock" -> { Vault.lock(); refreshInternalPages("passwords"); refreshInternalPages("autofill") }
            "vault_add" -> {
                if (!Vault.putLogin(o.optString("host").trim().lowercase(), o.optString("user"), o.optString("pass"))) vaultMsg = "Could not save that login."
                else vaultMsg = ""
                pushData(t)
            }
            "vault_del" -> { Vault.removeLogin(o.optString("host"), o.optString("user")); pushData(t) }
            "addr_save" -> { store.addressSave(o.optJSONObject("a") ?: JSONObject()); pushData(t) }
            "addr_del" -> { store.addressRemove(o.optString("nick")); pushData(t) }
            "card_save" -> { cardMsg = Vault.putCard(o.optJSONObject("c") ?: JSONObject()) ?: ""; pushData(t) }
            "card_del" -> { Vault.removeCard(o.optString("nick")); pushData(t) }
            "perm_set" -> { store.permSet(o.optString("host"), o.optString("key"), o.optString("value")); pushData(t) }
            "perm_forget" -> { store.permForget(o.optString("host")); pushData(t) }
        }
        if (kind.isEmpty()) return
    }

    private fun load2(t: Tab, input: String) {
        val s = input.trim()
        val url = if (s.startsWith("http://") || s.startsWith("https://")) s
        else if (!s.contains(' ') && s.contains('.')) "https://$s" else store.searchUrl(s)
        openUrl(t, url)
    }

    private fun openDownload(id: Long) {
        try {
            val dm = getSystemService(DOWNLOAD_SERVICE) as DownloadManager
            val uri = dm.getUriForDownloadedFile(id)
            if (uri == null) { toast("The file is not available"); return }
            val i = Intent(Intent.ACTION_VIEW)
            i.setDataAndType(uri, dm.getMimeTypeForDownloadedFile(id))
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivity(i)
        } catch (e: Exception) {
            toast("No app can open this file")
        }
    }

    private fun applySetting(key: String, v: Any?, t: Tab) {
        when (key) {
            "search" -> {
                val s = (v as? String)?.trim() ?: ""
                if ((s.startsWith("https://") || s.startsWith("http://")) && s.contains("%s") && s.length < 500) store.setSetting("search", s)
                else if (s.isEmpty()) store.setSetting("search", store.defaultSearch)
            }
            "block", "restore", "desktop", "cosmetic", "darkpages", "writing", "traceglyph", "autoupdate", "hidebar", "strip", "httpsonly", "savehist", "clearexit", "suggest", "bottombar", "translateprompt", "lockprivate", "fingerprint", "tabsleep" -> if (v is Boolean) store.setSetting(key, v)
            "translateTo" -> if (v is String && v in languages) store.setSetting("translateTo", v)
            "region" -> if (v is String && (v.isEmpty() || Regex("[A-Z]{2}").matches(v))) store.setSetting("region", v)
            "onboarded" -> if (v is Boolean) store.setSetting("onboarded", v)
            "toolbtn" -> if (v is String && v in listOf("voice", "share", "newtab", "translate", "none")) { store.setSetting(key, v); applyShortcut() }
            "homepage" -> {
                val h = (v as? String)?.trim() ?: ""
                if (h.isEmpty() || h == "orbit://newtab") store.setSetting("homepage", "")
                else if ((h.startsWith("https://") || h.startsWith("http://")) && h.length < 500) store.setSetting("homepage", h)
            }
            "zoom" -> {
                val z = (v as? Number)?.toInt() ?: 100
                store.setSetting("zoom", z.coerceIn(50, 200))
                for (x in tabs) applyWebSettings(x)
            }
        }
        pushData(t)
    }

    private fun clearData(what: String, t: Tab) {
        if (what.contains('h')) store.historyClear()
        if (what.contains('d')) store.downloadsClear()
        if (what.contains('c')) {
            for (x in tabs) if (x.hasWeb && !x.internal) { x.web.clearCache(true); x.web.clearHistory() }
            CookieManager.getInstance().removeAllCookies(null)
            CookieManager.getInstance().flush()
            WebStorage.getInstance().deleteAllData()
        }
        toast("Cleared")
        pushData(t)
    }

    // ------------------------------------------------------------------ autofill asks from web pages

    private fun handleWebAsk(v: WebView, url: String, payload: String, r: JsPromptResult) {
        var done = false
        fun fin(s: String) { if (!done) { done = true; r.confirm(s) } }
        val o = try { JSONObject(payload) } catch (e: Exception) { fin("null"); return }
        val host = hostOf(url)
        val t = tabOf(v)
        if (host.isEmpty() || t == null) { fin("null"); return }
        val c = o.optString("c")
        if (c == "tg") {
            fin("1")
            if (!store.settingBool("traceglyph")) return
            val d = o.optJSONObject("d") ?: return
            val e = t.trace ?: JSONObject().put("tech", JSONArray()).put("globals", 0)
            e.put("url", t.url)
            when (d.optString("type")) {
                "__FPG_TECH__" -> d.optJSONArray("payload")?.let { e.put("tech", it) }
                "__FPG_GLOBALS__" -> e.put("globals", d.optJSONArray("payload")?.length() ?: 0)
            }
            t.trace = e
            main.post { refreshInternalPages("traceglyph") }
            return
        }
        if (c == "save") {
            fin("1")
            if (t.priv) return
            val user = o.optString("u")
            val pass = o.optString("p")
            main.post { if (t === curTab()) offerSave(host, user, pass) }
            return
        }
        if (t !== curTab() || dialogBusy) { fin("null"); return }
        when (c) {
            "find" -> {
                val list = Vault.forHost(host)
                if (list.isEmpty()) { fin("null"); return }
                dialogBusy = true
                val rows = ArrayList<Row>()
                for (l in list.take(6)) {
                    rows.add(Row(l.optString("user").ifEmpty { "(no username)" }, sub = "Saved password for $host") {
                        fin(JSONObject().put("u", l.optString("user")).put("p", l.optString("pass")).toString())
                    })
                }
                val d = Dlg.sheet(this, "Sign in to $host", rows, null) { dialogBusy = false; fin("null") }
                if (d == null) { dialogBusy = false; fin("null") }
            }
            "addr" -> {
                val a = store.addresses()
                if (a.length() == 0) { fin("null"); return }
                dialogBusy = true
                val rows = ArrayList<Row>()
                for (i in 0 until a.length()) {
                    val e = a.getJSONObject(i)
                    rows.add(Row(e.optString("nick"), sub = listOf(e.optString("name"), e.optString("street"), e.optString("city")).filter { it.isNotEmpty() }.joinToString(", ")) {
                        fin(e.toString())
                    })
                }
                val d = Dlg.sheet(this, "Fill an address on $host? The site only gets it if you pick one.", rows, null) { dialogBusy = false; fin("null") }
                if (d == null) { dialogBusy = false; fin("null") }
            }
            "card" -> {
                val a = Vault.cards()
                if (a.length() == 0) { fin("null"); return }
                dialogBusy = true
                val rows = ArrayList<Row>()
                for (i in 0 until a.length()) {
                    val e = a.getJSONObject(i)
                    val n = e.optString("number")
                    rows.add(Row(Vault.brand(n) + " ending " + n.takeLast(4), sub = e.optString("nick") + " (you type the security code yourself)") {
                        fin(JSONObject().put("name", e.optString("name")).put("number", n).put("month", e.optString("month")).put("year", e.optString("year")).toString())
                    })
                }
                val d = Dlg.sheet(this, "Fill a card on $host? The site only gets it if you pick one.", rows, null) { dialogBusy = false; fin("null") }
                if (d == null) { dialogBusy = false; fin("null") }
            }
            else -> fin("null")
        }
    }

    private fun offerSave(host: String, user: String, pass: String) {
        if (pass.isEmpty() || dialogBusy) return
        val st = Vault.status()
        if (st == "off") return
        if (st == "open" && Vault.compare(host, user, pass) == 1) return
        val update = st == "open" && Vault.compare(host, user, pass) == 0
        dialogBusy = true
        val msg = (if (user.isNotEmpty()) "Username: $user\n\n" else "") +
            if (st == "none") "Saved passwords are sealed with a master password you choose next." else "Your passwords stay on this phone, sealed with your master password."
        Dlg.confirm(this, (if (update) "Update password for " else "Save password for ") + host + "?", msg, if (update) "Update" else "Save", "Not now") { yes ->
            dialogBusy = false
            if (!yes) return@confirm
            when (Vault.status()) {
                "open" -> { if (!Vault.putLogin(host, user, pass)) toast("Could not save") else toast("Password saved") }
                "none" -> Dlg.prompt(this, "Create a master password", "At least 8 characters. You need it to see or use saved passwords; there is no way to recover it.", secret = true, ok = "Create") { pw ->
                    if (pw != null) Vault.create(pw) { ok -> if (ok && Vault.putLogin(host, user, pass)) toast("Password saved") else toast("Could not create the vault") }
                }
                else -> Dlg.prompt(this, "Unlock your vault", null, secret = true, ok = "Unlock") { pw ->
                    if (pw != null) Vault.unlock(pw) { ok -> if (ok && Vault.putLogin(host, user, pass)) toast("Password saved") else toast("That is not the master password") }
                }
            }
        }
    }

    // ------------------------------------------------------------------ site permissions (camera, microphone, location)

    private fun androidPerm(key: String): String = when (key) {
        "camera" -> Manifest.permission.CAMERA
        "microphone" -> Manifest.permission.RECORD_AUDIO
        else -> Manifest.permission.ACCESS_FINE_LOCATION
    }

    private fun ensureAndroid(keys: List<String>, cb: (Boolean) -> Unit) {
        val missing = keys.map { androidPerm(it) }.filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
        if (missing.isEmpty()) { cb(true); return }
        permCb = cb
        requestPermissions(missing.toTypedArray(), 91)
    }

    override fun onRequestPermissionsResult(code: Int, perms: Array<out String>, res: IntArray) {
        super.onRequestPermissionsResult(code, perms, res)
        if (code == 92) { if (res.isNotEmpty() && res[0] == PackageManager.PERMISSION_GRANTED) startVoice() else toast("Voice search needs the microphone"); return }
        if (code == 91) {
            val cb = permCb
            permCb = null
            cb?.invoke(res.isNotEmpty() && res.all { it == PackageManager.PERMISSION_GRANTED })
        }
    }

    private fun niceList(keys: List<String>): String = keys.joinToString(" and ") { when (it) { "camera" -> "camera"; "microphone" -> "microphone"; else -> "location" } }

    /** Asks (with Orbit's own dialog) unless this site already has an answer. cb gets true to allow. */
    private fun decide(host: String, keys: List<String>, cb: (Boolean) -> Unit) {
        val states = keys.map { store.permGet(host, it) }
        if (states.any { it == "block" }) { cb(false); return }
        if (states.all { it == "allow" }) { ensureAndroid(keys, cb); return }
        Dlg.confirm(this, "$host wants to use your ${niceList(keys)}", "Orbit remembers your choice. You can change it later in Site permissions.", "Allow", "Block") { yes ->
            for (k in keys) store.permSet(host, k, if (yes) "allow" else "block")
            refreshInternalPages("permissions")
            if (yes) ensureAndroid(keys, cb) else cb(false)
        }
    }

    private fun askMedia(r: PermissionRequest) {
        val host = r.origin.host ?: ""
        val keys = ArrayList<String>()
        val grant = ArrayList<String>()
        for (res in r.resources) {
            when (res) {
                PermissionRequest.RESOURCE_VIDEO_CAPTURE -> { keys.add("camera"); grant.add(res) }
                PermissionRequest.RESOURCE_AUDIO_CAPTURE -> { keys.add("microphone"); grant.add(res) }
                PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID -> grant.add(res)
            }
        }
        if (keys.isEmpty() || host.isEmpty()) {
            if (grant.isNotEmpty()) r.grant(grant.toTypedArray()) else r.deny()
            return
        }
        decide(host, keys) { ok -> if (ok) r.grant(grant.toTypedArray()) else r.deny() }
    }

    private fun askLocation(origin: String, cb: GeolocationPermissions.Callback) {
        val host = hostOf(origin)
        if (host.isEmpty()) { cb.invoke(origin, false, false); return }
        decide(host, listOf("location")) { ok -> cb.invoke(origin, ok, false) }
    }
}
