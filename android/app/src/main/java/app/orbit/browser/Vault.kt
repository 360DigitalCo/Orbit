package app.orbit.browser

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/**
 * Saved logins and payment cards. Sealed with AES-256-GCM under a key made from the master
 * password (PBKDF2-SHA256, 210,000 rounds); the key lives in memory only while unlocked and the
 * vault locks itself after 30 idle minutes. The security code (CVC) is never saved.
 */
object Vault {
    private const val IDLE = 30L * 60L * 1000L
    private var key: ByteArray? = null
    private var salt = ByteArray(0)
    private var data = JSONObject()
    private var used = 0L
    private lateinit var file: File
    private val main = Handler(Looper.getMainLooper())

    fun init(c: Context) { file = File(c.filesDir, "vault.json") }

    fun status(): String {
        if (key != null && System.currentTimeMillis() - used > IDLE) lock()
        if (key != null) return "open"
        return if (file.exists()) "locked" else "none"
    }

    private fun derive(pw: String, s: ByteArray): ByteArray {
        val f = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
        return f.generateSecret(PBEKeySpec(pw.toCharArray(), s, 210000, 256)).encoded
    }

    private fun save() {
        val k = key ?: return
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, SecretKeySpec(k, "AES"))
        val ct = c.doFinal(data.toString().toByteArray(Charsets.UTF_8))
        val o = JSONObject()
            .put("s", Base64.encodeToString(salt, Base64.NO_WRAP))
            .put("i", Base64.encodeToString(c.iv, Base64.NO_WRAP))
            .put("d", Base64.encodeToString(ct, Base64.NO_WRAP))
        val tmp = File(file.path + ".tmp")
        tmp.writeText(o.toString())
        tmp.renameTo(file)
    }

    /** Makes a new vault. Works off the main thread; `cb` runs on it. */
    fun create(pw: String, cb: (Boolean) -> Unit) {
        if (pw.length < 8 || file.exists()) { cb(false); return }
        Thread {
            val ok = try {
                val s = ByteArray(16)
                SecureRandom().nextBytes(s)
                val k = derive(pw, s)
                salt = s; key = k
                data = JSONObject().put("logins", JSONArray()).put("cards", JSONArray())
                used = System.currentTimeMillis()
                save()
                true
            } catch (e: Exception) { false }
            main.post { cb(ok) }
        }.start()
    }

    fun unlock(pw: String, cb: (Boolean) -> Unit) {
        Thread {
            val ok = try {
                val o = JSONObject(file.readText())
                val s = Base64.decode(o.getString("s"), Base64.NO_WRAP)
                val k = derive(pw, s)
                val c = Cipher.getInstance("AES/GCM/NoPadding")
                c.init(Cipher.DECRYPT_MODE, SecretKeySpec(k, "AES"), GCMParameterSpec(128, Base64.decode(o.getString("i"), Base64.NO_WRAP)))
                val plain = c.doFinal(Base64.decode(o.getString("d"), Base64.NO_WRAP))
                data = JSONObject(String(plain, Charsets.UTF_8))
                salt = s; key = k
                used = System.currentTimeMillis()
                true
            } catch (e: Exception) { false }
            main.post { cb(ok) }
        }.start()
    }

    fun lock() { key = null; data = JSONObject(); salt = ByteArray(0) }

    private fun open(): Boolean {
        if (status() != "open") return false
        used = System.currentTimeMillis()
        return true
    }

    // ---- logins ----
    fun logins(): JSONArray {
        if (!open()) return JSONArray()
        return data.optJSONArray("logins") ?: JSONArray()
    }

    fun forHost(host: String): List<JSONObject> {
        val out = ArrayList<JSONObject>()
        val a = logins()
        for (i in 0 until a.length()) {
            val o = a.getJSONObject(i)
            if (o.optString("host") == host) out.add(o)
        }
        return out
    }

    fun putLogin(host: String, user: String, pass: String): Boolean {
        if (!open() || host.isEmpty() || pass.isEmpty() || host.length > 200 || user.length > 200 || pass.length > 500) return false
        val a = logins()
        var found = false
        for (i in 0 until a.length()) {
            val o = a.getJSONObject(i)
            if (o.optString("host") == host && o.optString("user") == user) {
                o.put("pass", pass); o.put("t", System.currentTimeMillis()); found = true
            }
        }
        if (!found) {
            if (a.length() >= 2000) return false
            a.put(JSONObject().put("host", host).put("user", user).put("pass", pass).put("t", System.currentTimeMillis()))
        }
        data.put("logins", a)
        save()
        return true
    }

    fun removeLogin(host: String, user: String) {
        if (!open()) return
        val a = logins()
        val n = JSONArray()
        for (i in 0 until a.length()) {
            val o = a.getJSONObject(i)
            if (!(o.optString("host") == host && o.optString("user") == user)) n.put(o)
        }
        data.put("logins", n)
        save()
    }

    /** Same login with the same password already saved? 1 = identical, 0 = same user, other password, -1 = new. */
    fun compare(host: String, user: String, pass: String): Int {
        for (o in forHost(host)) if (o.optString("user") == user) return if (o.optString("pass") == pass) 1 else 0
        return -1
    }

    // ---- cards ----
    private fun luhn(d: String): Boolean {
        var sum = 0
        var alt = false
        for (ch in d.reversed()) {
            var n = ch - '0'
            if (n < 0 || n > 9) return false
            if (alt) { n *= 2; if (n > 9) n -= 9 }
            sum += n
            alt = !alt
        }
        return sum % 10 == 0
    }

    fun brand(n: String): String {
        val p2 = n.take(2).toIntOrNull() ?: 0
        val p4 = n.take(4).toIntOrNull() ?: 0
        return when {
            n.startsWith("4") -> "Visa"
            p2 in 51..55 || p4 in 2221..2720 -> "Mastercard"
            p2 == 34 || p2 == 37 -> "American Express"
            p4 == 6011 || p2 == 65 -> "Discover"
            else -> "Card"
        }
    }

    fun cards(): JSONArray {
        if (!open()) return JSONArray()
        return data.optJSONArray("cards") ?: JSONArray()
    }

    /** What the pages may show: never the whole number. */
    fun cardsMasked(): JSONArray {
        val out = JSONArray()
        val a = cards()
        for (i in 0 until a.length()) {
            val c = a.getJSONObject(i)
            val n = c.optString("number")
            out.put(
                JSONObject().put("nick", c.optString("nick")).put("brand", brand(n)).put("last4", n.takeLast(4))
                    .put("exp", c.optString("month").padStart(2, '0') + "/" + c.optString("year").takeLast(2))
                    .put("name", c.optString("name"))
            )
        }
        return out
    }

    /** Returns an error to show, or null when saved. */
    fun putCard(o: JSONObject): String? {
        if (!open()) return "Unlock the password vault first."
        val number = o.optString("number").filter { it.isDigit() }
        val month = o.optString("month").trim().trimStart('0')
        val year = o.optString("year").trim()
        val m = month.toIntOrNull() ?: 0
        if (number.length !in 12..19 || !luhn(number)) return "That card number does not look right."
        if (m !in 1..12 || (year.length != 2 && year.length != 4) || year.toIntOrNull() == null) return "Check the expiry date (month and year)."
        val nick = o.optString("nick").trim().take(40).ifEmpty { brand(number) + " " + number.takeLast(4) }
        val card = JSONObject().put("nick", nick).put("name", o.optString("name").trim().take(100))
            .put("number", number).put("month", m.toString()).put("year", year)
        val a = cards()
        val out = JSONArray()
        var done = false
        for (i in 0 until a.length()) {
            val e = a.getJSONObject(i)
            if (e.optString("nick") == nick) { out.put(card); done = true } else out.put(e)
        }
        if (!done) {
            if (out.length() >= 10) return "You can keep up to 10 cards."
            out.put(card)
        }
        data.put("cards", out)
        save()
        return null
    }

    fun removeCard(nick: String) {
        if (!open()) return
        val a = cards()
        val n = JSONArray()
        for (i in 0 until a.length()) if (a.getJSONObject(i).optString("nick") != nick) n.put(a.get(i))
        data.put("cards", n)
        save()
    }
}
