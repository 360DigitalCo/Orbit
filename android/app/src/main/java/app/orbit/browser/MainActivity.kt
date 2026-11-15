package app.orbit.browser

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.PopupMenu
import android.widget.ProgressBar
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.net.URLEncoder

/**
 * Orbit for Android: a small native browser on the system WebView.
 * It shares the name, icon and default search with desktop Orbit, not its engine.
 */
class MainActivity : Activity() {

    private val searchUrl = "https://360-search.com/search?q=%s"
    private val home = "https://360-search.com/"

    private class Tab(val web: WebView) {
        var title: String = "New tab"
        var url: String = ""
    }

    private val tabs = mutableListOf<Tab>()
    private var cur = -1
    private lateinit var holder: FrameLayout
    private lateinit var address: EditText
    private lateinit var progress: ProgressBar
    private lateinit var tabBtn: Button
    private lateinit var prefs: android.content.SharedPreferences
    private var blocked: Set<String> = emptySet()

    private var fileCb: ValueCallback<Array<Uri>>? = null
    private var customView: View? = null
    private var customCb: WebChromeClient.CustomViewCallback? = null
    private lateinit var root: FrameLayout

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        prefs = getSharedPreferences("orbit", Context.MODE_PRIVATE)
        blocked = try {
            assets.open("blocklist.txt").bufferedReader().readLines()
                .map { it.trim().lowercase() }.filter { it.isNotEmpty() && !it.startsWith("#") }.toSet()
        } catch (_: Exception) { emptySet() }

