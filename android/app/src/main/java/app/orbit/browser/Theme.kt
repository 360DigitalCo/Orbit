package app.orbit.browser

import android.content.Context
import android.content.res.Configuration
import android.graphics.drawable.GradientDrawable

/** Orbit's colours, matching the desktop app. Light or dark follows the phone. */
class Pal(val dark: Boolean) {
    val strip = if (dark) 0xFF121722.toInt() else 0xFFDEE6F3.toInt()
    val paper = if (dark) 0xFF1F2735.toInt() else 0xFFFFFFFF.toInt()
    val field = if (dark) 0xFF141A26.toInt() else 0xFFEEF2FA.toInt()
    val ink = if (dark) 0xFFE8EDF7.toInt() else 0xFF1B2433.toInt()
    val soft = if (dark) 0xFFAAB4C8.toInt() else 0xFF55607A.toInt()
    val faint = if (dark) 0xFF7A859B.toInt() else 0xFF8A94A8.toInt()
    val line = if (dark) 0xFF2C3649.toInt() else 0xFFCDD7E8.toInt()
    val accent = if (dark) 0xFF6FA3FF.toInt() else 0xFF1A62E6.toInt()
    val danger = if (dark) 0xFFFF7A7A.toInt() else 0xFFD33A3A.toInt()
    val ok = if (dark) 0xFF55C98B.toInt() else 0xFF2E9D62.toInt()
}

fun pal(c: Context): Pal =
    Pal((c.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES)

fun dp(c: Context, v: Int): Int = (v * c.resources.displayMetrics.density + 0.5f).toInt()

fun rounded(fill: Int, radius: Float, stroke: Int = 0, strokePx: Int = 0): GradientDrawable {
    val g = GradientDrawable()
    g.setColor(fill)
    g.cornerRadius = radius
    if (strokePx > 0) g.setStroke(strokePx, stroke)
    return g
}

fun roundedTop(fill: Int, radius: Float, stroke: Int, strokePx: Int): GradientDrawable {
    val g = GradientDrawable()
    g.setColor(fill)
    g.cornerRadii = floatArrayOf(radius, radius, radius, radius, 0f, 0f, 0f, 0f)
    g.setStroke(strokePx, stroke)
    return g
}
