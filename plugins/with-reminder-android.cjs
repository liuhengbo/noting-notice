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

  // Metro continues to work in development builds. Release and standalone dev builds remove INTERNET.
  config = withDangerousMod(config, [
    'android',
    async (mod) => {
      const appSrc = join(mod.modRequest.platformProjectRoot, 'app', 'src');
      const offlineManifest = `<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">
    <uses-permission android:name="android.permission.INTERNET" tools:node="remove" />
</manifest>\n`;
      const devStrings = `<resources>
  <string name="app_name">如期 Dev</string>
</resources>\n`;
      const devIcon = `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <path android:fillColor="#1F2937" android:pathData="M54,3a51,51 0,1 1,0 102a51,51 0,0 1,0 -102z" />
    <path android:fillColor="#00000000" android:strokeColor="#FFFFFF" android:strokeWidth="5"
        android:strokeLineCap="round" android:strokeLineJoin="round"
        android:pathData="M54,27a27,27 0,1 1,0 54a27,27 0,0 1,0 -54zM54,39v15l12,7" />
    <path android:fillColor="#F59E0B" android:pathData="M75,28a6,6 0,1 1,0 12a6,6 0,0 1,0 -12z" />
</vector>\n`;

      const releaseDir = join(appSrc, 'release');
      await mkdir(releaseDir, { recursive: true });
      await writeFile(join(releaseDir, 'AndroidManifest.xml'), offlineManifest);

      const devDir = join(appSrc, 'dev');
      await mkdir(join(devDir, 'res', 'values'), { recursive: true });
      await mkdir(join(devDir, 'res', 'drawable'), { recursive: true });
      await writeFile(join(devDir, 'AndroidManifest.xml'), offlineManifest);
      await writeFile(join(devDir, 'res', 'values', 'strings.xml'), devStrings);
      await writeFile(join(devDir, 'res', 'drawable', 'ic_ruqi_launcher.xml'), devIcon);

      const debugDir = join(appSrc, 'debug');
      await mkdir(join(debugDir, 'res', 'values'), { recursive: true });
      await mkdir(join(debugDir, 'res', 'drawable'), { recursive: true });
      await writeFile(join(debugDir, 'res', 'values', 'strings.xml'), devStrings);
      await writeFile(join(debugDir, 'res', 'drawable', 'ic_ruqi_launcher.xml'), devIcon);

      return mod;
    },
  ]);

  return withAppBuildGradle(config, (mod) => {
    const source = mod.modResults.contents;
    const debugBlock = /(debug\s*\{\s*\n)(\s*signingConfig signingConfigs\.debug)/;
    const release = /(release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/;
    const releaseEnd = /(release\s*\{[\s\S]*?\n\s*\})/;
    if (!debugBlock.test(source) || !release.test(source) || !source.includes('signingConfigs {')) {
      throw new Error('Expo Android signing template has changed');
    }
    mod.modResults.contents = source
      .replace(
        debugBlock,
        "$1            applicationIdSuffix '.dev'\n            versionNameSuffix '-dev'\n$2",
      )
      .replace(release, '$1signingConfig signingConfigs.release')
      .replace(
        releaseEnd,
        `$1
        dev {
            initWith release
            applicationIdSuffix '.dev'
            versionNameSuffix '-dev'
            signingConfig signingConfigs.debug
            matchingFallbacks = ['release']
        }`,
      )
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