        root = FrameLayout(this)
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(6), dp(6), dp(6), dp(6))
        }
        val back = Button(this).apply { text = "‹"; setOnClickListener { goBack() } }
        address = EditText(this).apply {
            setSingleLine(true)
            hint = "Search or enter address"
            imeOptions = EditorInfo.IME_ACTION_GO
            inputType = android.text.InputType.TYPE_TEXT_VARIATION_URI
            setSelectAllOnFocus(true)
            setOnEditorActionListener { _, id, ev ->
                if (id == EditorInfo.IME_ACTION_GO || (ev != null && ev.keyCode == KeyEvent.KEYCODE_ENTER)) {
                    load(address.text.toString()); hideKeys(); true
                } else false
            }
        }
        tabBtn = Button(this).apply { text = "1"; setOnClickListener { showTabs() } }
        val menu = Button(this).apply { text = "⋮"; setOnClickListener { showMenu(it) } }
        bar.addView(back, LinearLayout.LayoutParams(dp(44), ViewGroup.LayoutParams.WRAP_CONTENT))
        bar.addView(address, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        bar.addView(tabBtn, LinearLayout.LayoutParams(dp(52), ViewGroup.LayoutParams.WRAP_CONTENT))
        bar.addView(menu, LinearLayout.LayoutParams(dp(44), ViewGroup.LayoutParams.WRAP_CONTENT))
        progress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply { max = 100; visibility = View.GONE }
        holder = FrameLayout(this)
        col.addView(bar)
        col.addView(progress, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3)))
        col.addView(holder, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        root.addView(col, FrameLayout.LayoutParams(-1, -1))
        setContentView(root)

        val intentUrl = intent?.dataString
        restore()
        if (intentUrl != null) newTab(intentUrl)
        if (tabs.isEmpty()) newTab(home)
    }

    override fun onNewIntent(i: Intent?) {
        super.onNewIntent(i)
        i?.dataString?.let { newTab(it) }
    }

    override fun onPause() { super.onPause(); save(); CookieManager.getInstance().flush() }

    // ---- tabs ----
    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
    private fun hideKeys() {
        (getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(address.windowToken, 0)
    }

    private fun newTab(url: String?) {
        val t = Tab(makeWeb())
        tabs.add(t)
        select(tabs.size - 1)
        if (url != null) load(url)
    }

    private fun select(i: Int) {
        if (i !in tabs.indices) return
        cur = i
        holder.removeAllViews()
        holder.addView(tabs[i].web, FrameLayout.LayoutParams(-1, -1))
        address.setText(tabs[i].url)
        tabBtn.text = tabs.size.toString()
        progress.visibility = View.GONE
    }

    private fun closeTab(i: Int) {
        if (i !in tabs.indices) return
        val t = tabs.removeAt(i)
        t.web.destroy()
        if (tabs.isEmpty()) { newTab(home); return }
        select(minOf(i, tabs.size - 1))
    }

    private fun current(): WebView? = tabs.getOrNull(cur)?.web

    private fun load(input: String) {
        val s = input.trim()
        if (s.isEmpty()) return
        val url = when {
            s.startsWith("http://") || s.startsWith("https://") || s.startsWith("file:") || s.startsWith("about:") -> s
            !s.contains(' ') && s.contains('.') -> "https://$s"
            else -> searchUrl.replace("%s", URLEncoder.encode(s, "UTF-8"))
        }
        current()?.loadUrl(url)
    }

    private fun goBack() {
        val w = current() ?: return
        if (w.canGoBack()) w.goBack()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (customView != null) { hideCustom(); return }
        val w = current()
        if (w != null && w.canGoBack()) w.goBack()
        else if (tabs.size > 1) closeTab(cur)
        else super.onBackPressed()
    }

    // ---- UI ----
    private fun showTabs() {
        val names = tabs.mapIndexed { i, t -> (if (i == cur) "● " else "") + t.title.ifEmpty { t.url } }.toTypedArray()
        AlertDialog.Builder(this).setTitle("Tabs")
            .setItems(names) { _, i -> select(i) }
            .setPositiveButton("New tab") { _, _ -> newTab(home) }
            .setNegativeButton("Close this tab") { _, _ -> closeTab(cur) }
            .show()
    }

    private fun showMenu(anchor: View) {
        val m = PopupMenu(this, anchor)
        m.menu.add(0, 1, 0, "New tab")
        m.menu.add(0, 2, 1, "Reload")
        m.menu.add(0, 3, 2, "Forward")
        m.menu.add(0, 4, 3, "Add bookmark")
        m.menu.add(0, 5, 4, "Bookmarks")
        m.menu.add(0, 6, 5, "Share")
        m.menu.add(0, 7, 6, "Clear browsing data")
        m.menu.add(0, 8, 7, "About Orbit")
        m.setOnMenuItemClickListener {
            when (it.itemId) {
                1 -> newTab(home)
                2 -> current()?.reload()
                3 -> current()?.let { w -> if (w.canGoForward()) w.goForward() }
                4 -> addBookmark()
                5 -> showBookmarks()
                6 -> share()
                7 -> clearData()
                8 -> AlertDialog.Builder(this).setTitle("Orbit")
                    .setMessage("Orbit for Android ${BuildInfo.version()}\nby 360Digital, Co.\nAGPL-3.0-only. Ads and trackers on the built-in list are blocked.")
                    .setPositiveButton("OK", null).show()
            }
            true
        }
        m.show()
    }

    private fun bookmarks(): JSONArray = try { JSONArray(prefs.getString("bm", "[]")) } catch (_: Exception) { JSONArray() }

    private fun addBookmark() {
        val t = tabs.getOrNull(cur) ?: return
        if (t.url.isEmpty()) return
        val a = bookmarks()
        for (i in 0 until a.length()) if (a.getJSONObject(i).optString("url") == t.url) {
            Toast.makeText(this, "Already bookmarked", Toast.LENGTH_SHORT).show(); return
        }
        a.put(JSONObject().put("title", t.title).put("url", t.url))
        prefs.edit().putString("bm", a.toString()).apply()
        Toast.makeText(this, "Bookmarked", Toast.LENGTH_SHORT).show()
    }

    private fun showBookmarks() {
        val a = bookmarks()
        if (a.length() == 0) { Toast.makeText(this, "No bookmarks yet", Toast.LENGTH_SHORT).show(); return }
        val names = Array(a.length()) { a.getJSONObject(it).optString("title").ifEmpty { a.getJSONObject(it).optString("url") } }
        AlertDialog.Builder(this).setTitle("Bookmarks")
            .setItems(names) { _, i -> current()?.loadUrl(a.getJSONObject(i).optString("url")) }
            .setNegativeButton("Remove one…") { _, _ ->
                AlertDialog.Builder(this).setTitle("Remove bookmark").setItems(names) { _, i ->
                    val n = JSONArray()
                    for (k in 0 until a.length()) if (k != i) n.put(a.get(k))
                    prefs.edit().putString("bm", n.toString()).apply()
                }.show()
            }.show()
    }

    private fun share() {
        val t = tabs.getOrNull(cur) ?: return
        startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"; putExtra(Intent.EXTRA_TEXT, t.url)
        }, "Share link"))
    }

    private fun clearData() {
        tabs.forEach { it.web.clearCache(true); it.web.clearHistory() }
        CookieManager.getInstance().removeAllCookies(null)
        android.webkit.WebStorage.getInstance().deleteAllData()
        Toast.makeText(this, "Cookies, cache and site data cleared", Toast.LENGTH_SHORT).show()
    }

    // ---- session ----
    private fun save() {
        val a = JSONArray()
        tabs.forEach { if (it.url.startsWith("http")) a.put(JSONObject().put("url", it.url).put("title", it.title)) }
        prefs.edit().putString("session", a.toString()).putInt("cur", cur).apply()
    }

    private fun restore() {
        try {
            val a = JSONArray(prefs.getString("session", "[]"))
            for (i in 0 until a.length()) {
                val o = a.getJSONObject(i)
                val t = Tab(makeWeb()); t.title = o.optString("title"); t.url = o.optString("url")
                tabs.add(t)
            }
            if (tabs.isNotEmpty()) {
                select(prefs.getInt("cur", 0).coerceIn(0, tabs.size - 1))
                // Only the tab in view loads now; others load when first opened.
                tabs[cur].web.loadUrl(tabs[cur].url)
            }
        } catch (_: Exception) {}
    }

    // ---- web ----
    private fun isBlocked(host: String?): Boolean {
        var h = host?.lowercase() ?: return false
        while (true) {
            if (h in blocked) return true
            val i = h.indexOf('.')
            if (i < 0) return false
            h = h.substring(i + 1)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun makeWeb(): WebView {
        val w = WebView(this)
        w.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            setSupportMultipleWindows(true)
            javaScriptCanOpenWindowsAutomatically = false
            mediaPlaybackRequiresUserGesture = true
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            builtInZoomControls = true
            displayZoomControls = false
            allowFileAccess = false
            allowContentAccess = false
            setGeolocationEnabled(false)
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(w, false)
        w.setDownloadListener { url, ua, cd, mime, _ ->
            try {
                val r = DownloadManager.Request(Uri.parse(url))
                r.setMimeType(mime)
                r.addRequestHeader("User-Agent", ua)
                CookieManager.getInstance().getCookie(url)?.let { r.addRequestHeader("Cookie", it) }
                r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, URLUtil.guessFileName(url, cd, mime))
                (getSystemService(DOWNLOAD_SERVICE) as DownloadManager).enqueue(r)
                Toast.makeText(this, "Downloading…", Toast.LENGTH_SHORT).show()
            } catch (e: Exception) {
                Toast.makeText(this, "Download failed", Toast.LENGTH_SHORT).show()
            }
        }
        w.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest): WebResourceResponse? =
                if (isBlocked(r.url.host)) WebResourceResponse("text/plain", "utf-8", ByteArrayInputStream(ByteArray(0))) else null

            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean {
                val u = r.url
                val s = u.scheme ?: return false
                if (s == "http" || s == "https" || s == "file" || s == "about") return false
                try { startActivity(Intent(Intent.ACTION_VIEW, u)) } catch (_: Exception) {}
                return true
            }

            override fun onPageStarted(v: WebView, url: String, f: Bitmap?) {
                tab(v)?.url = url
                if (v === current()) { address.setText(url); progress.visibility = View.VISIBLE }
            }

            override fun onPageFinished(v: WebView, url: String) {
                tab(v)?.let { it.url = url; it.title = v.title ?: it.title }
                if (v === current()) { address.setText(url); progress.visibility = View.GONE }
            }
        }
        w.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(v: WebView, p: Int) { if (v === current()) progress.progress = p }
            override fun onReceivedTitle(v: WebView, t: String?) { tab(v)?.title = t ?: "" }

            override fun onCreateWindow(v: WebView, dialog: Boolean, user: Boolean, msg: android.os.Message): Boolean {
                if (!user) return false // pop-ups the page opens by itself are refused
                val t = Tab(makeWeb()); tabs.add(t); select(tabs.size - 1)
                (msg.obj as WebView.WebViewTransport).webView = t.web
                msg.sendToTarget()
                return true
            }

            override fun onCloseWindow(v: WebView) { tabs.indexOfFirst { it.web === v }.takeIf { it >= 0 }?.let { closeTab(it) } }

            override fun onShowFileChooser(v: WebView, cb: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean {
                fileCb?.onReceiveValue(null)
                fileCb = cb
                return try {
                    startActivityForResult(p.createIntent(), 77); true
                } catch (_: Exception) { fileCb = null; false }
            }

            override fun onShowCustomView(view: View, cb: CustomViewCallback) {
                if (customView != null) { cb.onCustomViewHidden(); return }
                customView = view; customCb = cb
                view.setBackgroundColor(Color.BLACK)
                root.addView(view, FrameLayout.LayoutParams(-1, -1))
                window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_FULLSCREEN or
                    View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            }

            override fun onHideCustomView() { hideCustom() }

            // Camera, microphone and location are refused; desktop Orbit asks per site, this app does not yet.
            override fun onPermissionRequest(r: PermissionRequest) { r.deny() }
            override fun onGeolocationPermissionsShowPrompt(o: String, cb: GeolocationPermissions.Callback) { cb.invoke(o, false, false) }
        }
        return w
    }

    private fun tab(v: WebView): Tab? = tabs.firstOrNull { it.web === v }

    private fun hideCustom() {
        customView?.let { root.removeView(it) }
        customView = null
        customCb?.onCustomViewHidden(); customCb = null
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_VISIBLE
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(req: Int, res: Int, data: Intent?) {
        if (req == 77) {
            fileCb?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data))
            fileCb = null
        } else super.onActivityResult(req, res, data)
    }

    override fun onDestroy() { tabs.forEach { it.web.destroy() }; super.onDestroy() }
}

object BuildInfo {
    fun version(): String = try {
        val c = Class.forName("app.orbit.browser.BuildConfig")
        c.getField("VERSION_NAME").get(null) as String
    } catch (_: Throwable) { "" }
}
