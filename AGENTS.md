This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Build notes (VM sandbox, 11/12)

- Gradle wrapper không tải được distribution qua proxy (JVM không đọc `HTTPS_PROXY`): tải sẵn bằng curl vào `~/.gradle/wrapper/dists/<name>/<hash>/` rồi mới chạy `./gradlew`.
- Gradle daemon cần proxy: parse `$HTTPS_PROXY` lúc chạy (mật khẩu xoay theo mỗi lần gọi, KHÔNG hardcode) rồi truyền `-Dhttps.proxyHost/Port/User/Password`, `-Dhttp.*` tương tự, cộng `-Djdk.http.auth.tunneling.disabledSchemes=` và `-Djdk.http.auth.proxying.disabledSchemes=` (Java mặc định chặn Basic cho CONNECT).
- CA egress xoay theo giờ: trước MỖI lần build so fingerprint live (`/run/hatch/egress-tls/hatch-egress-ca.pem`) với cacerts của JDK đang dùng; khác nhau thì xóa alias `hatch-egress-ca` + import lại, rồi `./gradlew --stop` để daemon cũ (giữ truststore cũ trong RAM) không phục vụ lần build mới.
- Ép IPv4: `JAVA_TOOL_OPTIONS=-Djava.net.preferIPv4Stack=true` + `org.gradle.jvmargs` trong `android/gradle.properties`.
- Build cần JDK 17 toolchain (`:gradle-plugin:settings-plugin:compileKotlin`): JDK 17 đã có ở `~/jdk-17` — chỉ đường cho Gradle bằng `-Dorg.gradle.java.installations.paths=/home/hatch/jdk-17,/home/hatch/jdk-21` (foojay tải qua mạng hay timeout).
- File `react-android-0.88.2-release.aar` nặng 164MB: Gradle tải qua proxy luôn 'Read timed out' (cả GET lẫn HEAD), dù curl tải xong trong ~48s. Bơm thẳng file vào cache `files-2.1/.../<sha1>/` KHÔNG có tác dụng (Gradle vẫn HEAD lại remote). Cách đúng (đã chạy, build thành công 11/12, 57m53s): dựng repo Maven local `local-maven/` (chứa .aar + .pom + .module của module đó), cho Gradle dùng trước bằng init script `local-maven-init.gradle` — dự án này khai báo repo ở root `build.gradle` (`allprojects { google(); mavenCentral() }`), KHÔNG dùng `dependencyResolutionManagement`, nên init script phải là `allprojects { repositories { maven { url = uri("file:///...") } } }` (chạy kèm cờ `-I local-maven-init.gradle`); đồng thời XÓA cache của module đó trước khi build (`~/.gradle/caches/modules-2/files-2.1/com.facebook.react/react-android` + `metadata-*/descriptors/com.facebook.react/react-android`) để Gradle resolve lại từ repo local thay vì dùng descriptor cũ có origin Maven Central.
