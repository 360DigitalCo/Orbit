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
            "back" -> { val a = Path(); a.moveTo(19f * u, 12f * u); a.lineTo(5f * u, 12f * u); a.moveTo(11f * u, 6f * u); a.lineTo(5f * u, 12f * u); a.lineTo(11f * u, 18f * u); cv.drawPath(a, p) }
            "fwd" -> { val a = Path(); a.moveTo(5f * u, 12f * u); a.lineTo(19f * u, 12f * u); a.moveTo(13f * u, 6f * u); a.lineTo(19f * u, 12f * u); a.lineTo(13f * u, 18f * u); cv.drawPath(a, p) }
            "reload" -> { cv.drawArc(RectF(5f * u, 5f * u, 19f * u, 19f * u), -50f, 290f, false, p); val a = Path(); a.moveTo(15f * u, 3.5f * u); a.lineTo(18.5f * u, 6.5f * u); a.lineTo(14.5f * u, 8.5f * u); cv.drawPath(a, p) }
            "star", "starfill" -> {
                val a = Path()
                for (i in 0 until 10) {
                    val r = if (i % 2 == 0) 9.5f else 4.2f
                    val ang = Math.toRadians((-90 + i * 36).toDouble())
                    val x = 12f * u + (r * u * Math.cos(ang)).toFloat(); val y = 12.5f * u + (r * u * Math.sin(ang)).toFloat()
                    if (i == 0) a.moveTo(x, y) else a.lineTo(x, y)
                }
                a.close()
                if (kind == "starfill") p.style = Paint.Style.FILL_AND_STROKE
                cv.drawPath(a, p)
            }
            "share" -> {
                p.style = Paint.Style.FILL
                cv.drawCircle(6f * u, 12f * u, 2.4f * u, p); cv.drawCircle(18f * u, 5.5f * u, 2.4f * u, p); cv.drawCircle(18f * u, 18.5f * u, 2.4f * u, p)
                p.style = Paint.Style.STROKE
                cv.drawLine(7.8f * u, 11f * u, 16.2f * u, 6.6f * u, p); cv.drawLine(7.8f * u, 13f * u, 16.2f * u, 17.4f * u, p)
            }
            "incog" -> {
                cv.drawLine(3f * u, 11f * u, 21f * u, 11f * u, p)
                val a = Path(); a.moveTo(6f * u, 11f * u); a.lineTo(8f * u, 5f * u); a.lineTo(16f * u, 5f * u); a.lineTo(18f * u, 11f * u); cv.drawPath(a, p)
                cv.drawCircle(8f * u, 16f * u, 2.6f * u, p); cv.drawCircle(16f * u, 16f * u, 2.6f * u, p); cv.drawLine(10.6f * u, 15.5f * u, 13.4f * u, 15.5f * u, p)
            }
            "reader" -> { for (i in 0..3) cv.drawLine(5f * u, (6f + i * 4f) * u, if (i == 3) 13f * u else 19f * u, (6f + i * 4f) * u, p) }
            "find" -> { cv.drawCircle(10.5f * u, 10.5f * u, 6f * u, p); cv.drawLine(15f * u, 15f * u, 20f * u, 20f * u, p) }
            "gear" -> {
                cv.drawCircle(12f * u, 12f * u, 3.2f * u, p)
                for (i in 0 until 8) { val ang = Math.toRadians((i * 45).toDouble()); cv.drawLine(12f * u + (6.2f * u * Math.cos(ang)).toFloat(), 12f * u + (6.2f * u * Math.sin(ang)).toFloat(), 12f * u + (9f * u * Math.cos(ang)).toFloat(), 12f * u + (9f * u * Math.sin(ang)).toFloat(), p) }
            }
            "note" -> { cv.drawRoundRect(RectF(5f * u, 3.5f * u, 19f * u, 20.5f * u), 2.5f * u, 2.5f * u, p); cv.drawLine(8.5f * u, 9f * u, 15.5f * u, 9f * u, p); cv.drawLine(8.5f * u, 13f * u, 15.5f * u, 13f * u, p) }
            "clock" -> { cv.drawCircle(12f * u, 12f * u, 8.5f * u, p); cv.drawLine(12f * u, 7f * u, 12f * u, 12f * u, p); cv.drawLine(12f * u, 12f * u, 15.5f * u, 14f * u, p) }
            "dl" -> { cv.drawLine(12f * u, 4f * u, 12f * u, 15f * u, p); val a = Path(); a.moveTo(7f * u, 10.5f * u); a.lineTo(12f * u, 15.5f * u); a.lineTo(17f * u, 10.5f * u); cv.drawPath(a, p); cv.drawLine(5f * u, 20f * u, 19f * u, 20f * u, p) }
            "key" -> { cv.drawCircle(8f * u, 12f * u, 3.8f * u, p); cv.drawLine(11.8f * u, 12f * u, 20f * u, 12f * u, p); cv.drawLine(17f * u, 12f * u, 17f * u, 15f * u, p) }
            "pin" -> { val a = Path(); a.moveTo(12f * u, 21f * u); a.cubicTo(5f * u, 14f * u, 5f * u, 3.5f * u, 12f * u, 3.5f * u); a.cubicTo(19f * u, 3.5f * u, 19f * u, 14f * u, 12f * u, 21f * u); cv.drawPath(a, p); cv.drawCircle(12f * u, 10f * u, 2.4f * u, p) }
            "shield" -> { val a = Path(); a.moveTo(12f * u, 3f * u); a.lineTo(19f * u, 6f * u); a.lineTo(19f * u, 12f * u); a.cubicTo(19f * u, 16.5f * u, 15.5f * u, 19.5f * u, 12f * u, 21f * u); a.cubicTo(8.5f * u, 19.5f * u, 5f * u, 16.5f * u, 5f * u, 12f * u); a.lineTo(5f * u, 6f * u); a.close(); cv.drawPath(a, p) }
            "info" -> { cv.drawCircle(12f * u, 12f * u, 8.5f * u, p); cv.drawLine(12f * u, 11f * u, 12f * u, 16f * u, p); cv.drawPoint(12f * u, 8f * u, p) }
            "desk" -> { cv.drawRoundRect(RectF(3f * u, 5f * u, 21f * u, 16f * u), 2f * u, 2f * u, p); cv.drawLine(9f * u, 20f * u, 15f * u, 20f * u, p); cv.drawLine(12f * u, 16f * u, 12f * u, 20f * u, p) }
            "print" -> { cv.drawRoundRect(RectF(4f * u, 9f * u, 20f * u, 17f * u), 2f * u, 2f * u, p); cv.drawRect(RectF(7f * u, 4f * u, 17f * u, 9f * u), p); cv.drawRect(RectF(7f * u, 14f * u, 17f * u, 20f * u), p) }
            "code" -> { val a = Path(); a.moveTo(9f * u, 7f * u); a.lineTo(4f * u, 12f * u); a.lineTo(9f * u, 17f * u); a.moveTo(15f * u, 7f * u); a.lineTo(20f * u, 12f * u); a.lineTo(15f * u, 17f * u); cv.drawPath(a, p) }
            "tab" -> { cv.drawRoundRect(RectF(4f * u, 5f * u, 20f * u, 19f * u), 3f * u, 3f * u, p); cv.drawLine(4f * u, 9.5f * u, 20f * u, 9.5f * u, p) }
            "book" -> { val a = Path(); a.moveTo(6.5f * u, 3.5f * u); a.lineTo(17.5f * u, 3.5f * u); a.lineTo(17.5f * u, 20.5f * u); a.lineTo(12f * u, 16f * u); a.lineTo(6.5f * u, 20.5f * u); a.close(); cv.drawPath(a, p) }
            "mic" -> {
                cv.drawRoundRect(RectF(9f * u, 3f * u, 15f * u, 14f * u), 3f * u, 3f * u, p)
                val a = Path(); a.moveTo(6f * u, 11f * u); a.quadTo(6f * u, 17f * u, 12f * u, 17f * u); a.quadTo(18f * u, 17f * u, 18f * u, 11f * u); cv.drawPath(a, p)
                cv.drawLine(12f * u, 17f * u, 12f * u, 21f * u, p)
            }
            "plus" -> {
                cv.drawLine(12f * u, 5f * u, 12f * u, 19f * u, p)
                cv.drawLine(5f * u, 12f * u, 19f * u, 12f * u, p)
            }
        }
        cv.restore()
    }
}
