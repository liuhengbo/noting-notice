const { writeFile, mkdir } = require('node:fs/promises');
const { join } = require('node:path');
const {
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
} = require('expo/config-plugins');

module.exports = function withReminderAndroid(config) {
  config = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    const remove = new Set(
      ['READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE', 'SYSTEM_ALERT_WINDOW'].map(
        (permission) => `android.permission.${permission}`,
      ),
    );
    manifest['uses-permission'] = (manifest['uses-permission'] ?? []).filter(
      (entry) => !remove.has(entry.$['android:name']),
    );
    for (const permission of remove) {
      manifest['uses-permission'].push({
        $: { 'android:name': permission, 'tools:node': 'remove' },
      });
    }
    const application = manifest.application[0].$;
    application['android:icon'] = '@drawable/ic_ruqi_launcher';
    application['android:roundIcon'] = '@drawable/ic_ruqi_launcher';
    return mod;
  });

  // Metro continues to work in development builds. The release manifest removes its permission.
  config = withDangerousMod(config, [
    'android',
    async (mod) => {
      const release = join(mod.modRequest.platformProjectRoot, 'app', 'src', 'release');
      await mkdir(release, { recursive: true });
      await writeFile(
        join(release, 'AndroidManifest.xml'),
        `<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">
    <uses-permission android:name="android.permission.INTERNET" tools:node="remove" />
</manifest>\n`,
      );
      return mod;
    },
  ]);

  return withAppBuildGradle(config, (mod) => {
    const source = mod.modResults.contents;
    const release = /(release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/;
    if (!release.test(source) || !source.includes('signingConfigs {')) {
      throw new Error('Expo Android signing template has changed');
    }
    mod.modResults.contents = source
      .replace(release, '$1signingConfig signingConfigs.release')
      .replace(
        'signingConfigs {',
        `signingConfigs {
        release {
            def keystore = System.getenv("REMINDER_KEYSTORE")
            if (keystore) {
                storeFile file(keystore)
                storePassword System.getenv("REMINDER_STORE_PASSWORD")
                keyAlias System.getenv("REMINDER_KEY_ALIAS")
                keyPassword System.getenv("REMINDER_KEY_PASSWORD")
            }
        }`,
      );
    mod.modResults.contents += `
android.compileOptions.coreLibraryDesugaringEnabled = true
dependencies { coreLibraryDesugaring 'com.android.tools:desugar_jdk_libs:2.1.5' }
gradle.taskGraph.whenReady { graph ->
    if (graph.allTasks.any { it.project == project && it.name == "packageRelease" }) {
        def missing = ["REMINDER_KEYSTORE", "REMINDER_STORE_PASSWORD", "REMINDER_KEY_ALIAS", "REMINDER_KEY_PASSWORD"].findAll { !System.getenv(it) }
        if (!missing.isEmpty()) throw new GradleException("Missing release signing settings: " + missing.join(", "))
    }
}
`;
    return mod;
  });
};
