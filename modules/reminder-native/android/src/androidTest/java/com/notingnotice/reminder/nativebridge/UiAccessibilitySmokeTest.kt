package com.notingnotice.reminder.nativebridge

import android.accessibilityservice.AccessibilityService
import android.app.UiAutomation
import android.content.Context
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class UiAccessibilitySmokeTest {
    @Test fun talkBackCanOpenCreationAndReadAnUntruncatedTaskTitle() {
        val arguments = InstrumentationRegistry.getArguments()
        assumeTrue(arguments.getString("ruqiUiSmoke") == "true")
        val fixtureTitle = requireNotNull(arguments.getString("ruqiAcceptanceTitle"))
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val automation = instrumentation.getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES)
        val manager = instrumentation.context.getSystemService(Context.ACCESSIBILITY_SERVICE) as AccessibilityManager
        assertTrue("TalkBack touch exploration must be on", manager.isTouchExplorationEnabled)
        val targetPackage = arguments.getString("ruqiPackage") ?: "com.notingnotice.reminder"
        automation.shell("am start -W -a android.intent.action.VIEW -d ruqi:/// -p $targetPackage")

        automation.activateWithTalkBack("新建提醒")
        automation.waitForNode("新建表单标题") { it.label() == "要提醒什么？" }
        assertTrue(automation.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK))
        automation.activateWithTalkBack("全部")
        val search = automation.waitForNode("任务搜索框") {
            it.isEditable && (it.label().contains("搜索") || it.hintText?.contains("搜索") == true)
        }
        val text = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, fixtureTitle)
        }
        assertTrue(search.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, text))
        automation.waitForNode("清除搜索按钮") { it.isClickable && it.label() == "清除搜索" }
        val title = automation.waitForNode("任务标题的完整 TalkBack 文本") { it.contentDescription?.toString() == fixtureTitle }
        automation.focus(title, fixtureTitle)
        automation.activateWithTalkBack("批量编辑")
        automation.reveal("选择 $fixtureTitle", AccessibilityNodeInfo.ACTION_SCROLL_FORWARD)
        automation.activateWithTalkBack("选择 $fixtureTitle")
        automation.waitForNode("批量选择的选中状态") {
            it.isCheckable && it.isChecked && it.label() == "取消选择 $fixtureTitle"
        }
        automation.reveal("退出批量选择", AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD)
        automation.activateWithTalkBack("退出批量选择")
        automation.activateWithTalkBack("管理 $fixtureTitle")
        automation.waitForNode("任务详情标题") { it.label() == "任务详情" }
    }

    private fun UiAutomation.activateWithTalkBack(label: String) {
        val node = waitForNode(label) { it.isClickable && it.label() == label }
        focus(node, label)
        assertTrue("无法从无障碍焦点执行 $label", node.performAction(AccessibilityNodeInfo.ACTION_CLICK))
    }

    private fun UiAutomation.focus(node: AccessibilityNodeInfo, label: String) {
        node.performAction(AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS)
        await("TalkBack 焦点 $label") {
            rootInActiveWindow?.findFocus(AccessibilityNodeInfo.FOCUS_ACCESSIBILITY)?.takeIf { it.label() == label }
        }
    }

    private fun UiAutomation.reveal(label: String, direction: Int) {
        repeat(4) {
            val root = rootInActiveWindow
            if (find(root) { node -> node.isClickable && node.label() == label } != null) return
            val list = find(root) { node -> node.isScrollable && node.actionList.any { it.id == direction } }
            if (list?.performAction(direction) != true) return
            SystemClock.sleep(350)
        }
    }

    private fun UiAutomation.waitForNode(label: String, matches: (AccessibilityNodeInfo) -> Boolean): AccessibilityNodeInfo =
        await(label) { find(rootInActiveWindow, matches) }

    private fun find(node: AccessibilityNodeInfo?, matches: (AccessibilityNodeInfo) -> Boolean): AccessibilityNodeInfo? {
        if (node == null || !node.isVisibleToUser) return null
        if (matches(node)) return node
        for (index in 0 until node.childCount) {
            find(node.getChild(index), matches)?.let { return it }
        }
        return null
    }

    private fun <T> await(label: String, read: () -> T?): T {
        val deadline = SystemClock.elapsedRealtime() + 8_000
        do {
            read()?.let { return it }
            SystemClock.sleep(100)
        } while (SystemClock.elapsedRealtime() < deadline)
        throw AssertionError("未找到$label")
    }

    private fun AccessibilityNodeInfo.label() = (contentDescription ?: text)?.toString().orEmpty()

    private fun UiAutomation.shell(command: String) {
        ParcelFileDescriptor.AutoCloseInputStream(executeShellCommand(command)).use { it.readBytes() }
    }
}
