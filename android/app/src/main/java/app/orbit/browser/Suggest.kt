package app.orbit.browser

/** Answers typed into the address bar: arithmetic and unit conversions, computed on the phone. */
object Suggest {
    private val units: Map<String, Map<String, Double>> = mapOf(
        "length" to mapOf("m" to 1.0, "km" to 1000.0, "cm" to 0.01, "mm" to 0.001, "mi" to 1609.344, "ft" to 0.3048, "in" to 0.0254, "yd" to 0.9144),
        "mass" to mapOf("kg" to 1.0, "g" to 0.001, "mg" to 0.000001, "lb" to 0.45359237, "oz" to 0.028349523125, "st" to 6.35029318),
        "volume" to mapOf("l" to 1.0, "ml" to 0.001, "gal" to 3.785411784, "qt" to 0.946352946, "pt" to 0.473176473, "cup" to 0.2365882365, "floz" to 0.0295735295625, "tbsp" to 0.01478676478125, "tsp" to 0.00492892159375),
        "data" to mapOf("b" to 1.0, "kb" to 1e3, "mb" to 1e6, "gb" to 1e9, "tb" to 1e12, "kib" to 1024.0, "mib" to 1048576.0, "gib" to 1073741824.0),
        "time" to mapOf("s" to 1.0, "min" to 60.0, "h" to 3600.0, "d" to 86400.0, "wk" to 604800.0),
        "speed" to mapOf("m/s" to 1.0, "km/h" to 0.2777777778, "mph" to 0.44704, "kn" to 0.5144444444)
    )
    private val alias = mapOf(
        "meter" to "m", "meters" to "m", "metre" to "m", "metres" to "m", "kilometer" to "km", "kilometers" to "km", "kilometre" to "km", "kilometres" to "km",
        "centimeter" to "cm", "centimeters" to "cm", "millimeter" to "mm", "millimeters" to "mm", "mile" to "mi", "miles" to "mi", "foot" to "ft", "feet" to "ft",
        "inch" to "in", "inches" to "in", "yard" to "yd", "yards" to "yd", "kilogram" to "kg", "kilograms" to "kg", "kgs" to "kg", "gram" to "g", "grams" to "g",
        "pound" to "lb", "pounds" to "lb", "lbs" to "lb", "ounce" to "oz", "ounces" to "oz", "stone" to "st", "liter" to "l", "liters" to "l", "litre" to "l", "litres" to "l",
        "milliliter" to "ml", "milliliters" to "ml", "gallon" to "gal", "gallons" to "gal", "quart" to "qt", "quarts" to "qt", "pint" to "pt", "pints" to "pt", "cups" to "cup",
        "tablespoon" to "tbsp", "tablespoons" to "tbsp", "teaspoon" to "tsp", "teaspoons" to "tsp", "second" to "s", "seconds" to "s", "sec" to "s", "secs" to "s",
        "minute" to "min", "minutes" to "min", "mins" to "min", "hour" to "h", "hours" to "h", "hr" to "h", "hrs" to "h", "day" to "d", "days" to "d", "week" to "wk", "weeks" to "wk",
        "kph" to "km/h", "kmh" to "km/h", "knots" to "kn", "celsius" to "c", "fahrenheit" to "f", "kelvin" to "k", "°c" to "c", "°f" to "f",
        "byte" to "b", "bytes" to "b", "kilobytes" to "kb", "megabytes" to "mb", "gigabytes" to "gb", "terabytes" to "tb"
    )

    private fun key(u: String): String = u.lowercase().let { alias[it] ?: it }

    fun fmt(n: Double): String {
        val a = Math.abs(n)
        val s = if (a >= 1e9 || (a < 1e-4 && a > 0)) String.format(java.util.Locale.US, "%.6e", n) else java.math.BigDecimal(n).round(java.math.MathContext(10)).stripTrailingZeros().toPlainString()
        return s
    }

    /** "5 km to mi" style conversions; null when the text is not one. */
    fun convert(q: String): String? {
        val m = Regex("^(-?[\\d.,]+)\\s*([a-zA-Z°/]+)\\s*(?:to|in|into|as|=)\\s*([a-zA-Z°/]+)$").find(q.trim()) ?: return null
        val v = m.groupValues[1].replace(",", "").toDoubleOrNull() ?: return null
        val a = key(m.groupValues[2]); val b = key(m.groupValues[3])
        val t = setOf("c", "f", "k")
        if (a in t && b in t) {
            val c = when (a) { "c" -> v; "f" -> (v - 32) * 5 / 9; else -> v - 273.15 }
            val r = when (b) { "c" -> c; "f" -> c * 9 / 5 + 32; else -> c + 273.15 }
            return fmt(v) + " °" + a.uppercase() + " = " + fmt(r) + " °" + b.uppercase()
        }
        for ((_, tab) in units) {
            val x = tab[a]; val y = tab[b]
            if (x != null && y != null) return fmt(v) + " " + a + " = " + fmt(v * x / y) + " " + b
        }
        return null
    }

    /** Plain arithmetic: + - * / ^ % and brackets. Null unless the text is a real calculation. */
    fun calc(src: String): Double? {
        val s = src.replace("×", "*").replace("÷", "/").replace("**", "^").replace(",", "").replace(Regex("\\s+"), "")
            .replace(Regex("(?<=\\d)x(?=[\\d(])"), "*")
        if (!Regex("^[\\d.+\\-*/^%()]+$").matches(s) || !s.any { it.isDigit() }) return null
        if (!s.trimStart('-', '+').any { it in "+-*/^%" }) return null
        return try {
            val p = Parser(s)
            val r = p.add()
            if (p.done() && r.isFinite()) r else null
        } catch (e: Exception) { null }
    }

    private class Parser(val s: String) {
        var i = 0
        fun done() = i == s.length
        private fun peek(): Char = if (i < s.length) s[i] else '\u0000'
        private fun num(): Double {
            if (peek() == '(') { i++; val v = add(); if (peek() != ')') throw IllegalStateException(); i++; return v }
            val st = i
            while (peek().isDigit() || peek() == '.') i++
            if (st == i) throw IllegalStateException()
            return s.substring(st, i).toDouble()
        }
        private fun pow(): Double {
            val b = num()
            if (peek() == '^') { i++; return Math.pow(b, unary()) }
            if (peek() == '%') { i++; return b / 100 }
            return b
        }
        private fun unary(): Double {
            if (peek() == '-') { i++; return -unary() }
            if (peek() == '+') { i++; return unary() }
            return pow()
        }
        private fun mul(): Double {
            var v = unary()
            while (true) {
                val c = peek()
                if (c == '*') { i++; v *= unary() } else if (c == '/') { i++; v /= unary() } else return v
            }
        }
        fun add(): Double {
            var v = mul()
            while (true) {
                val c = peek()
                if (c == '+') { i++; v += mul() } else if (c == '-') { i++; v -= mul() } else return v
            }
        }
    }
}
