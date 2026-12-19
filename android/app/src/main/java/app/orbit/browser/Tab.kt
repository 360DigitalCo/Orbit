package app.orbit.browser

import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import android.webkit.JavascriptInterface
import android.webkit.WebView
import java.io.File

class PdfDoc(val file: File, val pfd: ParcelFileDescriptor, val r: PdfRenderer, val name: String)

class Tab {
    lateinit var web: WebView
    var hasWeb = false
    var internal = false
    /** newtab, bookmarks, history ... while an Orbit page is showing. */
    var kind = ""
    var title = ""
    /** What the address bar shows (orbit://... for Orbit pages). */
    var url = ""
    /** Address to load the first time this tab is opened (restored tabs wait until then). */
    var pending: String? = null
    var pinned = false
    /** Workspace name; empty is Main. */
    var ws = ""
    /** When the person last looked at this tab (milliseconds), for putting idle tabs to sleep. */
    var lastUsed = 0L
    /** A private tab: Orbit keeps no history, saved passwords or session entry for it. */
    var priv = false
    /** Set while a saved offline copy is shown: the address of the original page. */
    var offlineOf = ""
    /** The http:// address a page was upgraded from, and a site the person chose to open without HTTPS. */
    var httpFallback = ""
    var httpOk = ""
    /** Tab group name, empty when the tab is in none. */
    var group = ""
    /** Technologies TraceGlyph found on this page. */
    var trace: org.json.JSONObject? = null
    var thumb: android.graphics.Bitmap? = null
    var desktop = false
    var progress = 100
    var errKind = ""
    var srcText = ""
    var srcUrl = ""
    var pdf: PdfDoc? = null
    var pdfError = ""
    var pdfName = ""
}

/** The only thing Orbit's own pages can reach. Web pages never get this object. */
class Bridge(private val act: MainActivity, private val tab: Tab) {
    @JavascriptInterface
    fun call(json: String) {
        act.runOnUiThread { act.onPage(tab, json) }
    }

    @JavascriptInterface
    fun pdfPage(n: Int, w: Int): String = Pdfs.page(tab, n, w)
}
