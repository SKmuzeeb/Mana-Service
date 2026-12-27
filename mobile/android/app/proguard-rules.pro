# React Native calls these by name.
-keep class com.manaservices.shell.PhoneModule { *; }
-keepclassmembers class * { @com.facebook.react.bridge.ReactMethod <methods>; }
# Google's account sheet is found by name.
-if class androidx.credentials.CredentialManager
-keep class androidx.credentials.playservices.** { *; }
