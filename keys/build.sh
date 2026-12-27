#!/bin/bash
# Makes keys.apk with the tools of the Android SDK alone.
set -e
cd "$(dirname "$0")"
B=$(ls -d "$ANDROID_HOME"/build-tools/*/ | sort -V | tail -n 1); J=$(ls "$ANDROID_HOME"/platforms/android-3[5-7]*/android.jar | sort -V | tail -n 1)
mkdir -p out; javac -nowarn -source 8 -target 8 -bootclasspath "$J" -d out Main.java
"$B/d8" --lib "$J" --min-api 33 --output out $(find out -name '*.class')
"$B/aapt2" link -I "$J" --manifest AndroidManifest.xml --min-sdk-version 33 --target-sdk-version 35 -o base.apk
(cd out && zip -q ../base.apk classes.dex)
"$B/zipalign" -f 4 base.apk aligned.apk
keytool -genkeypair -keystore k.jks -storepass android -keypass android -alias k -dname CN=k -keyalg RSA -validity 1000 2> /dev/null
"$B/apksigner" sign --ks k.jks --ks-pass pass:android --out keys.apk aligned.apk
ls -l keys.apk
