- Android 15 (API 35), 720 x 1560 pixels
- The released APK opens, 5095 ms until the first picture
- **FAILED: 1 (es): she types in "Contraseña" while Android clears away the old fields** (picture 02-FAILED): AssertionError: the app has not crashed (3171, now gone; typing took 4.0 s)
- On the screen: At a glance | Sun, Dec 27 | Gmail | Photos | YouTube | Home | Phone | Messages | Chrome | Pizzicato | Google search | Google app | Voice search | Google Lens
- **FAILED: 4 (ko): she types in "사용자 이름" while Android clears away the old fields** (picture 03-FAILED): Missing: the field "사용자 이름" is not there (com.google.android.apps.nexuslauncher/.NexusLauncherActivity is in front). On the screen: 
- **FAILED: 10 (ru): she types in "Логин" while Android clears away the old fields** (picture 04-FAILED): AssertionError: the app has not crashed (5263, now gone; typing took 1.9 s)
- On the screen: At a glance | Sun, Dec 27 | Gmail | Photos | YouTube | Home | Phone | Messages | Chrome | Pizzicato | Google search | Google app | Voice search | Google Lens
- **FAILED: 14 (ko): she types in "사용자 이름" while Android clears away the old fields** (picture 05-FAILED): Missing: the field "사용자 이름" is not there (com.google.android.apps.nexuslauncher/.NexusLauncherActivity is in front). On the screen: 
- Typing while Android clears away the old fields: 2 of 14 rounds crashed [1, 10]
- **live: 4 failed** after 310 s
- live: Android wrote down 68 problem(s):
```
12-27 08:31:12.926 E/ReactNativeJS( 3171): [Error: Non-JS exception: java.lang.IllegalStateException: Required value was null.
12-27 08:31:12.926 E/ReactNativeJS( 3171): 	at f53.q(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:3)
12-27 08:31:12.926 E/ReactNativeJS( 3171): 	at wx3.h(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:32)
12-27 08:31:12.926 E/ReactNativeJS( 3171): 	at wx3.f(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:1)
12-27 08:31:12.926 E/ReactNativeJS( 3171): 	at com.facebook.react.fabric.FabricUIManager.measureText(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:64)
12-27 08:31:12.926 E/ReactNativeJS( 3171): 	at com.facebook.jni.NativeRunnable.run(Native Method)
12-27 08:31:12.926 E/ReactNativeJS( 3171): 	at android.os.Handler.handleCallback(Handler.java:959)
12-27 08:31:12.926 E/ReactNativeJS( 3171): 	at android.os.Handler.dispatchMessage(Handler.java:100)
12-27 08:31:12.926 E/ReactNativeJS( 3171): 	at com.facebook.react.bridge.queue.MessageQueueThreadHandler.dispatchMessage(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:4)
12-27 08:31:12.926 E/ReactNativeJS( 3171): 	at android.os.Looper.loopOnce(Looper.java:232)
12-27 08:31:12.926 E/ReactNativeJS( 3171): 	at android.os.Looper.loop(Looper.java:317)
12-27 08:31:12.926 E/ReactNativeJS( 3171): 	at com.facebook.react.bridge.queue.MessageQueueThreadImpl$Companion.startNewBackgroundThread$lambda$0(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:29)
12-27 08:31:12.926 E/ReactNativeJS( 3171): 	at com.facebook.react.bridge.queue.MessageQueueThreadImpl$Companion.a(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:1)
12-27 08:31:12.926 E/ReactNativeJS( 3171): 	at x6.run(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:174)
12-27 08:31:12.926 E/ReactNativeJS( 3171): 	at java.lang.Thread.run(Thread.java:1012)
12-27 08:31:12.926 E/ReactNativeJS( 3171): ]
12-27 08:31:13.014 E/AndroidRuntime( 3171): FATAL EXCEPTION: mqt_v_native
12-27 08:31:13.014 E/AndroidRuntime( 3171): Process: com.pizzicato.app, PID: 3171
12-27 08:31:13.014 E/AndroidRuntime( 3171): com.facebook.react.common.JavascriptException: Error: Non-JS exception: java.lang.IllegalStateException: Required value was null.
12-27 08:31:13.014 E/AndroidRuntime( 3171): 	at f53.q(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:3)
12-27 08:31:13.014 E/AndroidRuntime( 3171): 	at wx3.h(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:32)
12-27 08:31:13.014 E/AndroidRuntime( 3171): 	at wx3.f(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:1)
12-27 08:31:13.014 E/AndroidRuntime( 3171): 	at com.facebook.react.fabric.FabricUIManager.measureText(r8-map-id-06357aa3cf85a239336427c1972c20453efcc90f0be3c0f07e0bb29b6b307c0d:64)
12-27 08:31:13.014 E/AndroidRuntime
```
