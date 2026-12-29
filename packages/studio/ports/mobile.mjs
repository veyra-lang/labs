import { gameIcon } from './web.mjs'
import { put, pretty, template, xml } from './common.mjs'

export function iosAssets(dir, input, id, scene = false) {
  const info = { version: 1, author: 'xcode' }
  put(dir, 'Assets.xcassets/Contents.json', pretty({ info }))
  put(
    dir,
    'Assets.xcassets/AppIcon.appiconset/Contents.json',
    pretty({
      images: [{ filename: 'icon.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }],
      info,
    }),
  )
  put(dir, 'Assets.xcassets/AppIcon.appiconset/icon.png', gameIcon(1024, input))
  put(
    dir,
    'Info.plist',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleDevelopmentRegion</key><string>en</string>
  <key>CFBundleDisplayName</key><string>${xml(input.name)}</string>
  <key>CFBundleName</key><string>Game</string>
  <key>CFBundleIdentifier</key><string>${id}</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>Game</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>MinimumOSVersion</key><string>15.0</string>
  <key>LSRequiresIPhoneOS</key><true/>
  <key>UILaunchScreen</key><dict/>${
    scene
      ? `
  <key>UIApplicationSceneManifest</key><dict>
    <key>UIApplicationSupportsMultipleScenes</key><false/>
    <key>UISceneConfigurations</key><dict>
      <key>UIWindowSceneSessionRoleApplication</key><array><dict>
        <key>UISceneConfigurationName</key><string>Game</string>
        <key>UISceneDelegateClassName</key><string>VGScene</string>
      </dict></array>
    </dict>
  </dict>`
      : ''
  }
  <key>UISupportedInterfaceOrientations</key>
  <array><string>UIInterfaceOrientationPortrait</string><string>UIInterfaceOrientationPortraitUpsideDown</string>
  <string>UIInterfaceOrientationLandscapeLeft</string><string>UIInterfaceOrientationLandscapeRight</string></array>
</dict></plist>
`,
  )
}

export function androidAssets(dir, input, id) {
  const app = 'app/src/main/'
  put(dir, app + 'res/drawable-nodpi/game_icon.png', gameIcon(192, input))
  put(
    dir,
    app + 'res/values/strings.xml',
    '<resources><string name="app_name" formatted="false">"' +
      xml(input.name.replaceAll('\\', '\\\\').replaceAll('"', '\\"')) +
      '"</string></resources>\n',
  )
  put(
    dir,
    app + 'AndroidManifest.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <application android:allowBackup="false" android:label="@string/app_name"
    android:hardwareAccelerated="true" android:usesCleartextTraffic="false"
    android:icon="@drawable/game_icon" android:theme="@android:style/Theme.Material.NoActionBar">
    <activity android:name="veyra.player.GameActivity" android:exported="true"
      android:configChanges="orientation|keyboardHidden|screenSize|smallestScreenSize|screenLayout|uiMode">
      <intent-filter>
        <action android:name="android.intent.action.MAIN"/>
        <category android:name="android.intent.category.LAUNCHER"/>
      </intent-filter>
    </activity>
  </application>
</manifest>
`,
  )
  put(
    dir,
    'settings.gradle',
    `pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement { repositories { google(); mavenCentral() } }
rootProject.name = 'Game'
include ':app'
`,
  )
}

export function ios(dir, game, input, id) {
  iosAssets(dir, input, id)
  put(dir, 'game.html', game.page)
  put(dir, 'GameApp.m', template('GameApp.m'))
  put(
    dir,
    'Game.xcodeproj/project.pbxproj',
    template('project.pbxproj').replaceAll('@@IDENTIFIER@@', id),
  )
  put(dir, 'simulator.sh', template('simulator.sh'), true)
  put(
    dir,
    'README.md',
    `# iOS

Open Game.xcodeproj in Xcode. Select Game and a simulator. For a command-line simulator build use \`sh simulator.sh\` in a fresh export. The result is build/Game.app. To test it on a running simulator, run the following.

\`\`\`sh
xcrun simctl install booted build/Game.app
xcrun simctl launch booted ${id}
\`\`\`

Choose your own bundle identifier and signing team for devices or an archive. This is a local WebKit host with a bundled WebAssembly game. It uses no remote server. Both tablet and phone layouts support multiple active touches. A test build launched with --verify-game writes a small startup report to its own Documents folder.
`,
  )
  return { type: 'ios', entry: 'Game.xcodeproj', applicationId: id, wasm: game.wasm }
}

export function android(dir, game, input, id) {
  const app = 'app/src/main/'
  put(dir, app + 'assets/game.html', game.page)
  put(dir, app + 'java/veyra/player/GameActivity.java', template('GameActivity.java'))
  androidAssets(dir, input, id)
  put(
    dir,
    'app/build.gradle',
    `plugins { id 'com.android.application' version '9.2.1' }
android {
    namespace 'veyra.player'
    compileSdk 36
    defaultConfig {
        applicationId '${id}'
        minSdk 26
        targetSdk 36
        versionCode 1
        versionName '1.0'
    }
}
`,
  )
  put(
    dir,
    'README.md',
    `# Android

Open this directory in Android Studio, or use Gradle 9.4.1 with JDK 17, Android SDK 36 and Build Tools 36.0.0. The first Gradle build needs the Android plugin or a populated local cache.

\`\`\`sh
gradle :app:assembleDebug
adb install app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n ${id}/veyra.player.GameActivity
\`\`\`

Use an emulator or device with an up-to-date System WebView. Play works offline. The APK requests no network permission. The local HTML contains the WebAssembly, controls and artwork. Switching orientation resizes the game in place. For a store build use your own application ID, increment the version code and configure signing separately before running \`gradle :app:bundleRelease\`.
`,
  )
  return { type: 'android', entry: 'settings.gradle', applicationId: id, wasm: game.wasm }
}
