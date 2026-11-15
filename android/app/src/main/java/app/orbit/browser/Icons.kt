package app.orbit.browser

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.view.View

/** Small line icons, drawn here so the app needs no image files. */
class IconView(c: Context, var kind: String, var color: Int) : View(c) {
    private val p = Paint(Paint.ANTI_ALIAS_FLAG)
    var label: String = ""

    fun set(kind: String, color: Int) { this.kind = kind; this.color = color; invalidate() }

    override fun onDraw(cv: Canvas) {
        val s = minOf(width, height).toFloat()
        val u = s / 24f
        cv.save()
        cv.translate((width - s) / 2f, (height - s) / 2f)
        p.color = color
        p.style = Paint.Style.STROKE
        p.strokeWidth = 1.9f * u
        p.strokeCap = Paint.Cap.ROUND
        p.strokeJoin = Paint.Join.ROUND
        when (kind) {
            "lock" -> {
                cv.drawRoundRect(RectF(5f * u, 10.5f * u, 19f * u, 20f * u), 2.5f * u, 2.5f * u, p)
                val a = Path()
                a.moveTo(8f * u, 10.5f * u); a.lineTo(8f * u, 8f * u)
                a.arcTo(RectF(8f * u, 3.5f * u, 16f * u, 12.5f * u), 180f, 180f)
                a.lineTo(16f * u, 10.5f * u)
                cv.drawPath(a, p)
            }
            "warn" -> {
                val a = Path()
                a.moveTo(12f * u, 4f * u); a.lineTo(21f * u, 19.5f * u); a.lineTo(3f * u, 19.5f * u); a.close()
                cv.drawPath(a, p)
                cv.drawLine(12f * u, 10f * u, 12f * u, 14.5f * u, p)
                cv.drawPoint(12f * u, 17f * u, p)
            }
            "orbit" -> {
                cv.save(); cv.rotate(-24f, 12f * u, 12f * u)
                p.strokeWidth = 1.4f * u
                cv.drawOval(RectF(1.5f * u, 8.3f * u, 22.5f * u, 15.7f * u), p)
                p.style = Paint.Style.FILL
                cv.drawCircle(12f * u, 12f * u, 5.3f * u, p)
                cv.drawCircle(21.5f * u, 12f * u, 1.7f * u, p)
                cv.restore()
            }
            "dots" -> {
                p.style = Paint.Style.FILL
                cv.drawCircle(12f * u, 5f * u, 1.9f * u, p)
                cv.drawCircle(12f * u, 12f * u, 1.9f * u, p)
                cv.drawCircle(12f * u, 19f * u, 1.9f * u, p)
            }
            "tabs" -> {
                cv.drawRoundRect(RectF(3.5f * u, 3.5f * u, 20.5f * u, 20.5f * u), 4f * u, 4f * u, p)
                p.style = Paint.Style.FILL
                p.textAlign = Paint.Align.CENTER
                p.textSize = 11.5f * u
                p.isFakeBoldText = true
                cv.drawText(label, 12f * u, 16.2f * u, p)
                p.isFakeBoldText = false
            }
            "close" -> {
                cv.drawLine(6f * u, 6f * u, 18f * u, 18f * u, p)
                cv.drawLine(18f * u, 6f * u, 6f * u, 18f * u, p)
            }
            "up" -> {
                val a = Path(); a.moveTo(6f * u, 15f * u); a.lineTo(12f * u, 9f * u); a.lineTo(18f * u, 15f * u); cv.drawPath(a, p)
            }
            "down" -> {
                val a = Path(); a.moveTo(6f * u, 9f * u); a.lineTo(12f * u, 15f * u); a.lineTo(18f * u, 9f * u); cv.drawPath(a, p)
            }
            "plus" -> {
                cv.drawLine(12f * u, 5f * u, 12f * u, 19f * u, p)
                cv.drawLine(5f * u, 12f * u, 19f * u, 12f * u, p)
            }
        }
        cv.restore()
    }
}
