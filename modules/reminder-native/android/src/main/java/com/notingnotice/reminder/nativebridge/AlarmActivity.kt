package com.notingnotice.reminder.nativebridge

import android.app.Activity
import android.app.AlertDialog
import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter

class AlarmActivity : Activity() {
    private val runtime get() = ReminderRuntime.get(this)
    private val main = Handler(Looper.getMainLooper())
    private val onChange: () -> Unit = { render() }
    private val clockTick = object : Runnable {
        override fun run() {
            clockView?.text = LocalTime.now().format(CLOCK_FORMAT)
            dateView?.text = formattedChineseDate(LocalDate.now())
            main.postDelayed(this, 15_000L)
        }
    }
    private lateinit var body: LinearLayout
    private var clockView: TextView? = null
    private var dateView: TextView? = null
    private var currentSession: String? = null
    private var pending = false

    @Suppress("DEPRECATION")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON,
            )
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT < 35) {
            window.statusBarColor = color("#0B0F17")
            window.navigationBarColor = color("#0B0F17")
        }
        body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
        }
        val scroll = ScrollView(this).apply {
            setBackgroundColor(color("#0B0F17"))
            isFillViewport = true
            addView(body)
            setOnApplyWindowInsetsListener { view, insets ->
                if (Build.VERSION.SDK_INT >= 30) {
                    val safe = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                    view.setPadding(safe.left, safe.top, safe.right, safe.bottom)
                } else {
                    view.setPadding(0, insets.systemWindowInsetTop, 0, insets.systemWindowInsetBottom)
                }
                insets
            }
        }
        setContentView(scroll)
        body.setPadding(dp(20), dp(44), dp(20), dp(32))
        currentSession = intent.getStringExtra("session")
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        currentSession = intent.getStringExtra("session")
        render()
    }

    override fun onStart() {
        super.onStart()
        runtime.subscribe(onChange)
        render()
        main.removeCallbacks(clockTick)
        main.postDelayed(clockTick, 15_000L)
    }

    override fun onStop() {
        main.removeCallbacks(clockTick)
        runtime.unsubscribe(onChange)
        super.onStop()
    }

    private fun render() {
        val session = runtime.session()
        if (session == null || session.items.isEmpty()) {
            finish()
            return
        }
        if (currentSession != session.id) {
            currentSession = session.id
        }
        body.removeAllViews()

        val badgeText = if (session.items.size == 1) "如期闹钟 · 响铃中" else "如期闹钟 · ${session.items.size} 项到期"
        body.addView(TextView(this).apply {
            text = badgeText
            textSize = 13f
            letterSpacing = 0.04f
            setTextColor(color("#9DB7FF"))
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            background = borderedShape("#162138", "#2A3D66", 999)
            setPadding(dp(16), dp(7), dp(16), dp(7))
            layoutParams = LinearLayout.LayoutParams(-2, -2).apply {
                gravity = Gravity.CENTER_HORIZONTAL
            }
        })

        clockView = TextView(this).apply {
            text = LocalTime.now().format(CLOCK_FORMAT)
            textSize = 68f
            setTextColor(color("#F5F8FD"))
            typeface = Typeface.create("sans-serif-light", Typeface.NORMAL)
            fontFeatureSettings = "tnum"
            letterSpacing = -0.02f
            gravity = Gravity.CENTER_HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(18) }
        }
        body.addView(clockView)

        dateView = TextView(this).apply {
            text = formattedChineseDate(LocalDate.now())
            textSize = 15f
            setTextColor(color("#96A4B8"))
            gravity = Gravity.CENTER_HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(-1, -2).apply {
                topMargin = dp(4)
                bottomMargin = dp(20)
            }
        }
        body.addView(dateView)

        val playback = runtime.repository.latestAudioStatus()
        if (playback?.optString("sessionId") == session.id) {
            alarmAudioMessage(playback.optString("code"))?.let { warningText ->
                body.addView(TextView(this).apply {
                    text = warningText
                    textSize = 14f
                    setTextColor(color("#F4CC8A"))
                    background = borderedShape("#271F13", "#4A3A20", 14)
                    setPadding(dp(16), dp(12), dp(16), dp(12))
                    layoutParams = LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(12) }
                })
            }
        }

        for ((item) in session.items) {
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                background = borderedShape("#151C28", "#263144", 22)
                setPadding(dp(20), dp(20), dp(20), dp(20))
                layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(12) }
            }
            body.addView(card)

            val meta = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
            }
            meta.addView(TextView(this).apply {
                text = "原定 ${item.local.replace('T', ' ').take(16)}"
                textSize = 13f
                fontFeatureSettings = "tnum"
                setTextColor(color("#9DB7FF"))
                typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                background = borderedShape("#1B2845", "#2B3F6B", 8)
                setPadding(dp(10), dp(4), dp(10), dp(4))
            })
            card.addView(meta)

            card.label(item.title, 24, "#F5F8FD", heading = true, topMarginDp = 12)
            if (item.note.isNotBlank()) {
                card.label(item.note.take(400), 15, "#B9C5D6", heading = false, topMarginDp = 8)
            }
            card.action("完成", primary = true, topMarginDp = 20) { submit(item, null) }
            card.action("稍后提醒", primary = false, topMarginDp = 10) { pickSnooze(item) }
        }
    }

    private fun pickSnooze(item: ReminderItem) {
        val durations = listOf(5, 10, 30, 60)
        val labels = durations.map { "$it 分钟后" } + listOf("明天 09:00", "自定义时间")
        AlertDialog.Builder(this).setTitle("稍后提醒")
            .setItems(labels.toTypedArray()) { _, index ->
                when {
                    index < durations.size -> submit(item, System.currentTimeMillis() + durations[index] * 60_000L)
                    index == durations.size -> submit(item, resolveLocal(LocalDate.now().plusDays(1).atTime(9, 0), ZoneId.systemDefault()))
                    else -> pickDateTime(item)
                }
            }.setNegativeButton("取消", null).show()
    }

    private fun pickDateTime(item: ReminderItem) {
        val suggested = LocalDateTime.now().plusHours(1)
        DatePickerDialog(this, { _, year, month, day ->
            TimePickerDialog(this, { _, hour, minute ->
                val whenLocal = LocalDateTime.of(year, month + 1, day, hour, minute)
                val whenMs = resolveLocal(whenLocal, ZoneId.systemDefault())
                if (whenMs > System.currentTimeMillis()) submit(item, whenMs)
                else AlertDialog.Builder(this).setMessage("请选择未来的时间").setPositiveButton("确定", null).show()
            }, suggested.hour, suggested.minute, true).show()
        }, suggested.year, suggested.monthValue - 1, suggested.dayOfMonth).show()
    }

    private fun submit(item: ReminderItem, until: Long?) {
        if (pending) return
        pending = true
        render()
        ReminderRuntime.worker.execute {
            val result = runCatching { runtime.mutate(item.id, uuid(), until, item.revision) }
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                pending = false
                render()
                if (result.isFailure && !isFinishing) {
                    AlertDialog.Builder(this).setMessage("未能更新提醒，请重试").setPositiveButton("确定", null).show()
                }
            }
        }
    }

    private fun LinearLayout.label(label: String, size: Int, hex: String, heading: Boolean = false, topMarginDp: Int = 0) {
        addView(TextView(this@AlarmActivity).apply {
            text = label
            textSize = size.toFloat()
            setTextColor(color(hex))
            setLineSpacing(dp(4).toFloat(), 1.0f)
            if (heading) {
                typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                if (Build.VERSION.SDK_INT >= 28) isAccessibilityHeading = true
            }
            layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(topMarginDp) }
        })
    }

    private fun LinearLayout.action(label: String, primary: Boolean, topMarginDp: Int, onClick: () -> Unit) {
        addView(Button(this@AlarmActivity).apply {
            text = label
            textSize = 16f
            isAllCaps = false
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            minimumHeight = dp(if (primary) 56 else 52)
            isEnabled = !pending
            setTextColor(color(if (primary) "#0B0F17" else "#E8EEF8"))
            val fill = if (primary) borderedShape("#7B9DFF", "#7B9DFF", 16) else borderedShape("#1F2A3C", "#33435E", 16)
            background = RippleDrawable(ColorStateList.valueOf(if (primary) 0x330B0F17 else 0x337B9DFF), fill, null)
            layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(topMarginDp) }
            setOnClickListener { onClick() }
        })
    }

    private fun formattedChineseDate(date: LocalDate): String {
        val weekday = WEEKDAYS[date.dayOfWeek.value - 1]
        return "${date.year} 年 ${date.monthValue} 月 ${date.dayOfMonth} 日 · 星期$weekday"
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density + .5f).toInt()
    private fun color(hex: String) = Color.parseColor(hex)
    private fun borderedShape(fillHex: String, strokeHex: String, radiusDp: Int) = GradientDrawable().apply {
        setColor(color(fillHex))
        setStroke(dp(1), color(strokeHex))
        cornerRadius = dp(radiusDp).toFloat()
    }

    private companion object {
        val CLOCK_FORMAT: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")
        val WEEKDAYS = arrayOf("一", "二", "三", "四", "五", "六", "日")
    }
}
