plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Signing: with ANDROID_KEYSTORE_FILE (and its password, alias and key password) set, the release
// build is signed with that key. Without them it is signed with the standard debug key, so the
// APK still installs on a phone, but it cannot be published to a store.
val keystoreFile: String? = System.getenv("ANDROID_KEYSTORE_FILE")

android {
    namespace = "app.orbit.browser"
    compileSdk = 34

    defaultConfig {
        applicationId = "app.orbit.browser"
        minSdk = 24
        targetSdk = 34
        versionCode = (findProperty("orbitVersionCode") ?: "1").toString().toInt()
        versionName = (findProperty("orbitVersionName") ?: "0.0.0").toString()
    }

    signingConfigs {
        if (keystoreFile != null) {
            create("orbitRelease") {
                storeFile = file(keystoreFile)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = if (keystoreFile != null) {
                signingConfigs.getByName("orbitRelease")
            } else {
                signingConfigs.getByName("debug")
            }
        }
    }

    buildFeatures { buildConfig = true }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}
