# React Native calls these by name.
-keep class com.manaservices.shell.PhoneModule { *; }
-keepclassmembers class * { @com.facebook.react.bridge.ReactMethod <methods>; }
