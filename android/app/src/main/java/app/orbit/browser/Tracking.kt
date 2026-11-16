package app.orbit.browser

import android.net.Uri

/**
 * Removes well-known tracking parameters (campaign tags and ad-click IDs) from web addresses.
 * This is a short built-in list; the desktop app uses the much larger ClearURLs rule set.
 */
object Tracking {
    private val names = setOf(
        "fbclid", "gclid", "gclsrc", "dclid", "gbraid", "wbraid", "msclkid", "yclid", "twclid", "ttclid", "li_fat_id",
        "igshid", "igsh", "mc_cid", "mc_eid", "_hsenc", "_hsmi", "hsctatracking", "mkt_tok", "vero_id", "oly_enc_id",
        "oly_anon_id", "wickedid", "ref_src", "ref_url", "spm", "scid", "s_cid", "icid", "cmpid", "trk", "trkid",
        "rb_clickid", "_openstat", "pk_campaign", "pk_kwd", "piwik_campaign", "piwik_kwd", "ml_subscriber", "ml_subscriber_hash"
    )

    fun clean(url: String): String {
        if (!url.startsWith("http://") && !url.startsWith("https://")) return url
        val q = url.indexOf('?')
        if (q < 0) return url
        return try {
            val u = Uri.parse(url)
            val keys = u.queryParameterNames
            if (keys.none { bad(it) }) return url
            val b = u.buildUpon().clearQuery()
            for (k in keys) if (!bad(k)) for (v in u.getQueryParameters(k)) b.appendQueryParameter(k, v)
            b.build().toString()
        } catch (e: Exception) { url }
    }

    private fun bad(k: String): Boolean = k.lowercase().let { it.startsWith("utm_") || it in names }
}
