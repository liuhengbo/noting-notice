# ADR-003 · 提醒设置与铃声

状态为已采纳。对应 FR-034、FR-039–041。

全局默认值由原生模块写入 SQLite 的 `alerts.defaults` 设置项。任务在规则段保存明确覆盖的字段，其余字段在原生触发时读取全局默认值。普通通知仍默认单次发送，需要在任务中开启未完成重复。首次触发和手动稍后按原时间执行，安静时段只推迟自动重响和重复通知。

保存设置时以最近一次自动或手动提示为基准重新计算受影响的自动提醒。保留首次触发、手动稍后、完成历史和已经响铃的截止时间。只改提醒设置时沿用已有期次 ID。已经终止或暂停的任务维持原来的调度规则。

使用 Android 系统铃声选择器选择声音。SQLite 保存供任务及设置引用的逻辑 ID。本机 URI 和显示名称以 `ringtone.device.` 为前缀单独存放。跨设备备份可以包含逻辑设置，设备 URI 和 `runtime.alarmAudio` 播放诊断应排除。 [Android RingtoneManager](https://developer.android.com/reference/android/media/RingtoneManager)

自定义音源不可读时，原生服务切换到系统闹钟声并显示提示。已配置的系统声源播放失败时尝试应用内置铃声。系统闹钟声设为无声时遵循该选择，并说明当前状态。媒体播放在原生前台服务中请求闹钟音频焦点，遵循系统闹钟音量与免打扰策略。在 Android 15 及以上，前台状态传播期间若收到拒绝，服务在当前会话内短暂重试音频焦点，停止响铃时撤销待重试请求。 [Android 音频焦点](https://developer.android.com/media/optimize/audio-focus) · [Android MediaPlayer](https://developer.android.com/reference/android/media/MediaPlayer)

同一原生响铃会话按计划触发顺序及期次 ID 选用一条音轨。响铃时长按各期次分别计时，任一仍有效的期次开启振动时启用振动。会话结束释放播放器、音频焦点与振动。
