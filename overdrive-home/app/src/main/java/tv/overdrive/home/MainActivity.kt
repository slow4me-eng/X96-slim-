package tv.overdrive.home

import android.app.Activity
import android.content.Intent
import android.content.pm.ResolveInfo
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class MainActivity : Activity() {
    private val bg = Color.rgb(8, 11, 16)
    private val surface = Color.rgb(18, 24, 34)
    private val surfaceRaised = Color.rgb(25, 34, 47)
    private val textMain = Color.rgb(242, 245, 249)
    private val textMuted = Color.rgb(145, 157, 174)
    private val accent = Color.rgb(120, 220, 232)
    private lateinit var clock: TextView
    private lateinit var dateLine: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.setBackgroundDrawableResource(android.R.color.transparent)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = (
            View.SYSTEM_UI_FLAG_FULLSCREEN or
            View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE
        )
        setContentView(buildScreen())
        refreshClock()
    }

    override fun onResume() {
        super.onResume()
        if (::clock.isInitialized) refreshClock()
    }

    private fun buildScreen(): View {
        val scroll = ScrollView(this).apply {
            isFillViewport = true
            setBackgroundColor(bg)
            descendantFocusability = ViewGroup.FOCUS_AFTER_DESCENDANTS
        }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(42), dp(28), dp(42), dp(36))
            setBackgroundColor(bg)
        }
        scroll.addView(page)

        val top = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val brand = TextView(this).apply {
            text = "OVERDRIVE"
            textSize = 17f
            letterSpacing = 0.18f
            setTextColor(textMain)
            typeface = Typeface.create("sans-serif", Typeface.BOLD)
        }
        val device = TextView(this).apply {
            text = "  /  X96 TV"
            textSize = 13f
            setTextColor(textMuted)
        }
        val brandBlock = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            addView(brand)
            addView(device)
        }
        top.addView(brandBlock, LinearLayout.LayoutParams(0, dp(36), 1f))
        val timeBlock = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.END
        }
        clock = TextView(this).apply {
            textSize = 22f
            setTextColor(textMain)
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        }
        dateLine = TextView(this).apply {
            textSize = 11f
            setTextColor(textMuted)
        }
        timeBlock.addView(clock)
        timeBlock.addView(dateLine)
        top.addView(timeBlock)
        page.addView(top)

        val hero = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(30), dp(25), dp(30), dp(25))
            background = rounded(surface, dp(20), 0, 0)
        }
        val eyebrow = text("PERSONAL TV INTERFACE", 11f, accent, true).apply {
            letterSpacing = 0.16f
        }
        val headline = text("Your screen. Your control.", 30f, textMain, true)
        val sub = text(
            "A clean home for the apps you actually use.",
            15f, textMuted, false
        )
        hero.addView(eyebrow)
        hero.addView(headline, margin(top = 9))
        hero.addView(sub, margin(top = 7))
        page.addView(hero, margin(top = 24, bottom = 25))

        page.addView(sectionTitle("YOUR APPS", "Installed apps, opened directly"))
        val apps = discoverApps()
        val grid = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }
        val columns = 5
        apps.chunked(columns).forEach { group ->
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
            }
            group.forEach { app ->
                row.addView(appCard(app), LinearLayout.LayoutParams(0, dp(116), 1f).apply {
                    setMargins(dp(6), dp(6), dp(6), dp(6))
                })
            }
            repeat(columns - group.size) {
                row.addView(View(this), LinearLayout.LayoutParams(0, dp(116), 1f).apply {
                    setMargins(dp(6), dp(6), dp(6), dp(6))
                })
            }
            grid.addView(row)
        }
        if (apps.isEmpty()) {
            grid.addView(text("No launchable apps were found.", 14f, textMuted, false))
        }
        page.addView(grid, margin(top = 8, bottom = 20))

        page.addView(sectionTitle("SYSTEM", "Settings and device controls"))
        val systemRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
        }
        val systemItems = listOf(
            SystemAction("Settings", "Android system settings") {
                safeStart(Intent(android.provider.Settings.ACTION_SETTINGS))
            },
            SystemAction("Network", "Wi-Fi and connectivity") {
                safeStart(Intent(android.provider.Settings.ACTION_WIFI_SETTINGS))
            },
            SystemAction("Device info", "Android version and status") {
                safeStart(Intent(android.provider.Settings.ACTION_DEVICE_INFO_SETTINGS))
            }
        )
        systemItems.forEach { item ->
            systemRow.addView(systemCard(item), LinearLayout.LayoutParams(0, dp(92), 1f).apply {
                setMargins(dp(6), dp(6), dp(6), dp(6))
            })
        }
        page.addView(systemRow)
        page.addView(
            text(
                "OVERDRIVE HOME  •  ${android.os.Build.VERSION.RELEASE}  •  ${android.os.Build.MODEL}",
                10f, textMuted, false
            ),
            margin(top = 22)
        )
        return scroll
    }

    private data class LaunchApp(
        val packageName: String,
        val activityName: String,
        val label: String,
        val icon: android.graphics.drawable.Drawable
    )

    private data class SystemAction(
        val title: String,
        val subtitle: String,
        val action: () -> Unit
    )

    private fun discoverApps(): List<LaunchApp> {
        val intents = listOf(
            Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LEANBACK_LAUNCHER),
            Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        )
        val found = LinkedHashMap<String, LaunchApp>()
        for (intent in intents) {
            val matches: List<ResolveInfo> = packageManager.queryIntentActivities(intent, 0)
            for (info in matches) {
                val activityInfo = info.activityInfo ?: continue
                val pkg = activityInfo.packageName
                if (pkg == packageName || found.containsKey(pkg)) continue
                val label = info.loadLabel(packageManager)?.toString()?.trim().orEmpty()
                if (label.isBlank()) continue
                found[pkg] = LaunchApp(
                    pkg,
                    activityInfo.name,
                    label,
                    info.loadIcon(packageManager)
                )
            }
        }
        val preferred = listOf(
            "com.google.android.youtube.tv",
            "org.smarttube.stable",
            "org.xbmc.kodi",
            "com.android.chrome",
            "com.spocky.projengmenu"
        )
        return found.values.sortedWith(
            compareBy<LaunchApp> {
                val index = preferred.indexOf(it.packageName)
                if (index < 0) Int.MAX_VALUE else index
            }.thenBy { it.label.lowercase(Locale.ROOT) }
        )
    }

    private fun appCard(app: LaunchApp): View {
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(10), dp(10), dp(10), dp(10))
            isFocusable = true
            isFocusableInTouchMode = true
            isClickable = true
            background = rounded(surface, dp(16), 0, 0)
            contentDescription = "Open ${app.label}"
        }
        val icon = ImageView(this).apply {
            setImageDrawable(app.icon)
            scaleType = ImageView.ScaleType.FIT_CENTER
        }
        card.addView(icon, LinearLayout.LayoutParams(dp(42), dp(42)))
        card.addView(
            text(app.label, 13f, textMain, true).apply {
                gravity = Gravity.CENTER
                maxLines = 1
                ellipsize = android.text.TextUtils.TruncateAt.END
            },
            margin(top = 9)
        )
        addFocusTreatment(card)
        card.setOnClickListener {
            val intent = packageManager.getLaunchIntentForPackage(app.packageName)
                ?: Intent(Intent.ACTION_MAIN).setClassName(app.packageName, app.activityName)
            safeStart(intent)
        }
        return card
    }

    private fun systemCard(item: SystemAction): View {
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(18), dp(14), dp(18), dp(14))
            isFocusable = true
            isFocusableInTouchMode = true
            isClickable = true
            background = rounded(surface, dp(14), 0, 0)
            contentDescription = item.title
        }
        card.addView(text(item.title, 15f, textMain, true))
        card.addView(text(item.subtitle, 11f, textMuted, false), margin(top = 5))
        addFocusTreatment(card)
        card.setOnClickListener { item.action() }
        return card
    }

    private fun addFocusTreatment(view: View) {
        view.setOnFocusChangeListener { v, focused ->
            v.background = if (focused) {
                rounded(surfaceRaised, dp(16), dp(2), accent)
            } else {
                rounded(surface, dp(16), dp(1), Color.rgb(40, 50, 64))
            }
            v.scaleX = if (focused) 1.025f else 1f
            v.scaleY = if (focused) 1.025f else 1f
        }
    }

    private fun sectionTitle(title: String, subtitle: String): View {
        val block = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }
        block.addView(text(title, 12f, textMain, true).apply { letterSpacing = 0.12f })
        block.addView(text(subtitle, 11f, textMuted, false), margin(top = 4))
        return block
    }

    private fun text(value: String, size: Float, color: Int, bold: Boolean): TextView =
        TextView(this).apply {
            text = value
            textSize = size
            setTextColor(color)
            typeface = Typeface.create(
                "sans-serif",
                if (bold) Typeface.BOLD else Typeface.NORMAL
            )
            includeFontPadding = true
        }

    private fun rounded(color: Int, radius: Int, strokeWidth: Int, strokeColor: Int) =
        GradientDrawable().apply {
            setColor(color)
            cornerRadius = radius.toFloat()
            if (strokeWidth > 0) setStroke(strokeWidth, strokeColor)
        }

    private fun margin(
        top: Int = 0,
        bottom: Int = 0,
        left: Int = 0,
        right: Int = 0
    ): LinearLayout.LayoutParams =
        LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        ).apply {
            setMargins(dp(left), dp(top), dp(right), dp(bottom))
        }

    private fun dp(value: Int): Int =
        (value * resources.displayMetrics.density).toInt()

    private fun refreshClock() {
        val now = Date()
        clock.text = SimpleDateFormat("HH:mm", Locale.getDefault()).format(now)
        dateLine.text = SimpleDateFormat("EEEE, d MMMM", Locale.getDefault()).format(now)
    }

    private fun safeStart(intent: Intent) {
        try {
            startActivity(intent)
        } catch (_: Exception) {
            // Keep the home screen alive if an optional system activity is unavailable.
        }
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (keyCode == KeyEvent.KEYCODE_MENU) {
            safeStart(Intent(android.provider.Settings.ACTION_SETTINGS))
            return true
        }
        return super.onKeyDown(keyCode, event)
    }
}
