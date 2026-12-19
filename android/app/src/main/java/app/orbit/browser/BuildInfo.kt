package app.orbit.browser

object BuildInfo {
    fun version(): String = try {
        val c = Class.forName("app.orbit.browser.BuildConfig")
        c.getField("VERSION_NAME").get(null) as String
    } catch (e: Throwable) { "" }
}
