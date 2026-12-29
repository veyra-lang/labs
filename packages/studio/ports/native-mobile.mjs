import { join } from 'node:path'
import { template, put, license } from './common.mjs'
import { iosAssets, androidAssets } from './mobile.mjs'
import { emitFiles } from './abi.mjs'

const behaviour = `The game uses the bundled C11 simulation, software renderer and local art. No browser, JavaScript runtime or network connection is needed while playing. Input follows the display orientation. You can hold more than one direction or action while steering. Use Pause before switching apps and Play to resume.

Backgrounding the app saves a checkpoint in the app's private storage. A saved game is tied to this project fingerprint. The input log holds up to 36,000 simulation ticks. Play can continue after that limit, but a later checkpoint cannot be made. Restart clears the current game. A bundled replay runs separately from your saved game. Use a developer team, signing setup and store account of your own for distribution.
`

export function nativeIOS(dir, bundle, input, id) {
  iosAssets(dir, input, id, true)
  emitFiles(join(dir, 'Native'), bundle.files)
  emitFiles(join(dir, 'Native'), bundle.resources)
  put(dir, 'GameApp.m', template('NativeGameApp.m'))
  put(
    dir,
    'Game.xcodeproj/project.pbxproj',
    template('Native.pbxproj').replaceAll('@@IDENTIFIER@@', id),
  )
  put(dir, 'simulator.sh', template('native-simulator.sh'), true)
  put(dir, 'LICENSE', license())
  put(
    dir,
    'README.md',
    `# Native iPhone and iPad build

Open Game.xcodeproj in Xcode and choose the Game target and an iOS simulator. Select Run. The deployment target is iOS 15. To make a standalone local simulator build in a new export folder, use the commands below.

\`\`\`sh
sh simulator.sh
xcrun simctl install booted build/Game.app
xcrun simctl launch booted ${id}
\`\`\`

The simulator script signs the debug bundle locally. Select your Apple development team in Xcode to build for a real device.

${behaviour}`,
  )
  return {
    type: 'ios',
    entry: 'Game.xcodeproj',
    applicationId: id,
    profile: 'ios/Native/profile.json',
  }
}

const cmake = `cmake_minimum_required(VERSION 3.22.1)
project(VeyraNativeGame LANGUAGES C)
add_library(veyra_game SHARED game.c board.c veyra_port.c native-jni.c)
set_target_properties(veyra_game PROPERTIES C_STANDARD 11 C_STANDARD_REQUIRED ON C_VISIBILITY_PRESET hidden)
target_compile_options(veyra_game PRIVATE -fno-math-errno -ffp-contract=off)
target_link_options(veyra_game PRIVATE "-Wl,--no-undefined" "-Wl,-z,max-page-size=16384")
target_link_libraries(veyra_game PRIVATE m)
`
export function nativeAndroid(dir, bundle, input, id) {
  androidAssets(dir, input, id)
  const app = join(dir, 'app/src/main')
  emitFiles(join(app, 'cpp'), bundle.files)
  emitFiles(join(app, 'assets'), bundle.resources)
  put(app, 'cpp/CMakeLists.txt', cmake)
  put(app, 'cpp/native-jni.c', template('native-jni.c'))
  put(app, 'java/veyra/player/NativeGame.java', template('NativeGame.java'))
  put(app, 'java/veyra/player/GameActivity.java', template('NativeGameActivity.java'))
  put(
    dir,
    'app/build.gradle',
    `plugins { id 'com.android.application' version '9.2.1' }
android {
    namespace 'veyra.player'
    compileSdk 36
    ndkVersion '28.2.13676358'
    defaultConfig {
        applicationId '${id}'
        minSdk 26
        targetSdk 36
        versionCode 1
        versionName '1.0'
        ndk { abiFilters 'arm64-v8a', 'x86_64' }
    }
    externalNativeBuild {
        cmake {
            path file('src/main/cpp/CMakeLists.txt')
            version '3.22.1'
        }
    }
}
`,
  )
  put(dir, 'LICENSE', license())
  put(
    dir,
    'README.md',
    `# Native Android build

Open this folder in Android Studio. Use JDK 17, Android SDK 36, Build Tools 36.0.0, NDK 28.2.13676358 and CMake 3.22.1. Install missing components through the Android Studio SDK Manager. Use Gradle 9.4.1 with the Android Gradle plugin pinned in the project. Open the app module and choose a 64-bit ARM phone or a 64-bit x86 emulator.

\`\`\`sh
gradle :app:assembleDebug
adb install app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n ${id}/veyra.player.GameActivity
\`\`\`

The APK targets Android 8 or later on arm64-v8a and x86_64. CMake builds a native library for each ABI. The Android Gradle plugin packages the libraries and game assets. The app requests no network permission. Back pauses an active game. Use Back again to leave. Build an Android App Bundle with \`gradle :app:bundleRelease\` after configuring your own signing and release settings.

${behaviour}`,
  )
  return {
    type: 'android',
    entry: 'settings.gradle',
    applicationId: id,
    profile: 'android/app/src/main/assets/profile.json',
  }
}
