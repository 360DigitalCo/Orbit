package app.orbit.browser

import android.app.Activity
import android.app.Dialog
import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** One row in a bottom sheet. */
class Row(
    val label: String,
    val sub: String? = null,
    val value: String? = null,
    val danger: Boolean = false,
    val keep: Boolean = false,
    val icon: String? = null,
    val fn: () -> Unit = {}
)

private class MaxScroll(c: Context, private val maxH: Int) : ScrollView(c) {
    override fun onMeasure(w: Int, h: Int) {
        super.onMeasure(w, View.MeasureSpec.makeMeasureSpec(maxH, View.MeasureSpec.AT_MOST))
    }
}

/**
 * Orbit's own dialogs: the same look for alerts, questions, text entry and sheets, instead of the
 * system's. Everything the web asks through alert(), confirm() and prompt() goes through these too.
 */
object Dlg {
    private fun text(a: Activity, s: String, size: Float, color: Int, bold: Boolean): TextView {
        val t = TextView(a)
        t.text = s
        t.textSize = size
        t.setTextColor(color)
        if (bold) t.typeface = Typeface.DEFAULT_BOLD
        return t
    }

    private fun make(a: Activity, bottom: Boolean): Pair<Dialog, LinearLayout> {
        val p = pal(a)
        val d = Dialog(a)
        d.requestWindowFeature(Window.FEATURE_NO_TITLE)
        val box = LinearLayout(a)
        box.orientation = LinearLayout.VERTICAL
        if (bottom) {
            box.setPadding(dp(a, 8), dp(a, 14), dp(a, 8), dp(a, 14))
            box.background = roundedTop(p.paper, dp(a, 22).toFloat(), p.line, 1)
        } else {
            box.setPadding(dp(a, 24), dp(a, 22), dp(a, 18), dp(a, 12))
            box.background = rounded(p.paper, dp(a, 18).toFloat(), p.line, 1)
        }
        d.setContentView(box)
        val w = d.window
        if (w != null) {
            w.setBackgroundDrawableResource(android.R.color.transparent)
            if (bottom) {
                w.setGravity(Gravity.BOTTOM)
                w.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
            } else {
                val width = minOf((a.resources.displayMetrics.widthPixels * 0.9f).toInt(), dp(a, 400))
                w.setLayout(width, ViewGroup.LayoutParams.WRAP_CONTENT)
            }
        }
        return Pair(d, box)
    }

    private fun button(a: Activity, label: String, primary: Boolean, danger: Boolean, fn: () -> Unit): Button {
        val p = pal(a)
        val b = Button(a)
        b.text = label
        b.isAllCaps = false
        b.textSize = 14f
        b.typeface = Typeface.DEFAULT_BOLD
        b.minWidth = 0
        b.minimumWidth = 0
        b.setPadding(dp(a, 16), 0, dp(a, 16), 0)
        if (primary) {
            b.setTextColor(Color.WHITE)
            b.background = rounded(if (danger) p.danger else p.accent, dp(a, 20).toFloat())
        } else {
            b.setTextColor(if (danger) p.danger else p.accent)
            b.background = null
        }
        b.setOnClickListener { fn() }
        return b
    }

