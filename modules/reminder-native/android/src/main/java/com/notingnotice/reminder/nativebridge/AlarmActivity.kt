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
    private val onChange: () -> Unit = { render() }
    private lateinit var body: LinearLayout
    private var currentSession: String? = null
    private var pending = false

    @Suppress("DEPRECATION")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT < 27) {
            window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
        }
        body = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val scroll = ScrollView(this).apply {
            setBackgroundColor(color("#0D1118"))
            isFillViewport = true
            addView(body)
            setOnApplyWindowInsetsListener { view, insets ->
                if (Build.VERSION.SDK_INT >= 30) {
                    val safe = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                    view.setPadding(safe.left, safe.top, safe.right, safe.bottom)
                } else view.setPadding(0, insets.systemWindowInsetTop, 0, insets.systemWindowInsetBottom)
                insets
            }
        }
        setContentView(scroll)
        body.setPadding(dp(20), dp(36), dp(20), dp(28))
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
    }

    override fun onStop() {
        runtime.unsubscribe(onChange)
        super.onStop()
    }

    private fun render() {
        val session = runtime.session()
        if (session?.id != currentSession || session == null || session.items.isEmpty()) {
            finish()
            return
        }
        body.removeAllViews()
        body.label(if (session.items.size == 1) "如期闹钟" else "如期闹钟 · ${session.items.size} 项", 16, "#A5B1C2")
        body.label(LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm")), 56, "#F3F6FA", true)
        val playback = runtime.repository.latestAudioStatus()
        if (playback?.optString("sessionId") == session.id) {
            alarmAudioMessage(playback.optString("code"))?.let { body.label(it, 15, "#F4CC8A") }
        }
        for ((item) in session.items) {
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                background = shape("#171D27", 18)
                setPadding(dp(16), dp(16), dp(16), dp(16))
                layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(16) }
            }
            body.addView(card)
            card.label(item.title, 24, "#F3F6FA", true)
            card.label(item.local.replace('T', ' ').take(16), 15, "#A5B1C2")
            if (item.note.isNotBlank()) card.label(item.note.take(400), 16, "#F3F6FA")
            card.action("完成", true) { submit(item, null) }
            card.action("稍后提醒", false) { pickSnooze(item) }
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
                if (result.isFailure && !isFinishing) AlertDialog.Builder(this).setMessage("未能更新提醒，请重试").setPositiveButton("确定", null).show()
            }
        }
    }

    private fun LinearLayout.label(label: String, size: Int, hex: String, heading: Boolean = false) {
        addView(TextView(this@AlarmActivity).apply {
            text = label
            textSize = size.toFloat()
            setTextColor(color(hex))
            if (heading) {
                typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                if (Build.VERSION.SDK_INT >= 28) isAccessibilityHeading = true
            }
        })
    }

    private fun LinearLayout.action(label: String, primary: Boolean, onClick: () -> Unit) {
        addView(Button(this@AlarmActivity).apply {
            text = label
            textSize = 16f
            isAllCaps = false
            minimumHeight = dp(52)
            isEnabled = !pending
            setTextColor(color(if (primary) "#0D1118" else "#F3F6FA"))
            background = RippleDrawable(ColorStateList.valueOf(0x337F9DFF), shape(if (primary) "#7B9DFF" else "#202938", 12), null)
            layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(8) }
            setOnClickListener { onClick() }
        })
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density + .5f).toInt()
    private fun color(hex: String) = Color.parseColor(hex)
    private fun shape(hex: String, radius: Int) = GradientDrawable().apply {
        setColor(color(hex))
        cornerRadius = dp(radius).toFloat()
    }
}
