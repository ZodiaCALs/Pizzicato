- Android 14 (API 34), 720 x 1560 pixels
- The released APK opens, 6391 ms until the first picture
- **FAILED: 1 (es): she types in "Contraseña" while Android clears away the old fields** (picture 02-FAILED): AssertionError: the app has not crashed (4273, now gone; typing took 9.2 s)
- On the screen: Sun, Dec 27 | Home
- **FAILED: 3 (zh-Hans): she types in "密码" while Android clears away the old fields** (picture 03-FAILED): Missing: the field "密码" is not there (com.google.android.apps.nexuslauncher/.NexusLauncherActivity is in front). On the screen: 
- **FAILED: 6 (es): she types in "Usuario" while Android clears away the old fields** (picture 04-FAILED): AssertionError: the app has not crashed (7234, now gone; typing took 5.3 s)
- On the screen: Sun, Dec 27 | Home
- **FAILED: 8 (zh-Hans): she types in "用户名" while Android clears away the old fields** (picture 05-FAILED): AssertionError: the app has not crashed (7816, now gone; typing took 6.3 s)
- On the screen: Sun, Dec 27 | Home
- **FAILED: 10 (ru): she types in "Логин" while Android clears away the old fields** (picture 06-FAILED): Missing: the field "Логин" is not there (com.google.android.apps.nexuslauncher/.NexusLauncherActivity is in front). On the screen: 
- **FAILED: 13 (zh-Hans): she types in "密码" while Android clears away the old fields** (picture 07-FAILED): AssertionError: the app has not crashed (8666, now gone; typing took 7.3 s)
- On the screen: Sun, Dec 27 | Home
- Typing while Android clears away the old fields: 4 of 14 rounds crashed [1, 6, 8, 13]
- **live: 6 failed** after 372 s
- live: Android wrote down 102 problem(s):
```
12-27 08:31:21.538 E/ReactNativeJS( 4273): { [Error: Exception in HostFunction: java.lang.IllegalStateException: Required value was null.
12-27 08:31:21.538 E/ReactNativeJS( 4273): 	at f53.q(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:3)
12-27 08:31:21.538 E/ReactNativeJS( 4273): 	at wx3.h(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:32)
12-27 08:31:21.538 E/ReactNativeJS( 4273): 	at wx3.f(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:1)
12-27 08:31:21.538 E/ReactNativeJS( 4273): 	at com.facebook.react.fabric.FabricUIManager.measureText(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:64)
12-27 08:31:21.538 E/ReactNativeJS( 4273): 	at com.facebook.jni.NativeRunnable.run(Native Method)
12-27 08:31:21.538 E/ReactNativeJS( 4273): 	at android.os.Handler.handleCallback(Handler.java:958)
12-27 08:31:21.538 E/ReactNativeJS( 4273): 	at android.os.Handler.dispatchMessage(Handler.java:99)
12-27 08:31:21.538 E/ReactNativeJS( 4273): 	at com.facebook.react.bridge.queue.MessageQueueThreadHandler.dispatchMessage(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:4)
12-27 08:31:21.538 E/ReactNativeJS( 4273): 	at android.os.Looper.loopOnce(Looper.java:205)
12-27 08:31:21.538 E/ReactNativeJS( 4273): 	at android.os.Looper.loop(Looper.java:294)
12-27 08:31:21.538 E/ReactNativeJS( 4273): 	at com.facebook.react.bridge.queue.MessageQueueThreadImpl$Companion.startNewBackgroundThread$lambda$0(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:29)
12-27 08:31:21.538 E/ReactNativeJS( 4273): 	at com.facebook.react.bridge.queue.MessageQueueThreadImpl$Companion.a(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:1)
12-27 08:31:21.538 E/ReactNativeJS( 4273): 	at x6.run(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:174)
12-27 08:31:21.538 E/ReactNativeJS( 4273): 	at java.lang.Thread.run(Thread.java:1012)
12-27 08:31:21.538 E/ReactNativeJS( 4273): ] componentStack: '', isComponentError: true }
12-27 08:31:21.553 E/AndroidRuntime( 4273): FATAL EXCEPTION: mqt_v_native
12-27 08:31:21.553 E/AndroidRuntime( 4273): Process: com.pizzicato.app, PID: 4273
12-27 08:31:21.553 E/AndroidRuntime( 4273): com.facebook.react.common.JavascriptException: Error: Exception in HostFunction: java.lang.IllegalStateException: Required value was null.
12-27 08:31:21.553 E/AndroidRuntime( 4273): 	at f53.q(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:3)
12-27 08:31:21.553 E/AndroidRuntime( 4273): 	at wx3.h(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:32)
12-27 08:31:21.553 E/AndroidRuntime( 4273): 	at wx3.f(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:1)
12-27 08:31:21.553 E/AndroidRuntime( 4273): 	at com.facebook.react.fabric.FabricUIManager.measureText(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f
```