    private fun buttons(a: Activity, box: LinearLayout, vararg bs: Button) {
        val row = LinearLayout(a)
        row.orientation = LinearLayout.HORIZONTAL
        row.gravity = Gravity.END or Gravity.CENTER_VERTICAL
        val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(a, 40))
        lp.leftMargin = dp(a, 6)
        for (b in bs) row.addView(b, lp)
        val rp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        rp.topMargin = dp(a, 18)
        box.addView(row, rp)
    }

    private fun head(a: Activity, box: LinearLayout, title: String, msg: String?) {
        val p = pal(a)
        box.addView(text(a, title, 19f, p.ink, true))
        if (!msg.isNullOrEmpty()) {
            val m = text(a, msg, 14.5f, p.soft, false)
            m.setLineSpacing(0f, 1.15f)
            val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
            lp.topMargin = dp(a, 10)
            val sv = MaxScroll(a, (a.resources.displayMetrics.heightPixels * 0.45f).toInt())
            sv.addView(m)
            box.addView(sv, lp)
        }
    }

    fun alert(a: Activity, title: String, msg: String?, ok: String = "OK", done: () -> Unit = {}) {
        if (a.isFinishing) { done(); return }
        val (d, box) = make(a, false)
        head(a, box, title, msg)
        var fired = false
        fun fin() { if (!fired) { fired = true; done() } }
        buttons(a, box, button(a, ok, true, false) { d.dismiss(); fin() })
        d.setOnCancelListener { fin() }
        d.show()
    }

    fun confirm(
        a: Activity, title: String, msg: String?, ok: String = "OK", cancel: String = "Cancel",
        danger: Boolean = false, cb: (Boolean) -> Unit
    ) {
        if (a.isFinishing) { cb(false); return }
        val (d, box) = make(a, false)
        head(a, box, title, msg)
        var fired = false
        fun fin(v: Boolean) { if (!fired) { fired = true; cb(v) } }
        buttons(
            a, box,
            button(a, cancel, false, false) { d.dismiss(); fin(false) },
            button(a, ok, true, danger) { d.dismiss(); fin(true) }
        )
        d.setOnCancelListener { fin(false) }
        d.show()
    }

    fun prompt(
        a: Activity, title: String, msg: String?, def: String = "", hint: String = "",
        secret: Boolean = false, ok: String = "OK", cb: (String?) -> Unit
    ) {
        if (a.isFinishing) { cb(null); return }
        val p = pal(a)
        val (d, box) = make(a, false)
        head(a, box, title, msg)
        val e = EditText(a)
        e.setText(def)
        e.hint = hint
        e.setSingleLine(true)
        e.textSize = 15f
        e.setTextColor(p.ink)
        e.setHintTextColor(p.faint)
        e.setPadding(dp(a, 14), 0, dp(a, 14), 0)
        e.background = rounded(p.field, dp(a, 12).toFloat(), p.line, 1)
        if (secret) e.inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(a, 46))
        lp.topMargin = dp(a, 14)
        box.addView(e, lp)
        var fired = false
        fun fin(v: String?) { if (!fired) { fired = true; cb(v) } }
        buttons(
            a, box,
            button(a, "Cancel", false, false) { d.dismiss(); fin(null) },
            button(a, ok, true, false) { d.dismiss(); fin(e.text.toString()) }
        )
        d.setOnCancelListener { fin(null) }
        d.window?.setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE)
        d.show()
        e.requestFocus()
        e.selectAll()
    }

    /** A bottom sheet of rows. Returns the dialog so the caller can dismiss it. */
    fun sheet(a: Activity, title: String?, rows: List<Row>, header: View? = null, onClose: () -> Unit = {}): Dialog? {
        if (a.isFinishing) return null
        val p = pal(a)
        val (d, box) = make(a, true)
        if (title != null) {
            val t = text(a, title, 13f, p.faint, true)
            t.setPadding(dp(a, 16), 0, dp(a, 16), dp(a, 8))
            box.addView(t)
        }
        if (header != null) box.addView(header)
        val list = LinearLayout(a)
        list.orientation = LinearLayout.VERTICAL
        for (r in rows) {
            val line = LinearLayout(a)
            line.orientation = LinearLayout.HORIZONTAL
            line.gravity = Gravity.CENTER_VERTICAL
            line.setPadding(dp(a, 20), dp(a, 13), dp(a, 20), dp(a, 13))
            line.minimumHeight = dp(a, 52)
            if (r.icon != null) line.addView(IconView(a, r.icon, if (r.danger) p.danger else p.soft), LinearLayout.LayoutParams(dp(a, 24), dp(a, 24)).also { it.rightMargin = dp(a, 18) })
            val col = LinearLayout(a)
            col.orientation = LinearLayout.VERTICAL
            col.addView(text(a, r.label, 16f, if (r.danger) p.danger else p.ink, false))
            if (r.sub != null) col.addView(text(a, r.sub, 12.5f, p.faint, false))
            line.addView(col, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
            if (r.value != null) line.addView(text(a, r.value, 14f, p.accent, true))
            val pressed = rounded(p.accent and 0x00FFFFFF or 0x22000000, dp(a, 12).toFloat())
            line.setOnClickListener {
                // The choice is made before the sheet closes, so closing is never read as "no".
                r.fn()
                if (!r.keep) d.dismiss()
            }
            line.setOnTouchListener { v, ev ->
                when (ev.actionMasked) {
                    android.view.MotionEvent.ACTION_DOWN -> v.background = pressed
                    android.view.MotionEvent.ACTION_UP, android.view.MotionEvent.ACTION_CANCEL -> v.background = null
                }
                false
            }
            list.addView(line)
        }
        val sv = MaxScroll(a, (a.resources.displayMetrics.heightPixels * 0.72f).toInt())
        sv.addView(list)
        box.addView(sv)
        d.setOnDismissListener { onClose() }
        d.show()
        return d
    }
}
